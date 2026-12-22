// WGS84 local tangent-plane distances. Downrange is clamped at segment endpoints.
function errors(p,route,target,legOnly){
 const r=p.lat*rad, f=1-.00669437999*sin(r)**2
 const east=6378137*rad*cos(r)/Math.sqrt(f), north=6335439.327*rad/f**1.5
 const points=route.map(q=>({x:(((q.lon-p.lon+540)%360)-180)*east,y:(q.lat-p.lat)*north,alt:q.alt}))
 const q=points[target]
 if(!q)return {}
 const out={east:-q.x,north:-q.y,miss:Math.hypot(q.x,q.y),dz:q.alt==null||p.alt==null?null:p.alt-q.alt}
 for(let i=1;i<points.length;i++){
  if(legOnly&&i!==target)continue
  const a=points[i-1],b=points[i],dx=b.x-a.x,dy=b.y-a.y
  const u=Math.max(0,Math.min(1,-(a.x*dx+a.y*dy)/(dx*dx+dy*dy||1)))
  const distance=Math.hypot(a.x+dx*u,a.y+dy*u)
  if(out.xte!=null&&out.xte<=distance)continue
  out.xte=distance;out.segment=i
  out.vertical=p.alt==null||a.alt==null||b.alt==null?null:p.alt-(a.alt+(b.alt-a.alt)*u)
 }
 return out
}
function parseRoute(raw){
 const lines=raw.trim().split(/\r?\n/).filter(s=>s.trim())
 const wpl=lines[0]?.trim()==='QGC WPL 110'
 if(wpl||/^lat(itude)?\s*,/i.test(lines[0]))lines.shift()
 const result=[]
 for(const line of lines){
  const cells=line.trim().split(wpl?/\s+/:/,/).map(x=>x.trim())
  if(wpl&&cells.length!==12)throw Error('Invalid WPL row')
  if(wpl&&(+cells[0]===0||![16,17,18,19,21,22,31,82,84,85].includes(+cells[3])))continue
  if(wpl&&![0,3,5,6,10,11].includes(+cells[2]))throw Error('Unsupported waypoint frame')
  const parts=wpl?cells.slice(8,11):cells
  const lat=Number(parts[0]),lon=Number(parts[1])
  const alt=(!parts[2]||(wpl&&![3,6].includes(+cells[2])))?null:Number(parts[2])
  if(parts.length>3||!parts[0]||!parts[1]||!(Math.abs(lat)<=90)||!(Math.abs(lon)<=180)||
     (alt!=null&&!Number.isFinite(alt)))throw Error('Invalid coordinates on row '+(result.length+1))
  if(wpl&&lat===0&&lon===0)continue
  result.push({lat,lon,alt})
 }
 if(!result.length||result.length>2000)throw Error('Provide 1–2,000 waypoints.')
 return result
}
const rowText=p=>[p.lat.toFixed(8),p.lon.toFixed(8),p.alt??''].join(',')
let route=[],historyRows=[],target=0,drawing=false,run=null,lastId=null,storageKey,accuracyOn=false
function resetAccuracy(isDemo,craft){
 resetMission()
 storageKey=reviewing?'vector.review':isDemo?'vector.demo':'vector.live'
 if(craft)storageKey+='.'+craft.link.short+'.'+craft.system
 let saved=reviewing?{}:craft?.accuracy
 try{
  saved??=JSON.parse(localStorage.getItem(storageKey))
  if(craft&&!saved){
   const previous=JSON.parse(localStorage.getItem('vector.live'))
   if(previous)saved={...previous,historyRows:previous.historyRows.filter(row=>row.system===craft.system)}
  }
 }catch{}
 route=saved?.route||[]
 historyRows=saved?.historyRows||[]
 if(!route.length&&isDemo){
  for(let i=-6;i<=6;i++){
   const {lat,lon,alt}=simulated(i*4)
   route.push({lat,lon,alt})
  }
 }
 target=saved?.target??(isDemo?7:0)
 $('tolerance').value=saved?.tolerance??5
 $('scope').selectedIndex=saved?.scope||0
 lastId=null
 $('editor').close()
 setDrawing(false);refreshRoute()
}
function save(){
 if(showMission||reviewing)return
 try{
  localStorage.setItem(storageKey,JSON.stringify({route,historyRows,target,tolerance:$('tolerance').value,scope:$('scope').selectedIndex}))
 }catch{ text('hint','Storage unavailable. Results are kept in this tab only.') }
}
function repeatability(rows){
 const n=rows.length
 if(!n)return null
 const avg=key=>rows.reduce((sum,r)=>sum+r[key],0)/n
 const east=avg('east_m'),north=avg('north_m')
 const variance=rows.reduce((sum,r)=>sum+(r.east_m-east)**2+(r.north_m-north)**2,0)/n
 return {n,east,north,spread:Math.sqrt(variance),miss:avg('closest_m')}
}
function wpNumber(i){return route[i]?.seq??(i+1)}
function refreshRoute(){
 $('target').replaceChildren()
 route.forEach((q,i)=>{
  const option=document.createElement('option')
  option.textContent='WP '+wpNumber(i);option.value=i;$('target').append(option)
 })
 $('target').selectedIndex=target
 const p=route[target]
 text('targetInfo',p?p.lat.toFixed(7)+' · '+p.lon.toFixed(7)+(p.alt==null?'':' · '+number(p.alt,2,' m')):'Add a waypoint or import a reference route.')
 $('fit').disabled=!route.length
 $('export').disabled=!historyRows.length
 const stats=repeatability(historyRows.filter(r=>r.wp===wpNumber(target)))
 text('spread',stats?.n>1?'WP '+(wpNumber(target))+' · '+stats.n+' passes · Mean miss '+number(stats.miss,2,' m')+
  ' · RMS spread '+number(stats.spread,2,' m')+' · Mean offset E '+number(stats.east,2,' m')+' / N '+number(stats.north,2,' m'):
  'Record two passes at this waypoint to compare closest approaches.')
 $('passes').replaceChildren()
 for(const row of historyRows.slice().reverse()){
  const div=document.createElement('div')
  div.textContent=row.end.slice(0,19).replace('T',' ')+' UTC · WP '+row.wp+' · '+row.scope+' · '+row.n+' samples · '+row.reason+
  ' | Closest '+number(row.closest_m,2,' m')+' · RMS '+number(row.rms_m,2,' m')+' · P95 '+number(row.p95_m,2,' m')+
  ' · Max '+number(row.max_m,2,' m')+' · Within '+row.tolerance_m+' m: '+number(row.within_pct,1,'%')
  $('passes').append(div)
 }
}
function changed(){
 for(const s of samples)for(const key of ['miss','xte','vertical'])delete s[key]
 if(paused)$('pause').click()
 refreshRoute();save()
}
function replaceRoute(points){
 route=points;target=Math.max(0,points.length-1);historyRows=[]
 changed()
}
function setDrawing(flag){
 drawing=flag
 if(flag){
  setOverview(false)
  setFitting(false)
  view(true)
  if(following)$('follow').click()
 }
 $('draw').classList.toggle('active',flag)
 text('draw',flag?'Done':'Draw on map')
 $('three').disabled=flag||!renderer
 text('hint',flag?'Click the map to append a waypoint. Drag to pan.':'Gold reference · Aircraft track. Errors use reported positions.')
}
function toggleAccuracy(){
 if(panels.has('accuracy'))return panels.get('accuracy').child.focus()
 if(panels.has('telemetry'))return panels.get('telemetry').child.focus()
 accuracyOn=!accuracyOn
 arrangePanels()
 if(!accuracyOn)setDrawing(false)
 if(!reviewing&&!analysisOpen){$('fields').value=accuracyOn?'Accuracy':'Motion';legend()}
}
$('accuracyBtn').onclick=$('back').onclick=toggleAccuracy
$('draw').onclick=()=>setDrawing(!drawing)
$('target').onchange=()=>{target=$('target').selectedIndex;changed()}
$('scope').onchange=changed
$('tolerance').onchange=save
$('edit').onclick=()=>{
 setDrawing(false)
 $('waypoints').value=route.map(rowText).join('\n')
 text('routeError','');$('importFile').value='';$('editor').showModal()
}
$('importFile').onchange=async e=>{
 const file=e.target.files[0]
 if(file)$('waypoints').value=await file.text()
}
$('blank').onclick=()=>{$('waypoints').value=''}
$('cancel').onclick=()=>$('editor').close()
$('here').onclick=()=>{
 if(data.lat==null)return text('routeError','Waiting for aircraft position.')
 $('waypoints').value+='\n'+rowText(data)
}
$('baseline').onclick=()=>{
 const track=reviewing?points.slice(-300).map(({t})=>({...review.flight.at(t),t})):
  samples.filter((p,i)=>p.lat!=null&&i%4===0)
 if(track.length<2)return text('routeError','Waiting for track data.')
 if(track.some((p,i)=>i&&p.t-track[i-1].t>2500))return text('routeError','Recent track contains telemetry gaps.')
 $('waypoints').value=track.map(rowText).join('\n')
}
function confirmReplace(){return !historyRows.length||confirm('Replace the reference and clear its pass history?')}
$('saveRoute').onclick=()=>{
 try{
  const points=$('waypoints').value.trim()?parseRoute($('waypoints').value):[]
  if(!confirmReplace())return
  replaceRoute(points);$('editor').close();if(points.length)fitRoute()
 }catch(e){text('routeError',e.message)}
}
$('erase').onclick=()=>{if(confirm('Clear all pass results for this route?')){historyRows=[];refreshRoute();save()}}
$('export').onclick=()=>{
 const csv=[Object.keys(historyRows[0]),...historyRows.map(x=>Object.values(x))].map(row=>row.join(',')).join('\r\n')
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}))
 link.download='flight-passes.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
