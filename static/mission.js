// Aircraft preferences apply to both the model and the canvas overlay.
let markerType='model',markerScale=1
try{
 const prefs=JSON.parse(localStorage.getItem('vector.aircraft'))
 if(['model','arrow','dot'].includes(prefs?.type))markerType=prefs.type
 if(prefs?.scale>=.15&&prefs.scale<=1.5)markerScale=prefs.scale
}catch{}
$('markerType').value=markerType
$('markerScale').value=markerScale*100
function appearance(){
 markerType=$('markerType').value
 markerScale=Number($('markerScale').value)/100
 $('scaleValue').textContent=Math.round(markerScale*100)+'%'
 try{localStorage.setItem('vector.aircraft',JSON.stringify({type:markerType,scale:markerScale}))}catch{}
}
appearance()
$('markerType').onchange=$('markerScale').oninput=appearance
// Scene display switches, stored separately from the aircraft symbol.
try{
 const prefs=JSON.parse(localStorage.getItem('vector.display'))
 if(typeof prefs?.fog==='boolean')$('fogOn').checked=prefs.fog
 if(typeof prefs?.contours==='boolean')$('contours').checked=prefs.contours
}catch{}
function display(){
 fogOn=$('fogOn').checked!==false
 contour.on.value=$('contours').checked?1:0
 try{localStorage.setItem('vector.display',JSON.stringify({fog:fogOn,contours:!!contour.on.value}))}catch{}
}
display()
$('fogOn').onchange=$('contours').onchange=display
$('displayBtn').onclick=()=>{
 $('displayOptions').hidden=!$('displayOptions').hidden
 $('displayBtn').setAttribute('aria-expanded',String(!$('displayOptions').hidden))
}
function drawSymbol(){
 const [c,w,h]=canvasContext($('symbol'))
 if(!fleet.size){
  if(marker&&(markerType!=='model'||reviewing&&!topView&&!aircraft.visible))drawMarker(c,w,h,marker,data,'#32ffd3',true)
  return
 }
 for(const v of fleet.values()){
  if(!v.position)continue
  const symbol=topView||!v.visual.aircraft.visible
  drawMarker(c,w,h,v.position,v.data,v.color,symbol,fleet.size>1?v.label:null,v===selected)
 }
}
function drawMarker(c,w,h,marker,data,color,symbol,label,active){
 const angle=data.heading??data.yaw
 const screen=(x,z)=>{
  if(topView)return [w/2+(x-center.x)*h/(3*distance),h/2+(z-center.z)*h/(3*distance)]
  const v=new T.Vector3(x,marker.y,z).project(camera)
  if(v.z>1||v.z< -1)return null
  return [(1+v.x)*w/2,(1-v.y)*h/2]
 }
 const a=screen(marker.x,marker.z)
 if(!a)return
 if(label){
  c.save()
  c.font='bold 12px monospace'
  const width=c.measureText(label).width+14
  const gap=symbol?24:Math.max(26,h*.095*modelScale())
  const x=a[0]-width/2,above=a[1]-gap-21
  const y=above<118?a[1]+gap:above
  c.fillStyle='#091320ed';c.fillRect(x,y,width,21)
  if(active){c.strokeStyle=color;c.strokeRect(x,y,width,21)}
  c.fillStyle=color;c.fillText(label,x+7,y+15)
  c.restore()
 }
 if(!symbol)return
 const b=angle==null?null:screen(marker.x+sin(angle*rad),marker.z-cos(angle*rad))
 c.save();c.translate(...a);c.scale(markerScale,markerScale)
 c.beginPath()
 if(markerType==='dot'||!b)c.arc(0,0,7,0,2*PI)
 else{
  c.rotate(Math.atan2(b[0]-a[0],a[1]-b[1]))
  c.moveTo(0,-14);c.lineTo(10,11);c.lineTo(0,7);c.lineTo(-10,11);c.closePath()
 }
 c.fillStyle=color;c.fill();c.lineJoin='round'
 c.strokeStyle='#0a1924';c.lineWidth=4;c.stroke()
 c.strokeStyle='#fff';c.lineWidth=1.4;c.stroke();c.restore()
}

