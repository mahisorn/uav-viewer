// Keep the detailed 3D curtain short. Older points form a simplified 2D
// polyline per aircraft. A gap always starts a new line, even after thinning.
const archives=new WeakMap()
const recentLimit=1500,archiveLimit=4096
function simplifyTrack(points,tolerance){
 const keep=new Uint8Array(points.length)
 const spans=[]
 let start=0
 for(let i=1;i<=points.length;i++){
  if(i===points.length||points[i].gap){
   spans.push([start,i-1])
   start=i
  }
 }
 // Iterative Douglas-Peucker, in horizontal map metres.
 while(spans.length){
  const [lo,hi]=spans.pop(),a=points[lo],b=points[hi]
  keep[lo]=keep[hi]=1
  const dx=b.x-a.x,dz=b.z-a.z,length=dx*dx+dz*dz||1
  let max=tolerance*tolerance,split=0
  for(let i=lo+1;i<hi;i++){
   const x=points[i].x-a.x,z=points[i].z-a.z
   const u=Math.max(0,Math.min(1,(dx*x+dz*z)/length))
   const error=(x-u*dx)**2+(z-u*dz)**2
   if(error>max){max=error;split=i}
  }
  if(split)spans.push([lo,split],[split,hi])
 }
 return points.filter((_,i)=>keep[i])
}
function recordPoint(trail,p){
 const last=trail.at(-1)
 p.gap=!!last&&(p.t-last.t>2500||Math.hypot(p.x-last.x,p.z-last.z)>=10000)
 if(last&&!p.gap&&p.t-last.t<400)return
 trail.push(p)
 if(trail.length<=recentLimit)return
 let past=archives.get(trail)
 if(!past){past=[];archives.set(trail,past)}
 past.push(trail.shift())
 if(past.length>archiveLimit){
  const reduced=simplifyTrack(past,3)
  // Bound work even for a very noisy path or thousands of short segments.
  if(reduced.length>archiveLimit*.8){
   const thinned=[reduced[0]]
   for(let i=2;i<reduced.length;i+=2){
    const p=reduced[i]
    if(reduced[i-1].gap)p.gap=true
    thinned.push(p)
   }
   if(thinned.at(-1)!==reduced.at(-1))thinned.push(reduced.at(-1))
   archives.set(trail,thinned)
  }else archives.set(trail,reduced)
 }
}
function clearTrail(trail){
 archives.delete(trail)
 trail.length=0
}
function eachTrackPoint(trail,visit){
 archives.get(trail)?.forEach(visit)
 trail.forEach(visit)
}

const mapLimit=500000,sceneLimit=10000
let overview=false,detailDistance=178
function setOverview(on){
 if(on===overview)return
 overview=on
 $('two').classList.toggle('active',topView&&!on)
 $('overview').classList.toggle('active',on)
 $('overview').setAttribute('aria-pressed',String(on))
 if(on){
  detailDistance=Math.min(distance,sceneLimit)
  followAircraft(false)
  view(true)
  fitFlight()
 }
}
function fitMap(bounds){
 if(bounds.isEmpty())return
 const {min,max}=bounds
 center.x=(min.x+max.x)/2
 center.z=(min.z+max.z)/2
 const aspect=map.clientWidth/Math.max(1,map.clientHeight)||1
 distance=Math.max(35,Math.min(mapLimit,Math.max((max.x-min.x)/aspect,max.z-min.z)*.62))
}
function fitFlight(){
 const bounds=new T.Box3()
 const include=p=>bounds.expandByPoint(p)
 if(fleet.size){
  for(const v of fleet.values()){
   eachTrackPoint(v.points,include)
   if(v.position)include(v.position)
  }
 }else{
  eachTrackPoint(reviewing?review.all:points,include)
  if(position)include(position)
 }
 const proj=projection()
 if(proj&&(showMission||accuracyOn||run))for(const p of route)include(proj.project(p))
 fitMap(bounds)
}
$('overview').onclick=()=>{
 if(overview)followAircraft(true)
 else setOverview(true)
}