function drawOffsets(d,tol){
 const [c,w,h]=canvasContext($('offsetPlot'))
 const rows=historyRows.filter(r=>r.wp===wpNumber(target))
 const radius=tol>0?tol:1
 const half=Math.max(radius*1.35,...rows.map(r=>r.closest_m*1.15))
 const k=(h/2-11)/half,x=w*.34,y=h/2
 const ring=(a,b,r,color,fill=false)=>{
  c.beginPath();c.arc(a,b,r,0,PI*2)
  if(fill){c.fillStyle=color;c.fill()}else{c.strokeStyle=color;c.stroke()}
 }
 c.lineWidth=1
 ring(x,y,k*half,'#364457')
 ring(x,y,k*radius,'#ffce5814',true)
 ring(x,y,k*radius,'#ffce58')
 c.beginPath();c.moveTo(x,7);c.lineTo(x,h-7);c.moveTo(x-y,y);c.lineTo(x+y,y)
 c.strokeStyle='#425266';c.stroke()
 ring(x,y,2,'#ffd576',true)
 c.font='10px monospace';c.fillStyle='#aabaca'
 c.fillText('N',x+4,11);c.fillText('E',x+y+2,y+3)
 for(const r of rows)ring(x+k*r.east_m,y-k*r.north_m,3,'#69afff',true)
 const legendX=w*.65
 c.font='11px sans-serif'
 for(const [i,label] of [number(radius,2,' m')+' radius','Closest passes','Aircraft'].entries()){
  const color=['#ffce58','#69afff','#51e6bb'][i]
  ring(legendX,32+i*22,3,color,true)
  c.fillStyle='#c6d2e0';c.fillText(label,legendX+9,36+i*22)
 }
 if(d.miss!=null){
  const ratio=Math.min(1,half/(d.miss||1))
  const a=x+d.east*k*ratio,b=y-d.north*k*ratio
  if(ratio===1)ring(a,b,4,'#51e6bb',true)
  else{
   c.save();c.translate(a,b);c.rotate(Math.atan2(-d.north,d.east))
   c.fillStyle='#51e6bb';c.beginPath();c.moveTo(6,0);c.lineTo(-4,-4);c.lineTo(-4,4);c.fill();c.restore()
   c.fillText('Outside plot',legendX+9,98)
  }
 }
}
function measure(d){
 updateMission(d)
 if(d.lat!=null)Object.assign(d,errors(d,route,target,$('scope').selectedIndex===1))
 if(!drawing&&route.length){
  text('hint',d.lat==null?'Waiting for position.':'Gold reference · Aircraft track · '+(d.segment!=null?'Leg '+wpNumber(d.segment-1)+' → '+wpNumber(d.segment):'Waypoint only'))
 }
 const tol=Number($('tolerance').value)
 $('accuracyHud').hidden=!(accuracyOn||run)||d.miss==null
 if(!$('accuracyHud').hidden)text('accuracyHud',(run?'● REC · ':'')+'WP '+(wpNumber(target))+'  '+number(d.miss,2,' m')+(d.xte==null?'':'  |  Path '+number(d.xte,2,' m')))
 if(accuracyOn){
  $('bullseye').hidden=!route.length
  if(route.length)drawOffsets(d,tol)
 }
 for(const key of ['miss','dz','xte','vertical']){
  text(key,number(d[key],2,' m'))
  $(key).style.color=['miss','xte'].includes(key)&&d[key]!=null?(d[key]<=tol?palette[0]:palette[2]):''
 }
 $('record').disabled=!run&&(!Number.isFinite(d.miss)||!(tol>0)||drawing)
 if(run&&d.lat==null)finishPass('position lost')
 if(run&&(demo||lastId!==d.positionId)){
  lastId=d.positionId
  run.n++
  if(d.miss<run.best){run.best=d.miss;run.east=d.east;run.north=d.north}
  if(d.xte!=null)run.values.push(d.xte)
  if((d.xte??d.miss)<=tol)run.inside++
  text('progress',run.n+' samples · Closest '+number(run.best,2,' m')+' · Within tolerance '+number(100*run.inside/run.n,1,'%'))
 }
}
function controls(active){
 for(const id of ['target','scope','edit','draw','tolerance','erase','clearTrack'])$(id).disabled=active
 $('record').classList.toggle('recording',active)
 text('record',active?'Stop pass':'Start pass')
 $('accuracyBtn').innerHTML=icon('focus')+(active?' Recording':' Accuracy')
}
$('record').onclick=()=>{
 if(run)return finishPass('stopped')
 run={start:new Date().toISOString(),best:Infinity,values:[],n:0,inside:0}
 lastId=null;controls(true)
}
function finishPass(reason){
 const {start,values,n,inside,best,east,north}=run
 run=null;controls(false);text('progress','')
 if(!n)return
 values.sort((a,b)=>a-b)
 const p=route[target]
 historyRows.push({start,end:new Date().toISOString(),source:demo?'demo':'MAVLink',system:demo?'':packet?.system,
  wp:wpNumber(target),lat:p.lat,lon:p.lon,relative_alt_m:p.alt,scope:values.length?$('scope').selectedIndex===1?'leg':'path':'waypoint',
  tolerance_m:Number($('tolerance').value),n,closest_m:best,east_m:east,north_m:north,rms_m:values.length?Math.sqrt(values.reduce((a,x)=>a+x*x,0)/values.length):null,
  p95_m:values[Math.ceil(values.length*.95)-1]??null,max_m:values.at(-1)??null,within_pct:100*inside/n,reason})
 refreshRoute();save()
}