// A downloaded plan is separate from the editable local route and its pass history.
let showMission=false,localReference,loadedRevision=0,resultVersion=-1
let shownItems=null,requestToken=0,readPending=false,readError='',lastPlanStatus='',requestId=0,aircraftHistory=[]
function resetMission(){
 shownItems=null
 $('missionItems').hidden=true
 showMission=false;localReference=null;loadedRevision=0;resultVersion=-1
 readPending=false;readError='';lastPlanStatus='';aircraftHistory=[];requestId++
 $('missionTools').hidden=$('lastReach').hidden=true
 $('arrivalTable').open=false
 $('autoWP').checked=true
 $('usePlan').checked=false
 $('edit').disabled=$('draw').disabled=false
}
function selectRoute(on,fit=false){
 if(on===showMission||run)return
 if(drawing)setDrawing(false)
 if(on){
  localReference={route,target,historyRows}
  route=packet.plan.route
  historyRows=aircraftHistory
  target=0
 }else{
  aircraftHistory=historyRows
  ;({route,target,historyRows}=localReference)
 }
 showMission=on
 $('usePlan').checked=on
 $('edit').disabled=$('draw').disabled=on
 if(!origin)geography.reset()
 changed()
 if(fit&&route.length)fitRoute()
}
$('usePlan').onchange=()=>selectRoute($('usePlan').checked,true)
$('target').addEventListener('change',()=>{$('autoWP').checked=false})
$('readWP').onclick=async()=>{
 if(demo||!connected||run||readPending||!packet?.plan||packet.plan.busy)return
 const id=++requestId
 requestToken=packet.plan.completed+1
 readPending=true;readError=''
 if(!accuracyOn)toggleAccuracy()
 try{
  const response=await fetch('/mission/read',{method:'POST',headers:{'X-Viewer-Session':packet.session}})
  if(id!==requestId)return
  if(!response.ok)throw Error('Mission read failed. Check connection.')
 }catch(e){if(id===requestId){readPending=false;readError=e.message}}
}
function showResults(rows){
 $('arrivalTitle').textContent='Reached waypoints · '+rows.length
 $('arrivalCSV').disabled=!rows.length
 $('arrivals').replaceChildren()
 for(const row of rows.slice().reverse()){
  const tr=document.createElement('tr')
  for(const value of [row.seq,utc(row.time),number(row.trigger,2),number(row.closest,2)+(row.updating?' …':'')]){
   const td=document.createElement('td')
   td.textContent=value;tr.append(td)
  }
  $('arrivals').append(tr)
 }
 const row=rows.at(-1)
 $('lastReach').hidden=!row
 if(row){
  text('lastReach','WP '+row.seq+' reached · Closest '+number(row.closest,2,' m')+(row.updating?' …':'')+
       '\nAt trigger '+number(row.trigger,2,' m')+' · '+utc(row.time))
 }
}
$('lastReach').onclick=()=>{
 if(!accuracyOn)toggleAccuracy()
 $('arrivalTable').open=true
 $('arrivalTable').scrollIntoView({block:'nearest'})
}
$('arrivalCSV').onclick=()=>{
 const rows=packet.plan.results
 const csv=['sequence,utc,trigger_m,closest_m,updating',...rows.map(r=>[r.seq,new Date(r.time).toISOString(),r.trigger,r.closest,r.updating].join(','))].join('\r\n')
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}))
 link.download='waypoint-results.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
function updateMission(d){
 const plan=demo?null:packet?.plan
 if(!connected&&!demo&&readPending){readPending=false;readError='Link lost during mission read.'}
 $('readWP').disabled=demo||!connected||!plan||!!run||drawing||readPending||plan.busy
 text('readLabel',plan?.busy||readPending?'Reading…':'Read waypoints')
 if(!plan)return
 if(plan.items && shownItems!==plan.items){
  shownItems=plan.items
  $('missionItems').hidden=!shownItems.length
  text('itemCount','Aircraft mission items · '+shownItems.length)
  $('itemRows').replaceChildren()
  for(const item of shownItems){
   const tr=document.createElement('tr')
   for(const value of [item.seq,item.command,item.frame,item.reason]){
    const td=document.createElement('td')
    td.textContent=value;tr.append(td)
   }
   $('itemRows').append(tr)
  }
 }
 if($('missionReport')){
  const report=[packet.peer,packet.system?'System '+packet.system:null,d.missionState?.replaceAll('_',' '),
   d.missionTotal!=null?d.missionTotal+' mission commands':null]
  text('missionReport',report.filter(Boolean).join(' · '))
 }
 const hasRoute=!!plan.route?.length
 const newPlan=loadedRevision!==plan.revision
 // Receive mission snapshots on the event stream, including downloads by other tabs.
 if(!plan.busy&&!run&&(newPlan||readPending&&plan.completed>=requestToken)){
  if(newPlan){
   if(showMission)selectRoute(false)
   loadedRevision=plan.revision
   resultVersion=-1
   aircraftHistory=[]
  }
  if(hasRoute&&(newPlan||readPending&&plan.success)){
   const fit=readPending||(!origin&&!connected)
   if(!showMission)selectRoute(true,fit)
   else if(fit&&route.length)fitRoute()
  }
  readPending=false
 }
 $('missionTools').hidden=!(readPending||plan.status||readError||plan.revision)
 $('usePlanLabel').hidden=!hasRoute
 $('autoLabel').hidden=!showMission
 $('usePlan').disabled=!!run||drawing
 $('autoWP').disabled=!!run
 $('arrivalTable').hidden=!hasRoute
 $('edit').disabled=$('draw').disabled=showMission||!!run||readPending
 const status=readError||(readPending&&!plan.busy?'Requesting mission…':plan.status)
 if(status!==lastPlanStatus){
  text('planStatus',status)
  if(status&&!plan.busy&&!readPending)log(status,hasRoute?5:4)
  lastPlanStatus=status
 }
 if(resultVersion!==plan.version){
  resultVersion=plan.version
  showResults(plan.results||[])
 }
 if(showMission&&!run&&$('autoWP').checked&&d.mission!=null){
  const index=route.findIndex(p=>p.seq===d.mission)
  if(index>=0&&index!==target){
   target=index
   refreshRoute()
  }
 }
}
