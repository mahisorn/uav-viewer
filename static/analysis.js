// Both live snapshots and indexed onboard records expose time in milliseconds.
function fieldIndex(field,t,after=false){
 let lo=0,hi=field.length
 while(lo<hi){
  const mid=(lo+hi)>>>1,at=field.time(mid)
  if(at<t||after&&at===t)lo=mid+1
  else hi=mid
 }
 return lo
}
function fieldAt(field,t,expiry=Infinity){
 if(!field)return null
 const i=fieldIndex(field,t,true)-1
 if(i<0||t-field.time(i)>expiry)return null
 const value=field.value(i)
 return Number.isFinite(value)?value:null
}
// Compute statistics before reducing each pixel column to its extrema.
// NaNs and telemetry outages split the line.
function scanField(field,start,end,width){
 const from=fieldIndex(field,start),to=fieldIndex(field,end,true)
 const line=[]
 let min=Infinity,max=-Infinity,sum=0,squares=0,count=0,bucket=-1,low,high,prev
 function flush(){
  if(bucket<0)return
  if(low!==high)line.push(Math.min(low,high))
  line.push(Math.max(low,high))
  bucket=-1
 }
 for(let i=from;i<to;i++){
  const t=field.time(i),v=field.value(i)
  if(!Number.isFinite(v)||t-prev>1500){
   flush()
   if(line.length&&line.at(-1)!==null)line.push(null)
   if(!Number.isFinite(v))continue
  }
  prev=t;count++;sum+=v;squares+=v*v
  min=Math.min(min,v);max=Math.max(max,v)
  const pixel=Math.floor((t-start)*width/(end-start||1))
  if(pixel!==bucket){flush();bucket=pixel;low=high=i}
  else{
   if(v<field.value(low))low=i
   if(v>field.value(high))high=i
  }
 }
 flush()
 return {field,from,to,count,line,min,max,mean:sum/count,rms:Math.sqrt(squares/count)}
}