// World X uses the WGS84 parallel at the first fix. World Z uses the
// meridian arc so north/south scale follows latitude over longer flights.
function eastScale(lat){
 const phi=lat*rad
 return 6378137*rad*cos(phi)/Math.sqrt(1-.00669437999*sin(phi)**2)
}
function northing(lat){
 const phi=lat*rad
 return 6367449.1458*phi-16038.5087*sin(2*phi)+16.8326*sin(4*phi)-.022*sin(6*phi)
}
function wrapLongitude(lon){return ((lon+180)%360+360)%360-180}
function projection(){
 const ref=demo?simulated(0):(origin??(showMission?route[0]:null))
 if(!ref)return null
 const scale=demo?90700:Math.max(.001,eastScale(ref.lat))
 const base=northing(ref.lat)
 const south=lat=>demo?(ref.lat-lat)*111195:base-northing(lat)
 function latitude(z){
  let lat=ref.lat-z/111195
  if(!demo)for(let i=0;i<3;i++)lat+=(south(lat)-z)/111195
  return lat
 }
 const project=p=>({x:wrapLongitude(p.lon-ref.lon)*scale,z:south(p.lat),y:p.alt??0})
 return {ref,scale,project,south,latitude}
}
function fitRoute(){
 const proj=projection()
 if(!proj)return text('hint','Waiting for aircraft position to center map.')
 setOverview(false)
 followAircraft(false)
 view(true)
 const bounds=new T.Box3().setFromPoints(route.map(proj.project))
 if(position)bounds.expandByPoint(position)
 fitMap(bounds)
}
$('fit').onclick=fitRoute
let clickStart
map.addEventListener('pointerdown',e=>clickStart=[e.clientX,e.clientY])
map.addEventListener('click',e=>{
 if(!drawing||!clickStart||Math.hypot(e.clientX-clickStart[0],e.clientY-clickStart[1])>5)return
 const proj=projection()
 if(!proj)return text('hint','Waiting for aircraft position.')
 if(route.length>=2000)return text('hint','Maximum of 2,000 waypoints.')
 const k=distance*3/map.clientHeight
 const lat=proj.latitude(center.z+(e.offsetY-map.clientHeight/2)*k)
 const lon=wrapLongitude(proj.ref.lon+(center.x+(e.offsetX-map.clientWidth/2)*k)/proj.scale)
 if(Math.abs(lat)>90)return text('hint','Outside coordinate coverage.')
 if(confirmReplace())replaceRoute([...route,{lat,lon,alt:null}])
})
function overlay(){
 const [c,w,h]=canvasContext($('routeOverlay'))
 if(!route.length||(!accuracyOn&&!run&&!showMission))return
 const proj=projection()
 if(!proj)return
 function screen(p){
  if(topView)return [w/2+(p.x-center.x)*h/(3*distance),h/2+(p.z-center.z)*h/(3*distance)]
  const v=new T.Vector3(p.x,p.y,p.z).project(camera)
  return v.z>1||v.z< -1?null:[(v.x+1)*w/2,(1-v.y)*h/2]
 }
 const offset=selected&&position?position.y-data.alt:0
 const coords=route.map(q=>{
  const p=proj.project(q)
  p.y+=offset
  return screen(p)
 })
 c.lineWidth=2;c.strokeStyle='#ffcb62';c.setLineDash([6,4]);c.beginPath()
 for(let i=1;i<coords.length;i++){
  if(coords[i-1]&&coords[i]){c.moveTo(...coords[i-1]);c.lineTo(...coords[i])}
 }
 c.stroke();c.setLineDash([])
 const dest=coords[target]
 if(dest&&position){
  const pos=screen(position)
  if(pos){c.strokeStyle='#ffdc9288';c.beginPath();c.moveTo(...pos);c.lineTo(...dest);c.stroke()}
 }
 if(topView&&dest){
  c.beginPath();c.arc(...dest,Math.min(10000,Math.max(0,Number($('tolerance').value))*h/(3*distance)),0,2*PI)
  c.fillStyle='#ffcd5733';c.fill();c.strokeStyle='#ffcd57aa';c.stroke()
 }
 c.textAlign='center';c.font='bold 11px sans-serif'
 function dot(pt,i){
  if(!pt||pt[0]<-40||pt[0]>w+40||pt[1]<-40||pt[1]>h+40)return
  const big=target===i,show=big||route.length<=25
  c.beginPath();c.arc(...pt,big?13:show?10:2,0,2*PI)
  c.fillStyle=big?'#ffcb62':'#1b2533';c.fill();c.strokeStyle='#ffcb62';c.stroke()
  c.fillStyle=big?'#101820':'#ffcb62'
  if(show)c.fillText(wpNumber(i),pt[0],pt[1]+4)
 }
 coords.forEach(dot);dot(dest,target)
 if(topView&&position&&markerType==='model'){
  c.fillStyle='#40ffd2';c.strokeStyle='#0c1924';c.beginPath()
  c.arc(...screen(position),4,0,2*PI);c.fill();c.stroke()
 }
}
