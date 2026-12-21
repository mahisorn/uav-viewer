// A system ID is unique only within its own input. Keep framing and
// cancellation on the link, telemetry and render state on each aircraft.
const inputs=new Map(), fleet=new Map()
let selected=null, fitting=false
function addAircraft(link,system,rx){
 const used=new Set([...fleet.values()].map(v=>v.color))
 let color=palette.find(c=>!used.has(c))
 for(let i=palette.length;!color||used.has(color);i++)color=new T.Color().setHSL(i*.618%1,.88,.7).getStyle()
 const button=document.createElement('button')
 const craft={link,system,rx,color,button,timer:new FlightTimer(),points:[],samples:[],position:null,data:{},visual:createVisual(color)}
 fleet.set(rx,craft)
 button.style.setProperty('--color',color)
 button.title=link.source
 button.onclick=()=>{
  selectAircraft(craft)
  followAircraft(true)
  tick()
 }
 $('aircraftList').append(button)
 if(!selected)selectAircraft(craft)
}
function selectAircraft(craft){
 if(selected===craft)return
 if(run)finishPass('aircraft changed')
 if(selected)selected.accuracy={route,historyRows,target,tolerance:$('tolerance').value,scope:$('scope').selectedIndex}
 selected=craft
 document.title=(craft?'SYS '+craft.system+' · '+craft.link.short+' · ':'')+'Vector · UAV Viewer'
 samples=craft?.samples||[]
 points=craft?.points||[]
 position=craft?.position||null
 if(paused)$('pause').click()
 connected=false;lastEvent=0
 $('log').replaceChildren()
 resetAccuracy(false,craft)
}
function removeInput(link){
 inputs.delete(link.key)
 link.row.remove()
 for(const [rx,v] of fleet){
  if(v.link!==link)continue
  v.button.remove()
  disposeVisual(v.visual)
  fleet.delete(rx)
 }
 if(selected?.link===link)selectAircraft(fleet.values().next().value)
 if(fleet.size<2){
  $('fleet').hidden=true
  if(fitting)followAircraft(true)
 }
 if(!inputs.size){
  if(overview)followAircraft(true)
  packet=null;lastPacket=-Infinity;adding=false
  origin=null;geography.reset();setGround(0)
 }
 tick()
}
function setFitting(on){
 if(on)setOverview(false)
 fitting=on
 $('fitAll').classList.toggle('active',on)
 if(on){following=false;$('follow').classList.remove('active')}
}
function followAircraft(on){
 if(on&&overview){distance=detailDistance;setOverview(false)}
 setFitting(false)
 following=on
 $('follow').classList.toggle('active',on)
}
$('fitAll').onclick=()=>setFitting(!fitting)
function fitAircraft(){
 const live=[...fleet.values()].map(v=>v.position).filter(Boolean)
 if(!live.length)return
 const bounds=new T.Box3().setFromPoints(live)
 bounds.getCenter(center)
 const el=topView?map:stage,aspect=el.clientWidth/el.clientHeight
 if(!aspect)return
 const span=bounds.getSize(new T.Vector3())
 // Project the offsets along the camera's right, up and depth axes.
 // Leave room for labels and the view controls above the aircraft.
 let needed=Math.max(span.x/aspect,span.z)*.64
 if(!topView){
  const slope=Math.tan(camera.fov*rad/2)
  let range=0
  for(const p of live){
   const x=p.x-center.x,y=p.y-center.y,z=p.z-center.z
   const right=x*cos(bearing)-z*sin(bearing),forward=x*sin(bearing)+z*cos(bearing)
   const up=y*cos(tilt)-forward*sin(tilt),depth=y*sin(tilt)+forward*cos(tilt)
   const margin=Math.max(Math.abs(right)/(.67*aspect),Math.abs(up)/.5)
   range=Math.max(range,depth+margin/slope,depth*1.8)
  }
  needed=range/Math.max(1,Math.abs(center.y)/95)
 }
 if(!topView&&needed>sceneLimit){
  view(true)
  return fitAircraft()
 }
 distance=Math.max(70,Math.min(topView?mapLimit:sceneLimit,needed))
}
function updateFleet(now){
 for(const link of inputs.values()){
  for(const [system,rx] of link.systems)if(!fleet.has(rx))addAircraft(link,system,rx)
 }
 $('fleet').hidden=fleet.size<2
 const ids=new Set(),duplicates=new Set()
 for(const {system} of fleet.values()){
  if(ids.has(system))duplicates.add(system)
  ids.add(system)
 }
 let newPosition=false
 for(const v of fleet.values()){
  const d=v.rx.snapshot()
  d.heading??=d.yaw
  checkPosition(d,v)
  d.airTime=v.timer.update(d)
  v.data=d
  v.label='SYS '+v.system
  if(duplicates.has(v.system))v.label+=' · '+v.link.short
  const lost=d.armed==null
  const label=v.label+(lost?' · Lost':d.lat==null?' · No fix':'')
  if(v.button.textContent!==label)v.button.textContent=label
  v.button.classList.toggle('lost',lost)
  v.button.classList.toggle('active',v===selected)
  v.button.setAttribute('aria-pressed',String(v===selected))
  const last=v.points.at(-1)
  v.position=locate(d,now,v.points)
  if(v.position&&!v.located){newPosition=true;v.located=true}
  if(last!==v.points.at(-1))rebuild(v.points,v.visual)
  if(v!==selected)storeSample(d,now,v.samples)
 }
 if(newPosition&&following&&fleet.size>1&&!drawing&&!run)setFitting(true)
 position=selected?.position||null
 const link=selected?.link||inputs.values().next().value
 return {source:link.source,system:selected?.system,data:selected?.data||{},events:selected?.rx.events||[]}
}
