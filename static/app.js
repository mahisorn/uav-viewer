const icons={
 pop:'M13 4h7v7M20 4L10 14M10 5H4v15h15v-6',
 folder:'M3 6h7l2 3h9v10H3z',
 route:'M7 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M7 6h10a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h10m5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 2',
 plug:'M6 8h12v4a6 6 0 0 1-12 0zM9 8V3m6 5V3m-3 15v4',
 box:'M12 2l10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10',
 map:'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17m6 3V5',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',focus:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5m0 12v5M1 12h5m12 0h5M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 full:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
 pin:'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 pulse:'M2 12h5l3-9 4 18 3-9h5',
 drone:'M5 5l14 14M5 19L19 5M8 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0m14 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0m14 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 sat:'M8 10l6-6 6 6-6 6zM7 9L3 5l4-4 4 4m5 10 4 4 4-4-4-4M2 14q7 0 8 8M2 18q3 0 4 4',
 battery:'M2 6h17v12H2zM22 10v4M6 10v4m4-4v4m4-4v4',
 plot:'M3 3v17h18M7 14l4-5 4 3 6-7',
 pause:'M8 5v14m8-14v14',play:'M6 4l13 8-13 8z',message:'M3 4h18v13H9l-6 4zM7 9h10m-10 4h6',
 trash:'M3 6h18M6 6l1 15h10l1-15M9 5V3h6v2m-5 5v7m4-7v7',
 alt:'M2 19l8-14 5 9 3-5 5 10zM7 11l3 2 2-2',
 speed:'M3 18a10 10 0 1 1 18 0zM12 14l5-6',
 climb:'M12 21V3m-7 7 7-7 7 7M5 21h14',
 air:'M2 8h10a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-3-3M4 16h10a3 3 0 1 1-3 3'
}
function icon(name,size=17){
 return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+icons[name]+'"/></svg>'
}
document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i))
const palette=['#51e6bb','#62afff','#ffba64','#c79aff']
const metrics=[['alt','Relative altitude','m'],['speed','Ground speed','m/s'],['climb','Vertical speed','m/s'],['air','Airspeed','m/s']]
const units=Object.fromEntries([...metrics,['pitch','Pitch','°'],['roll','Roll','°'],['heading','Heading','°'],['volts','Voltage','V'],['amps','Current','A'],['miss','Target distance','m'],['xte','Path error','m'],['vertical','Vertical error','m']].map(([k,l,u])=>[k,[l,u]]))
$('metrics').innerHTML=metrics.map(([key,label,u],i)=>'<div><small><i style="color:'+palette[i]+'">'+icon(key,16)+'</i>'+label+'</small><strong><span id="'+key+'"></span> <em>'+u+'</em></strong></div>').join('')
$('angles').innerHTML=['Roll','Pitch','Heading'].map(a=>'<div><small>'+a+'</small><strong id="'+a.toLowerCase()+'"></strong></div>').join('')
const text=(id,v)=>{$(id).textContent=v}
const number=(v,n=1,suffix='')=>v==null?'—':v.toFixed(n)+suffix
const utc=t=>new Date(t).toISOString().slice(11,19)
function log(message,severity=6,t=Date.now()){
 const row=document.createElement('div'),time=document.createElement('time')
 row.className='entry';time.textContent=utc(t)
 row.style.setProperty('--color',severity<=3?'#ff827a':severity===4?palette[2]:severity===5?palette[1]:palette[0])
 row.append(time,document.createTextNode(message));$('log').prepend(row)
 if($('log').childElementCount>120)$('log').lastChild.remove()
}
$('clear').onclick=()=>$('log').replaceChildren()

