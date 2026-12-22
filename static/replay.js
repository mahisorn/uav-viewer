function flightReplay(log){
 const {fields,events}=log
 function find(name){
  const [group,key]=name.split('.')
  return fields.get(name)||fields.get(group+'[0].'+key)||fields.get(group+'[1].'+key)
 }
 const pos=find('POS.Lat')?'POS':'GPS'
 const sources={
  roll:'ATT.Roll',pitch:'ATT.Pitch',heading:'ATT.Yaw',lat:pos+'.Lat',lon:pos+'.Lng',
  alt:'POS.RelHomeAlt',msl:pos+'.Alt',speed:'GPS.Spd',fix:'GPS.Status',sats:'GPS.NSats',
  down:'GPS.VZ',air:'ARSP.Airspeed',volts:'BAT.Volt',amps:'BAT.Curr',battery:'BAT.RemPct'
 }
 const channels=Object.entries(sources).map(([k,name])=>[k,find(name)]).filter(([,f])=>f)
 const plane=events.some(e=>/ArduPlane/.test(e.message))
 const copter=events.some(e=>/ArduCopter/.test(e.message))
 const modes=plane?MavlinkReceiver.plane:copter?MavlinkReceiver.copter:[]
 const mode=find('MODE.ModeNum')||find('MODE.Mode')
 // Some logs start on arming, before the first ARM record is written.
 const states=events.filter(e=>/^(Throttle )?(dis)?armed$/i.test(e.message))
 const arm={length:states.length,time:i=>states[i].t,value:i=>/disarmed/i.test(states[i].message)?0:1}
 function at(t){
  const d={}
  for(const [key,f] of channels){
   const v=fieldAt(f,t,3000)
   if(v!=null)d[key]=v
  }
  if(plane)d.vehicle=1
  const id=fieldAt(mode,t),armed=fieldAt(arm,t)
  if(id!=null)d.mode=modes[id]||'Mode '+id
  if(armed!=null)d.armed=!!armed
  if(d.down!=null)d.climb=-d.down
  if(!(Math.abs(d.lat)<=90&&Math.abs(d.lon)<=180)||Math.abs(d.lat)<.001&&Math.abs(d.lon)<.001||pos==='GPS'&&d.fix<3){
   delete d.lat;delete d.lon
  }
  return d
 }
 return {at,lat:find(pos+'.Lat'),lon:find(pos+'.Lng'),alt:find('POS.RelHomeAlt'),fix:pos==='GPS'?find('GPS.Status'):null}
}