let analysisOpen=false,channels=[],zoomTimes=null,plotCache=null,plotDrag=null
const liveLabels={
 msl:['MSL altitude','m'],lat:['Latitude','°'],lon:['Longitude','°'],throttle:['Throttle','%'],
 battery:['Battery','%'],power:['Power','W'],fix:['GPS fix',''],sats:['Satellites',''],hdop:['HDOP',''],
 rollRate:['Roll rate','°/s'],pitchRate:['Pitch rate','°/s'],yawRate:['Yaw rate','°/s'],
 vibeX:['Vibration X','m/s²'],vibeY:['Vibration Y','m/s²'],vibeZ:['Vibration Z','m/s²'],
 clip0:['Clipping 0',''],clip1:['Clipping 1',''],clip2:['Clipping 2',''],
 navRoll:['Desired roll','°'],navPitch:['Desired pitch','°'],navAlt:['Nav altitude error','m'],
 navXte:['Nav cross-track error','m'],wpDist:['Nav waypoint distance','m'],dz:['Target altitude error','m']
}
function plotFields(){
 if(reviewing)return review?.fields||new Map()
 const rows=paused||samples
 return new Map(Object.entries(units).map(([key,[name,unit]])=>[key,{
  name,unit,length:rows.length,time:i=>rows[i].t,value:i=>rows[i][key]
 }]))
}
function labelOf(key,f){
 return (f.name||key)+(f.unit?' · '+f.unit:'')
}
function optionsForFields(){
 const search=$('findField').value?.trim().toLowerCase()||''
 const choices=[]
 for(const [key,f] of plotFields()){
  const label=labelOf(key,f)
  if(!channels.includes(key)&&(key+' '+label).toLowerCase().includes(search))choices.push([key,label])
 }
 const full=channels.length>=4
 const select=$('addField')
 select.replaceChildren()
 const add=(key,label)=>{
  const o=document.createElement('option')
  o.value=key;o.textContent=label;select.append(o)
 }
 add('',full?'Remove a field first':choices.length?'+ Add field ('+choices.length+')':'No matching fields')
 select.disabled=full||!choices.length
 for(const [key,label] of choices.sort((a,b)=>a[1].localeCompare(b[1])))add(key,label)
}
function chooseChannels(keys){
 channels=keys.slice()
 plotCache=null
 const fields=plotFields()
 $('channelRows').replaceChildren()
 for(const [i,key] of channels.entries()){
  const row=document.createElement('tr'),name=document.createElement('td'),button=document.createElement('button')
  button.style.color=palette[i]
  button.textContent='×  '+labelOf(key,fields.get(key))
  button.title='Remove '+button.textContent.slice(3)
  button.onclick=()=>chooseChannels(channels.filter(k=>k!==key))
  name.append(button);row.append(name)
  for(let j=0;j<6;j++)row.append(document.createElement('td'))
  $('channelRows').append(row)
 }
 optionsForFields()
}
function toggleAnalysis(on){
 analysisOpen=on
 zoomTimes=plotDrag=null
 $('analysisTools').hidden=$('analysisStats').hidden=!on
 $('legend').hidden=on
 $('dashboard').classList.toggle('analyzing',on)
 $('plots').classList.toggle('expanded',on)
 $('analyze').setAttribute('aria-pressed',String(on))
 text('plotTitle',reviewing?'Log analysis':on?'Live analysis':'Live plots')
 if(!on)legend()
 else if(!reviewing)chooseChannels(groups[$('fields').value])
}
function analysisValue(v){
 if(!Number.isFinite(v))return '—'
 return String(+v.toPrecision(6))
}
function plotTime(t){
 if(!reviewing)return utc(t)+(zoomTimes?'.'+String(Math.floor(t%1000)).padStart(3,'0'):'')
 const micros=zoomTimes&&zoomTimes[1]-zoomTimes[0]<100
 return durationText(t)+'.'+String(Math.floor(t%1000*(micros?1000:1))).padStart(micros?6:3,'0')
}
function analysisPlot(){
 if(reviewing&&!review)return
 const [c,w,h]=canvasContext($('graph')),left=68,right=w-16,b=h-22
 if(right<=left||b<15)return
 const endTime=reviewing?review.duration:(paused||samples).at(-1)?.t||Date.now()
 const [start,end]=zoomTimes||[reviewing?0:endTime-parseInt($('range').value)*1000,endTime]
 const span=end-start||1,width=right-left,x=t=>left+(t-start)*width/span
 const rows=paused||samples
 if(!plotCache||plotCache.start!==start||plotCache.end!==end||plotCache.width!==width||
    (!reviewing&&(plotCache.rows!==rows||plotCache.length!==rows.length))){
  const fields=plotFields(),series=channels.map(k=>scanField(fields.get(k),start,end,width))
  plotCache={rows,length:rows.length,start,end,width,series}
 }
 const {series}=plotCache
 const count=series.reduce((n,s)=>n+s.count,0)
 let min=count?Math.min(...series.map(s=>s.min)):0,max=count?Math.max(...series.map(s=>s.max)):1
 const pad=(max-min)*.06||.5
 min-=pad;max+=pad
 const y=v=>b-(v-min)*(b-9)/(max-min)
 c.font='10px monospace';c.fillStyle='#aabbcc';c.textAlign='right';c.strokeStyle='#2a3544';c.lineWidth=1
 for(let i=0;i<=4;i++){
  const v=min+(max-min)*i/4
  c.fillText(String(+v.toPrecision(4)),left-7,y(v)+3,60)
  c.beginPath();c.moveTo(left,y(v));c.lineTo(right,y(v));c.stroke()
 }
 const ticks=Math.max(1,Math.floor(width/118))
 for(let i=0;i<=ticks;i++){
  const t=start+span*i/ticks
  c.textAlign=i===ticks?'right':i?'center':'left'
  c.fillText(plotTime(t),x(t),h-5)
  c.beginPath();c.moveTo(x(t),9);c.lineTo(x(t),b);c.stroke()
 }
 const at=px=>start+span*Math.max(0,Math.min(1,(px-left)/width))
 const cursor=hover==null?(reviewing?review.t:end):at(hover)
 plotCache.at=at
 for(const [i,s] of series.entries()){
  const {field,line}=s
  c.strokeStyle=c.fillStyle=palette[i];c.lineWidth=1.6;c.beginPath()
  let prev=null
  for(const j of line){
   if(j!=null){
    const px=x(field.time(j)),py=y(field.value(j))
    if(prev==null){c.moveTo(px,py);c.fillRect(px-1,py-1,2,2)}
    else c.lineTo(px,py)
   }
   prev=j
  }
  c.stroke()
  const value=fieldAt(field,cursor,1500)
  if(value!=null&&cursor>=start&&cursor<=end){
   c.beginPath();c.arc(x(cursor),y(value),3,0,PI*2);c.fill()
  }
  const cells=$('channelRows').children[i].children
  ;[value,s.min,s.mean,s.max,s.rms,s.count].forEach((v,j)=>{
   const label=j===5?String(v):analysisValue(v)
   if(cells[j+1].textContent!==label)cells[j+1].textContent=label
  })
 }
 if(cursor>=start&&cursor<=end){
  c.fillStyle='#ffffff88';c.fillRect(x(cursor),9,1,b-9)
 }
 if(plotDrag!=null&&hover!=null){
  c.fillStyle='#52e6bb33';c.fillRect(plotDrag,9,hover-plotDrag,b-9)
 }
 text('atTime',plotTime(cursor))
 $('resetZoom').disabled=!zoomTimes
 $('saveData').disabled=!count
 const hint=!channels.length?'Add a field to plot.':!count?'No samples in this interval.':
  (reviewing?'Click to seek · ':'')+'Drag to zoom · Hover to inspect · Statistics cover the visible interval'
 if($('plotHint').textContent!==hint)text('plotHint',hint)
}
function exportChannels(){
 if(!plotCache)return
 const parts=['time_s,field,value,unit\r\n']
 let chunk=''
 for(const [i,{field,from,to}] of plotCache.series.entries()){
  const unit=String(field.unit).replace(/[^a-zA-Z0-9°²%/ ]/g,'')
  for(let j=from;j<to;j++){
   const v=field.value(j)
   if(!Number.isFinite(v))continue
   chunk+=[(field.time(j)/1000).toFixed(6),channels[i],v,unit].join(',')+'\r\n'
   if(chunk.length>65536){parts.push(chunk);chunk=''}
  }
 }
 parts.push(chunk)
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob(parts,{type:'text/csv'}))
 link.download=reviewing?'flight-log.csv':'telemetry.csv'
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
function setupAnalysis(){
 $('analyze').onclick=()=>toggleAnalysis(!analysisOpen)
 $('findField').oninput=optionsForFields
 $('addField').onchange=()=>{
  const key=$('addField').value
  if(key&&channels.length<4){
   $('findField').value=''
   chooseChannels([...channels,key])
  }
 }
 $('resetZoom').onclick=$('range').onchange=()=>zoomTimes=null
 $('saveData').onclick=exportChannels
 const graph=$('graph')
 graph.onpointerdown=e=>{
  if(!analysisOpen)return
  if(!reviewing&&!paused)$('pause').click()
  analysisPlot()
  if(!plotCache?.at)return
  graph.setPointerCapture(e.pointerId)
  plotDrag=e.offsetX
 }
 graph.onpointercancel=()=>plotDrag=null
 graph.onpointerup=e=>{
  if(plotDrag==null||!plotCache?.at){plotDrag=null;return}
  const a=plotCache.at(plotDrag),b=plotCache.at(e.offsetX)
  if(Math.abs(plotDrag-e.offsetX)>5&&a!==b)zoomTimes=[Math.min(a,b),Math.max(a,b)]
  else if(reviewing)seekReview(b)
  plotDrag=null
 }
}