function horizon(d){
 if($('telemetry').hidden)return
 const [c,w,h]=canvasContext($('horizon'))
 c.fillStyle='#0c151f';c.fillRect(0,0,w,h);c.textAlign='center';c.font='11px monospace'
 if(d.pitch==null||d.roll==null){c.fillStyle='#adbed0';c.fillText('No attitude data',w/2,h/2);return}
 c.save();c.translate(w/2,h/2)
 c.save();c.rotate(-d.roll*rad)
 const scale=h/44
 c.translate(0,d.pitch*scale)
 const g=c.createLinearGradient(0,-h*.6,0,h*.6)
 g.addColorStop(0,'#225896');g.addColorStop(.499,'#5aa5dc');g.addColorStop(.5,'#956a4a');g.addColorStop(1,'#5d412f')
 c.fillStyle=g;c.fillRect(-w*2,-h*6,w*4,h*12)
 c.strokeStyle='white';c.fillStyle='white'
 for(let deg=-90;deg<=90;deg+=5){
  const y=-deg*scale, sz=deg===0?w:deg%10?12:26
  c.globalAlpha=deg===0?1:.83
  c.fillRect(-sz,y,sz*2,deg===0?2:1)
  if(deg&&deg%10===0){c.fillText(deg,-43,y+4);c.fillText(deg,43,y+4)}
 }
 c.restore()
 c.save();c.rotate(-d.roll*rad)
 for(let deg=-60;deg<=60;deg+=10){
  c.save();c.rotate(deg*rad);c.fillStyle='white';c.fillRect(-.7,-h*.45,1.4,deg%30===0?8:4);c.restore()
 }
 c.restore()
 c.fillStyle='#ffda5d';c.beginPath();c.moveTo(0,-h*.45+8);c.lineTo(-5,-h*.45+16);c.lineTo(5,-h*.45+16);c.fill()
 c.beginPath()
 for(const s of [-1,1]){c.moveTo(s*83,0);c.lineTo(s*35,0);c.lineTo(s*26,9);c.lineTo(s*17,0)}
 c.lineWidth=6;c.strokeStyle='#1e2936';c.stroke();c.lineWidth=3;c.strokeStyle='#ffdd58';c.stroke()
 c.beginPath();c.arc(0,0,4,0,PI*2);c.fill();c.restore()
}
function durationText(ms){
 if(ms==null)return '—'
 const seconds=Math.floor(ms/1000)
 return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
function instruments(d){
 text('time',utc(Date.now()))
 text('vehicle',reviewing?'Recorded flight':demo?'Quadcopter':fleet.size>1?selected.label:packet?.system?'System '+packet.system:'MAVLink')
 text('mode',d.mode||'—')
 text('airTime',durationText(d.airTime))
 $('timeEstimate').hidden=demo||d.airTime==null||!(selected?.timer||flightTimer).estimated
 text('armed',d.armed==null?'Unknown':d.armed?'Armed':'Disarmed')
 $('armed').className='badge'+(d.armed?'':' off')
 text('gps',d.fix==null?'GPS —':(['No GPS','No fix','2D fix','3D fix','DGPS','RTK float','RTK fixed','Static','PPP'][d.fix]||'GPS')+' · '+(d.sats??'—')+' sats')
 text('battery',number(d.volts,1,' V')+' · '+number(d.battery,0,'%'))
 for(const [k] of metrics)text(k,number(d[k]))
 for(const k of ['roll','pitch','heading'])text(k,number(d[k],k==='heading'?0:1,'°'))
 text('coords',d.lat==null?'No position':Math.abs(d.lat).toFixed(6)+'° '+(d.lat<0?'S':'N')+'  '+Math.abs(d.lon).toFixed(6)+'° '+(d.lon<0?'W':'E'))
 horizon(d)
 updateWindows()
}
Object.assign(units,liveLabels)
const groups={Navigation:['roll','navRoll','pitch','navPitch'],Vibration:['vibeX','vibeY','vibeZ'],
 Rates:['rollRate','pitchRate','yawRate'],GPS:['sats','hdop','fix'],Accuracy:['miss','xte','vertical'],Motion:['alt','speed','climb'],Attitude:['roll','pitch','heading'],Power:['volts','amps'],Speed:['speed','air','climb']}
let samples=[],paused=null,hover=null,hidden=new Set()
setupWindows();setupAnalysis()
function legend(){
 if(analysisOpen)return chooseChannels(groups[$('fields').value])
 hidden.clear()
 $('legend').replaceChildren()
 groups[$('fields').value].forEach((k,i)=>{
  const b=document.createElement('button')
  b.style.setProperty('--color',palette[i])
  b.textContent=(k==='alt'?'Altitude':units[k][0])+(units[k][1]?' ('+units[k][1]+')':'')
  b.onclick=()=>{if(hidden.has(k))hidden.delete(k);else hidden.add(k);b.classList.toggle('hidden')}
  $('legend').append(b)
 })
}
$('fields').onchange=legend;legend()
$('pause').onclick=()=>{
 zoomTimes=plotDrag=plotCache=null
 paused=paused?null:samples.slice()
 $('pause').innerHTML=icon(paused?'play':'pause')
 $('pause').title=paused?'Resume plots':'Pause plots'
}
$('graph').onpointermove=e=>hover=e.offsetX
$('graph').onpointerleave=()=>hover=null
function plot(){
 if(analysisOpen)return analysisPlot()
 const [c,w,h]=canvasContext($('graph')),l=34,r=w-16,b=h-22
 const keys=groups[$('fields').value], duration=parseInt($('range').value)*1000
 const rows=paused||samples,end=rows.at(-1)?.t||Date.now(),start=end-duration
 const data=rows.filter(p=>p.t>=start)
 let min=Infinity,max=-Infinity
 for(const p of data)for(const k of keys)if(!hidden.has(k)&&p[k]!=null){min=Math.min(min,p[k]);max=Math.max(max,p[k])}
 if(!isFinite(min)){min=0;max=1}
 const raw=Math.max(.1,(max-min)/4),pow=10**Math.floor(Math.log10(raw))
 const step=[1,2,2.5,5,10].find(x=>x*pow>=raw)*pow
 min=Math.floor(min/step)*step;max=Math.max(Math.ceil(max/step)*step,min+step)
 const x=t=>l+(t-start)*(r-l)/duration,y=v=>b-(v-min)*(b-10)/(max-min)
 c.font='10px monospace';c.fillStyle='#9dafc2';c.textAlign='right';c.strokeStyle='#2a3544';c.lineWidth=1
 for(let v=min;v<=max+.01;v+=step){
  c.fillText(+v.toFixed(2),l-8,y(v)+3)
  c.beginPath();c.moveTo(l,y(v));c.lineTo(r,y(v));c.stroke()
 }
 const count=w<520?4:6
 c.textAlign='center'
 for(let i=0;i<=count;i++){
  const t=start+duration*i/count
  c.fillText(i===count?(paused?'Hold':'Now'):'−'+Math.round((end-t)/1000)+'s',x(t),h-5)
  c.beginPath();c.moveTo(x(t),10);c.lineTo(x(t),b);c.stroke()
 }
 keys.forEach((k,i)=>{
  if(hidden.has(k))return
  c.beginPath();let prev=null
  for(const p of data){
   if(p[k]==null){prev=null;continue}
   if(!prev||p.t-prev.t>1500)c.moveTo(x(p.t),y(p[k]))
   else c.lineTo(x(p.t),y(p[k]))
   prev=p
  }
  c.strokeStyle=palette[i];c.lineWidth=2;c.stroke()
  if(prev){c.fillStyle=palette[i];c.beginPath();c.arc(x(prev.t),y(prev[k]),3,0,PI*2);c.fill()}
 })
 $('tip').style.display='none'
 if(hover!=null&&data.length){
  const p=data.reduce((a,b)=>Math.abs(x(a.t)-hover)<Math.abs(x(b.t)-hover)?a:b)
  c.fillStyle='#ffffff66';c.fillRect(x(p.t),10,1,b-10)
  text('tip',[utc(p.t),...keys.filter(k=>!hidden.has(k)).map(k=>units[k][0]+' '+number(p[k],2,units[k][1]?' '+units[k][1]:''))].join('\n'))
  Object.assign($('tip').style,{display:'block',top:'0',left:Math.max(0,Math.min(w-175,x(p.t)+7))+'px'})
 }
}

// Synthetic, continuous figure-eight. This never feeds the MAVLink receiver.
function simulated(t){
 const a=t*.052,x=246*sin(a),z=-126*sin(2*a)
 const vx=12.792*cos(a),vz=-13.104*cos(2*a)
 return {x,z,lat:-35.363261-z/111195,lon:149.16523+x/90700,
  alt:62+11*sin(t*.147)+4*cos(t*.34),climb:1.617*cos(t*.147)-1.36*sin(t*.34),
  speed:Math.hypot(vx,vz),air:Math.hypot(vx,vz)+2*cos(t*.42)+1,
  heading:(Math.atan2(vx,-vz)/rad+360)%360,roll:12*sin(a)+5*cos(t*.46),pitch:-4+4*sin(t*.32),
  navRoll:12*sin(a+.04)+5*cos(t*.46+.1),navPitch:-4+4*sin(t*.32+.09),hdop:.7,
  rollRate:.624*cos(a)-2.3*sin(t*.46),pitchRate:1.28*cos(t*.32),
  vibeX:2.5+sin(t*4),vibeY:3+cos(t*4.5),vibeZ:4+sin(t*5),
  mode:'AUTO',armed:true,vehicle:2,sats:16,fix:3,battery:84,volts:15.9+.1*cos(t*.6),amps:13+3*cos(.57*t)}
}
let demo=false,packet=null,lastPacket=-Infinity,connected=false,started=0,origin=null,points=[],lastEvent=0
let data={},position=null,chosen=false
const serverMode=document.documentElement.hasAttribute('data-viewer-server')
let inputBusy=false,adding=false,flightTimer
function storeSample(d,t,rows){
 rows.push({...d,t,power:d.volts!=null&&d.amps!=null?d.volts*d.amps:null})
 while(rows.length&&t-rows[0].t>121000)rows.shift()
}
function sample(d,t){
 storeSample(d,t,samples)
 position=locate(d,t,points)
}
function locate(d,t,trail){
 if(d.lat==null)return null
 if(!origin){
  origin=d
  if(showMission&&topView&&!following){geography.reset();fitRoute()}
 }
 const {x,z}=demo?d:projection().project(d)
 // Align aircraft with different home elevations to the first fix's home.
 const y=selected&&Number.isFinite(d.msl)&&Number.isFinite(origin.msl)?d.msl-(origin.msl-origin.alt):d.alt
 const point={x,y,z,t}
 recordPoint(trail,point)
 return point
}
// Clears only the drawn path in this tab. Plots, mission, results and passes are kept.
$('clearTrack').onclick=()=>{
 if(run||points.length<2)return
 clearTrail(points);rebuild(points,selected?.visual)
 log('Flight path cleared',6)
}
// Shift only the drawn ground to the aircraft's reported height, e.g. after barometer drift.
function groundControls(){
 $('groundTools').hidden=demo
 $('setGround').disabled=demo||!position
 $('resetGround').disabled=groundY===0
 text('groundInfo',groundY===0?'Ground drawn at home height.':'Ground drawn '+Math.abs(groundY).toFixed(1)+' m '+(groundY<0?'below':'above')+' home · display only.')
}
$('setGround').onclick=()=>{if(position){setGround(position.y);groundControls()}}
$('resetGround').onclick=()=>{setGround(0);groundControls()}
function switchSource(useDemo){
 if(run)finishPass("source changed")
 if(overview)followAircraft(true)
 flightTimer=new FlightTimer()
 demo=useDemo;started=Date.now();origin=null;points=[];samples=[];lastEvent=0;connected=false
 if(paused)$('pause').click()
 $('log').replaceChildren()
 path=points
 setScene(demo)
 resetAccuracy(demo)
 if(demo){
  for(let i=-1200;i<0;i++)sample(simulated(i/10),started+i*100)
  for(const [s,m,l] of [[96,'Demo telemetry started',5],[89,'GPS 3D fix acquired',6],[76,'Motors armed',6],[68,'Mode changed to AUTO',5],[40,'Reached waypoint 1',6],[13,'Reached waypoint 2',6]])log(m,l,started-s*1000)
 }else log('Listening for MAVLink heartbeat',5)
 tick(true)
}
// GPS_RAW_INT and GLOBAL_POSITION_INT can update at different times during
// EKF startup. Ignore the near-zero placeholder and recover if the estimator
// relocates before the next sample. Keep real positions on either axis valid.
function checkPosition(d,craft){
 const trail=craft?.points||points
 if(demo||d.lat==null)return
 if(!Number.isFinite(d.lat)||!Number.isFinite(d.lon)||Math.abs(d.lat)>90||Math.abs(d.lon)>180||
    (Math.abs(d.lat)<.001&&Math.abs(d.lon)<.001)||(!trail.length&&d.fix!=null&&d.fix<3)){
  delete d.lat;delete d.lon
  return
 }
 if(!origin||!trail.length)return
 const last=trail.at(-1)
 const {x,z}=projection().project(d)
 if(Math.hypot(x-last.x,z-last.z)<10000)return
 const active=!craft||craft===selected
 const rows=craft?.samples||samples
 if(active&&run)finishPass('position reset')
 // An established track survives long telemetry outages. Keep the
 // old segment and let recordPoint break the line at the new fix.
 if(last.t-trail[0].t>=5000||Date.now()-last.t>2500){
  if(active)log('Position jump · Starting a new track segment',4)
  return
 }
 clearTrail(trail)
 rows.length=0
 if(fleet.size<2){
  origin=null;geography.reset();center.set(0,0,0)
 }
 rebuild(trail,craft?.visual)
 if(active)log('Position discontinuity · Reset aircraft track',4)
}
function tick(force=false){
 const now=Date.now()
 if(inputs.size){
  packet=updateFleet(now)
  lastPacket=performance.now()
 }
 const fresh=performance.now()-lastPacket<2000
 data=demo?simulated((now-started)/1000):fresh?{...packet.data}:{}
 if(!inputs.size){
  checkPosition(data)
  data.airTime=demo?68000+now-started:flightTimer.update(data)
 }
 data.heading??=data.yaw
 const ok=data.armed!=null
 if(!demo){
  if(ok!==connected)log(ok?'Heartbeat received · System '+packet.system:'Heartbeat lost',ok?6:3)
  connected=ok
  for(const [t,level,message] of packet?.events||[])if(t>lastEvent){log(message,level,t);lastEvent=t}
 }
 text('status',demo?'Demo flight':ok?'Live MAVLink':packet?.system?'Link lost':'Waiting')
 $('status').className='badge '+(demo?'demo':ok?'':'off')
 let notice=''
 if(!demo&&fleet.size<2){
  if(!fresh)notice=serverMode?'Viewer server unavailable':'Disconnected · Open Connection'
  else if(packet.error)notice='Receiver error · '+packet.error
  else if(!ok)notice='Waiting for heartbeat · '+packet.source
  else if(data.lat==null)notice='Waiting for position'
  else if(!inputs.size&&!topView&&markerType==='model'&&(data.roll==null||data.pitch==null||data.heading==null))notice='Waiting for attitude'
 }
 text('notice',notice)
 // A parked aircraft below home usually means a stale home or barometer drift, not terrain.
 const below=!demo&&ok&&data.alt<-3&&(data.speed??0)<1
 $('altWarning').hidden=!below
 if(below)text('altWarning','Reported altitude '+(-data.alt).toFixed(1)+' m below home · check home position or barometer')
 groundControls()
 const n=points.at(-1)
 measure(data)
 if(inputs.size)storeSample(data,now,samples)
 else{
  sample(data,now)
  if(force||n!==points.at(-1))rebuild(points)
 }
 $('overview').disabled=drawing||(!points.length&&!fleet.size&&!showMission)
 if(overview)fitFlight()
 instruments(data);plot()
 if($('settings').open)details()
}
let portSession=null,applyingPort=false
function portPreview(){
 const port=Number($('udpPort').value)
 const host=packet.source.split(':')[1]
 const local=host==='0.0.0.0'||!host?'127.0.0.1':host
 text('forwardCommand',$('udpPort').validity.valid?'output add '+local+':'+port:'Enter a port from 1 to 65535.')
 $('applyPort').disabled=applyingPort||port===packet.udpPort||!$('udpPort').validity.valid||
     !!packet.plan?.busy||performance.now()-lastPacket>2000
}
function portMessage(message,error=false){
 text('portResult',message)
 $('portResult').classList.toggle('error',error)
}
$('udpPort').oninput=()=>{portMessage('');portPreview()}
$('udpForm').onsubmit=async e=>{
 e.preventDefault()
 if(applyingPort||$('applyPort').disabled)return
 const port=Number($('udpPort').value)
 applyingPort=true
 $('udpPort').disabled=true
 portMessage('Switching listener…')
 portPreview()
 try{
  const res=await fetch('/connection/udp',{method:'POST',headers:{
    'X-Viewer-Session':portSession,'X-UDP-Port':String(port)
  }})
  if(!res.ok)throw Error(res.status===409?await res.text():'Could not update the listener.')
  chosen=true
  if(demo)switchSource(false)
  portMessage('Listening on UDP '+port+'.')
 }catch(err){
  portMessage('Port unchanged. '+err.message,true)
 }finally{
  applyingPort=false
  $('udpPort').disabled=false
 }
}
function details(){
 if(!serverMode){
  const count=inputs.size
  text('details',demo?'Viewing synthetic demo data.':count?count+' connected source'+(count===1?'':'s'):'Disconnected.')
  text('link',count?(selected?selected.label+(connected?' selected':' · Heartbeat lost'):'Waiting for heartbeat'):'')
  for(const link of inputs.values()){
   const ids=[...link.systems].map(([id,rx])=>id+(rx.expires.armed>performance.now()?'':' (lost)'))
   link.info.textContent=link.source+'\n'+(ids.length?'SYS '+ids.join(', '):'Waiting for heartbeat'+(link.filter?' · SYS '+link.filter:''))
   link.stop.disabled=inputBusy
  }
  const kind=$('inputKind').value
  $('inputOptions').hidden=!!count&&!adding
  $('addInput').hidden=!count||adding
  $('inputKind').disabled=$('socketUrl').disabled=$('baud').disabled=inputBusy
  $('bridgePort').disabled=$('systemFilter').disabled=inputBusy
  $('sitlHelp').hidden=kind!=='sitl'
  $('missionHelp').hidden=kind!=='mission'
  $('customHelp').hidden=kind!=='custom'
  $('networkTools').hidden=kind!=='bridge'
  $('serialTools').hidden=kind!=='serial'
  $('serialSupport').hidden=!!navigator.serial
  $('serialConnect').disabled=inputBusy||!navigator.serial
  $('socketConnect').hidden=kind==='bridge'||kind==='serial'
  $('socketConnect').disabled=$('bridgeConnect').disabled=$('disconnect').disabled=inputBusy
  $('disconnect').hidden=count<2
  $('demo').hidden=demo||!!count
  $('demo').disabled=inputBusy
  return
 }
 $('udpForm').hidden=packet?.udpPort==null
 if(!$('udpForm').hidden){
  if(portSession!==packet.session){
   portSession=packet.session
   $('udpPort').value=packet.udpPort
  }
  portPreview()
 }
 text('details',demo?'Viewing synthetic demo data.':'Viewing MAVLink telemetry.')
 text('link',!packet?'Connecting to local server…':packet.source+' · '+(performance.now()-lastPacket>2000?'Server offline':packet.error|| (packet.data.armed==null?'No heartbeat':'System '+packet.system+' online')))
}
// Accept binary telemetry only. No MAVLink messages are sent to the socket.
function socketStream(address){
 let url
 try{url=new URL(address)}catch{throw Error('Enter a valid WebSocket URL.')}
 const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname)
 if(url.protocol!=='wss:'&&!(local&&url.protocol==='ws:'))throw Error('Use wss:// or a local ws:// address.')
 if(url.username||url.password||url.hash)throw Error('Remove credentials and fragments from the URL.')
 return new Promise((resolve,reject)=>{
  const socket=new WebSocket(url.href)
  socket.binaryType='arraybuffer'
  let controller
  function stop(error){
   clearTimeout(timer)
   socket.onclose=socket.onerror=socket.onmessage=socket.onopen=null
   socket.close()
   if(!controller)reject(error)
   else if(error)controller.error(error)
  }
  const timer=setTimeout(()=>stop(Error('WebSocket timed out. Check the source and local network permission.')),20000)
  socket.onopen=()=>{
   clearTimeout(timer)
   resolve(new ReadableStream({
    start(c){controller=c},
    cancel(){stop()}
   }))
  }
  socket.onmessage=event=>{
   if(typeof event.data==='string')return stop(Error('This endpoint sends text. Select a binary MAVLink stream.'))
   controller.enqueue(new Uint8Array(event.data))
  }
  socket.onclose=socket.onerror=()=>stop(Error('WebSocket closed. Check the source, address and browser permissions.'))
 })
}
function bridgeCommands(){
 const port=$('bridgePort').value
 const origin=location.origin==='https://mahisorn.github.io'?'':' '+location.origin
 const args=origin+(port==='8765'?'':' --port '+port)
 let udp=14551
 while([...inputs.values()].some(link=>link.source.includes('udp:')&&link.source.endsWith(':'+udp)))udp++
 const example='127.0.0.1:'+udp
 text('udpExample',example)
 text('bridgeCommands',validNumber(port)?['udp:'+example,'tcp:127.0.0.1:5762'].map(s=>'node bridge.js '+s+args).join('\n'):'Enter a port from 1 to 65535.')
}
function validNumber(value,max=65535){
 return /^\d{1,5}$/.test(value)&&+value>=1&&+value<=max
}
async function connectInput(kind){
 if(inputBusy)return
 const filter=$('systemFilter').value
 const bridgePort=$('bridgePort').value
 if($('systemFilter').validity.badInput||filter&&!validNumber(filter,255))return text('inputResult','Enter a system ID from 1 to 255 or leave it blank.')
 if(kind==='bridge'&&!validNumber(bridgePort))return text('inputResult','Enter a bridge port from 1 to 65535.')
 let key=kind,short=kind,port,link
 if(kind==='bridge'){short=String(Number(bridgePort));key='bridge:'+short}
 if(kind==='custom'){
  try{
   const url=new URL($('socketUrl').value.trim())
   key=url.href
   short=url.host
  }catch{return text('inputResult','Enter a valid WebSocket URL.')}
 }
 if(inputs.has(key))return text('inputResult','This source is already connected.')
 inputBusy=true;details();text('inputResult','Connecting…')
 try{
  let source,stream
  if(kind==='serial'){
   const baud=Number($('baud').value)
   const device=await navigator.serial.requestPort()
   await device.open({baudRate:baud})
   port=device
   source='Serial · '+baud+' baud'
   stream=port.readable
  }else if(kind==='bridge'){
   if(location.protocol==='file:')throw Error('Open the hosted viewer to connect a bridge.')
   const controller=new AbortController()
   const timer=setTimeout(()=>controller.abort(),30000)
   const response=await fetch('http://127.0.0.1:'+short+'/mavlink',{
    credentials:'omit',redirect:'error',signal:controller.signal
   }).finally(()=>clearTimeout(timer))
   if(!response.ok||!response.body)throw Error('Bridge rejected connection')
   source='Bridge '+short+' · '+(response.headers.get('X-MAVLink-Source')||'Network')
   stream=response.body
  }else{
   const mission=kind==='mission',custom=kind==='custom'
   const address=custom?$('socketUrl').value.trim():mission?'ws://127.0.0.1:56781/websocket/raw':'ws://127.0.0.1:8766'
   stream=await socketStream(address)
   source=custom?'WebSocket · '+new URL(address).host:mission?'Mission Planner':'SITL / MAVProxy'
  }
  text('inputResult','')
  link=new MavlinkReceiver(source,Number(filter)||null)
  link.key=key;link.short=short
  if(kind==='custom'){
   let n=1
   while([...inputs.values()].some(input=>input.short===link.short))link.short=short+' #'+(++n)
   link.source='WebSocket · '+link.short
  }
  link.reader=stream.getReader()
  link.row=document.createElement('div')
  link.info=document.createElement('span')
  link.stop=document.createElement('button')
  link.stop.textContent='Disconnect'
  link.stop.onclick=()=>link.reader.cancel().catch(()=>{})
  link.row.append(link.info,link.stop)
  $('connections').append(link.row)
  inputs.set(key,link)
  inputBusy=adding=false
  $('settings').close()
  if(inputs.size===1)switchSource(false)
  $('systemFilter').value=''
  while(true){
   const {value,done}=await link.reader.read()
   if(done)break
   link.feed(value)
  }
 }catch(err){
  if(err.name==='NotFoundError')text('inputResult','')
  else{
   const message=kind==='bridge'&&location.protocol!=='file:'?'Check bridge '+short+' and local network access.':err.message
   text('inputResult',message)
   if(link)log(message,3)
  }
 }finally{
  // A different connection may be opening when this stream ends.
  if(link?.reader){
   link.reader.releaseLock()
   removeInput(link)
  }else inputBusy=false
  if(port)await port.close().catch(err=>text('inputResult',err.message))
  details()
 }
}
$('connect').onclick=()=>{portSession=null;portMessage('');details();$('settings').showModal()}
$('close').onclick=()=>$('settings').close()
for(const id of ['demo','live'])$(id).onclick=()=>{chosen=true;switchSource(id==='demo');$('settings').close()}
if(reviewing){
 setupReview()
}else if(!serverMode){
 $('readWP').hidden=$('live').hidden=true
 $('browserTools').hidden=false
 $('bridgePort').oninput=bridgeCommands
 bridgeCommands()
 $('addInput').onclick=()=>{
  adding=true;text('inputResult','')
  let port=Number($('bridgePort').value)
  while(inputs.has('bridge:'+port))port=port===65535?8765:port+1
  $('bridgePort').value=String(port)
  bridgeCommands();details()
 }
 $('inputKind').onchange=()=>{text('inputResult','');details()}
 $('socketConnect').onclick=()=>connectInput($('inputKind').value)
 $('bridgeConnect').onclick=()=>connectInput('bridge')
 $('serialConnect').onclick=()=>connectInput('serial')
 $('disconnect').onclick=()=>Promise.all([...inputs.values()].map(link=>link.stop.onclick()))
 switchSource(true)
}else{
 $('serverTools').hidden=false
 const stream=new EventSource('/events')
 stream.onmessage=e=>{
  const first=!packet,previous=packet
  packet=JSON.parse(e.data);lastPacket=performance.now()
  if(packet.plan&&packet.session===previous?.session){
   packet.plan.route??=previous.plan?.route
   packet.plan.results??=previous.plan?.results
   packet.plan.items??=previous.plan?.items
  }
  if(!chosen&&(first||(!packet.explicit&&demo&&packet.data.armed!=null))){
   switchSource(!packet.explicit&&packet.data.armed==null)
  }else if(!demo && previous?.session!==packet.session)switchSource(false)
 }
 stream.onerror=()=>{lastPacket=-Infinity}
 switchSource(false)
}
let lastRender=0,lastSample=-Infinity
function refreshDashboard(){
 const t=performance.now()
 if(t-lastSample>=95){
  lastSample=t
  if(reviewing)reviewTick()
  else tick()
 }
 if(document.hidden)renderFrame(t)
}
setInterval(refreshDashboard,100)
function renderFrame(t){
 if((!reviewing||review)&&t-lastRender>30){
  if(demo){const d=simulated((Date.now()-started)/1000);renderScene(d,{x:d.x,z:d.z,y:d.alt})}
  else renderScene(data,position)
  overlay()
  drawSymbol()
  lastRender=t
 }
}
function frame(t){
 renderFrame(t)
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