let review=null,playing=false,playClock=0,loadingLog=false
function playReview(on){
 playing=on
 playClock=performance.now()
 $('playLog').innerHTML=icon(on?'pause':'play')
 $('playLog').title=on?'Pause log':'Play log'
 $('playLog').setAttribute('aria-label',$('playLog').title)
}
function seekReview(t){
 if(!review)return
 playReview(false)
 review.t=Math.max(0,Math.min(review.duration,t))
 reviewTick()
}
function reviewTick(){
 if(!review)return
 if(playing){
  const now=performance.now()
  review.t=Math.min(review.duration,review.t+(now-playClock)*Number($('rate').value))
  playClock=now
  if(review.t>=review.duration)playReview(false)
 }
 const {t,flight,trail}=review
 data=flight.at(t)
 const index=fieldIndex(review.pathTimes,t,true)
 if(review.index!==index){
  review.index=index
  points=trail.slice(Math.max(0,index-recentLimit),index)
  rebuild(points)
 }
 position=data.lat!=null&&origin?projection().project(data):null
 text('notice',position?'':origin?'No position at this time':'Log has no usable position')
 text('elapsed',durationText(t)+' / '+durationText(review.duration))
 $('seek').value=t
 $('armed').hidden=data.armed==null
 groundControls();measure(data)
 if(overview)fitFlight()
 instruments(data);plot()
}
function buildReplayTrack(flight){
 const {lat,lon,alt,fix}=flight,trail=[],all=[]
 if(!lat||!lon)return {trail,all}
 let proj
 for(let i=0;i<lat.length;i++){
  const t=lat.time(i),prev=trail.at(-1)
  if(prev&&t-prev.t<400)continue
  const d={lat:lat.value(i),lon:fieldAt(lon,t,1000),alt:fieldAt(alt,t,1000)}
  if(d.lon==null||!Number.isFinite(d.lat)||Math.abs(d.lat)>90||Math.abs(d.lon)>180||
     Math.abs(d.lat)<.001&&Math.abs(d.lon)<.001||fix&&fieldAt(fix,t,1000)<3)continue
  if(!proj){origin=flight.at(t);proj=projection()}
  const point={...proj.project(d),t}
  recordPoint(all,point);trail.push(point)
 }
 return {trail,all}
}
function showEvents(){
 $('log').replaceChildren()
 for(const e of review.events){
  const b=document.createElement('button')
  b.className='entry'
  b.style.setProperty('--color',e.error?'#ff827a':palette[0])
  const time=document.createElement('time')
  time.textContent=durationText(e.t)
  b.append(time,document.createTextNode(e.message))
  b.onclick=()=>seekReview(e.t)
  $('log').append(b)
 }
 if(!review.events.length)text('log','No flight events recorded.')
}
function showParams(){
 const q=$('paramFilter').value.toUpperCase()
 const rows=[...review.parameters].filter(([k])=>String(k).toUpperCase().includes(q))
 rows.sort(([a],[b])=>String(a).localeCompare(String(b)))
 text('paramRows',rows.map(([k,v])=>String(k).padEnd(18)+' '+v).join('\n')||'No matching parameters.')
}
function startReview(log,name){
 const flight=flightReplay(log)
 playReview(false)
 setOverview(false);origin=null;points=[];path=points
 $('layer').value='offline'
 setScene(false);resetAccuracy(false)
 const {trail,all}=buildReplayTrack(flight)
 review={...log,flight,trail,all,t:0,pathTimes:{length:trail.length,time:i=>trail[i].t}}
 $('overview').disabled=!trail.length
 if(trail.length)setOverview(true)
 $('seek').max=log.duration
 $('seek').disabled=$('playLog').disabled=!log.duration
 $('params').disabled=!log.parameters.size
 $('findField').value=''
 $('paramFilter').value=''
 document.title=name+' · Flight log · Vector'
 text('fileName',name)
 $('fileName').title=name
 text('logInfo',log.fields.size+' fields'+(log.skipped?' · '+log.skipped+(log.skipped===1?' byte':' bytes')+' skipped':''))
 showEvents()
 toggleAnalysis(true)
 const defaults=['ATT.Roll','ATT.DesRoll'].filter(k=>log.fields.has(k))
 chooseChannels(defaults.length?defaults:[...log.fields.keys()].slice(0,3))
 $('logStart').close()
 seekReview(trail[0]?.t??0)
}
async function openLog(file){
 if(!file||loadingLog)return
 loadingLog=true
 playReview(false)
 $('browseLog').disabled=true
 $('cancelLog').hidden=true
 if(!$('logStart').open)$('logStart').showModal()
 text('logResult','Reading '+file.name+'…')
 try{
  if(file.size>512*1024*1024)throw Error('Choose a log up to 512 MiB.')
  const buffer=await file.arrayBuffer()
  const log=await readDataFlash(buffer,f=>text('logResult','Indexing · '+Math.round(f*100)+'%'))
  startReview(log,file.name)
 }catch(err){
  text('logResult',err.message)
 }finally{
  $('browseLog').disabled=false
  $('cancelLog').hidden=!review
  loadingLog=false
 }
}
function setupReview(){
 document.body.classList.add('review')
 for(const id of ['readWP','connect','logLink','fields','range','pause','analyze','clear','clearTrack','record','export','erase'])$(id).hidden=true
 for(const id of ['params','loadLog','transport','fileName','logInfo'])$(id).hidden=false
 text('status','Log replay')
 $('status').className='badge demo'
 text('messagesTitle','Flight events')
 text('routeHelp','The reference is temporary and is cleared when you open another log.')
 $('logStart').oncancel=e=>{if(!review||loadingLog)e.preventDefault()}
 $('cancelLog').onclick=()=>$('logStart').close()
 $('loadLog').onclick=$('browseLog').onclick=()=>$('logFile').click()
 $('logFile').onchange=e=>{openLog(e.target.files[0]);e.target.value=''}
 document.ondragover=e=>e.preventDefault()
 document.ondrop=e=>{e.preventDefault();openLog(e.dataTransfer.files[0])}
 $('playLog').onclick=()=>{
  if(!playing&&review.t>=review.duration)seekReview(0)
  playReview(!playing)
 }
 $('seek').oninput=e=>seekReview(Number(e.target.value))
 $('params').onclick=()=>{showParams();$('parameters').showModal()}
 $('paramFilter').oninput=showParams
 $('closeParams').onclick=()=>$('parameters').close()
 $('logStart').showModal()
}
