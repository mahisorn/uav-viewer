// World coordinates are east, relative altitude and south, in metres.
const T = THREE
const {sin,cos,PI} = Math, rad=PI/180
const scene=new T.Scene(), camera=new T.PerspectiveCamera(49,1,.2,60000)
const stage=$('stage'), map=$('map')
let renderer
try {
  renderer=new T.WebGLRenderer({antialias:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  stage.append(renderer.domElement)
} catch { $('three').disabled=true; $('three').title='WebGL 2 required' }
const sun=new T.DirectionalLight(0xfff3d6,2.1)
sun.position.set(-500,650,300)
scene.add(sun,new T.HemisphereLight(0xe0f3ff,0x9aada5,1.65))
const terrain=new T.Group(), grid=new T.Group(), aircraft=new T.Group()
scene.add(terrain,grid,aircraft)
for(const step of [20,100,1000]){
  const lines=new T.GridHelper(step*100,100,0x528595,step===20?0x263948:0x395566)
  lines.userData.step=step;lines.position.y=-.1
  grid.add(lines)
}
const river=z=>-95+105*sin(z*.008)+50*sin(z*.015)
function height(x,z){
  const bank=Math.abs(x-river(z))
  const rolling=8+4*sin(.028*x+.013*z)+3*cos(.032*z)+2*sin(.055*x+.04*z)
  const mountain=Math.max(0,Math.hypot(x*.88,z)-330)
  return Math.min(bank*.42-14,rolling+mountain*(.28+.13*cos(x*.013+z*.005)+.095*sin(z*.026)+.04*sin(.06*x+z*.04)))
}
// Height contours drawn on terrain surfaces, in world height (metres relative to the
// 3D zero: home for live terrain, the synthetic origin for the demo). Every fifth line is
// stronger. Lines fade where they would crowd closer than a few pixels.
const contour={on:{value:0},step:{value:20}}
// Display-only vertical shift of the drawn ground (terrain, grid, track curtain), in metres.
// Telemetry, plots, contour heights and accuracy keep the reported relative altitude.
let groundY=0
function setGround(y){
  groundY=y
  grid.position.y=terrain.position.y=geography.surface.position.y=y
  rebuild(path)
  for(const v of fleet.values())rebuild(v.points,v.visual)
}
let fogOn=true
function contoured(material){
  material.onBeforeCompile=shader=>{
    shader.uniforms.contourOn=contour.on;shader.uniforms.contourStep=contour.step
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying float vContourY;')
      .replace('#include <project_vertex>','#include <project_vertex>\nvContourY=(modelMatrix*vec4(transformed,1.0)).y;')
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nvarying float vContourY;\nuniform float contourOn,contourStep;')
      .replace('#include <fog_fragment>',`if(contourOn>.5){
  float c=vContourY/contourStep, w=fwidth(c);
  float minor=1.-min(abs(fract(c-.5)-.5)/max(w*1.1,1e-6),1.);
  float c5=c/5., w5=fwidth(c5);
  float major=1.-min(abs(fract(c5-.5)-.5)/max(w5*2.,1e-6),1.);
  float line=max(minor*.75,major)*(1.-smoothstep(.12,.35,w));
  gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(1.,.93,.55),line*.9);
}
#include <fog_fragment>`)
  }
  material.customProgramCacheKey=()=>'contour'
  return material
}
function landscape(){
  let seed=42
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  const plane=new T.PlaneGeometry(3200,3200,320,320).rotateX(-PI/2)
  const p=plane.attributes.position, colors=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),h=height(x,z)+random()*1.4
    p.setY(i,h)
    const meadow=new T.Color(0x8fae60).lerp(new T.Color(0x396f53),.45+.27*sin(.034*x+.014*z)+.23*cos(.04*z))
    if(h<2)meadow.set(0xc2bb8b)
    if(h>55)meadow.lerp(new T.Color(0x606d70),Math.min(1,(h-55)/95))
    if(h>230)meadow.lerp(new T.Color(0xf1f8ff),Math.min(1,(h-230)/85))
    colors.push(...meadow.multiplyScalar(.87+.18*random()).toArray())
  }
  plane.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  terrain.add(new T.Mesh(plane,contoured(new T.MeshStandardMaterial({vertexColors:true,flatShading:true}))))
  const water=new T.Mesh(new T.PlaneGeometry(3200,3200).rotateX(-PI/2),new T.MeshBasicMaterial({color:0x48a7bc}))
  terrain.add(water)
  const dummy=new T.Object3D()
  const trees=new T.InstancedMesh(new T.ConeGeometry(.32,1,6),new T.MeshStandardMaterial({flatShading:true}),26000)
  const shadows=new T.InstancedMesh(new T.CircleGeometry(1,7).rotateX(-PI/2),new T.MeshBasicMaterial({color:0x24442d,transparent:true,opacity:.35}),13000)
  let n=0
  for(let i=0;i<39000 && n<13000;i++){
    const x=(random()-.5)*1350,z=(random()-.5)*1350,h=height(x,z)
    if(h<2 || sin(x*.038+z*.013)+cos(z*.048-x*.014)+sin(.11*x+.08*z)*.6 < random()*1.6-.65)continue
    const size=4+random()*10
    const shade=new T.Color().setHSL(.385+random()*.052,.31+random()*.23,.16+random()*.155)
    for(let j=0;j<2;j++){
      dummy.position.set(x,h+size*(.29+j*.36),z)
      dummy.scale.setScalar(size*(1-j*.24))
      dummy.updateMatrix()
      trees.setMatrixAt(n*2+j,dummy.matrix)
      trees.setColorAt(n*2+j,shade)
    }
    dummy.position.set(x+size*.23,h+.95,z-size*.12)
    dummy.scale.set(size*.5,1,size*.25)
    dummy.updateMatrix()
    shadows.setMatrixAt(n,dummy.matrix)
    n++
  }
  trees.count=n*2; shadows.count=n
  terrain.add(trees,shadows)
}
const rotors=[], quad=new T.Group(), wing=new T.Group()
aircraft.add(quad,wing)
function part(parent,geometry,color,x,y,z,opacity=1){
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.5,transparent:opacity<1,opacity}))
  mesh.position.set(x,y,z);parent.add(mesh);return mesh
}
const white=0xf4f7ff,black=0x1b2533
function oval(parent,c,x,y,z,a,b,d,opacity){
  const mesh=part(parent,new T.SphereGeometry(1,24,16),c,x,y,z,opacity)
  mesh.scale.set(a,b,d);return mesh
}
oval(quad,black,0,0,0,5.3,2.7,8.7)
oval(quad,white,0,1.35,0,5.4,2.3,8.8)
oval(quad,0x263444,0,3.35,0,2.6,.38,4.6)
part(quad,new T.BoxGeometry(5,3,4),black,0,-2.2,-6)
part(quad,new T.CylinderGeometry(1.2,1.2,1.3),0x365576,0,-2,-8).rotation.x=PI/2
for(const a of [-1,1]){
  part(quad,new T.BoxGeometry(.75,.75,12),black,a*5,-5.5,0)
  for(const b of [-1,1]){
    part(quad,new T.BoxGeometry(.65,5,.65),black,a*4.4,-3,b*3.7).rotation.z=a*.24
    const x=a*13,z=b*11
    for(const [c,y] of [[black,-.65],[white,.22]]){
      part(quad,new T.BoxGeometry(2.2,1.15,16.8),c,x/2,y,z/2).rotation.y=Math.atan2(x,z)
    }
    part(quad,new T.CylinderGeometry(1.85,1.6,3.4,16),black,x,.65,z)
    part(quad,new T.CylinderGeometry(1.91,1.91,.8,16),b>0?0x00eeaa:0xff3933,x,.35,z)
    oval(quad,black,x,3.1,z,1,1,1)
    oval(quad,0xd1e4ec,x,3,z,10,.13,10,.24)
    rotors.push(oval(quad,black,x,3,z,10,.2,.94,.72))
  }
}
oval(wing,white,0,0,0,2.5,2.6,16)
oval(wing,white,0,0,-2,24,.9,4.2)
oval(wing,white,0,0,12,9,.6,2.6)
oval(wing,0x245ec8,0,2,13,.6,5,3)
oval(wing,black,0,2,-6,1.9,1.4,5)

let demoScene=false, topView=false, distance=178, bearing=0, tilt=.39, following=true
let center=new T.Vector3(), drag, path=[], marker=null
const track=new T.Group()
scene.add(track)
const trailMat=new T.MeshBasicMaterial({color:0x30ffda,side:T.DoubleSide})
const curtainMat=new T.MeshBasicMaterial({color:0x00e7ce,transparent:true,opacity:.16,side:T.DoubleSide,depthWrite:false})
function setScene(demo){
  geography.reset()
  demoScene=demo
  if(demo && renderer && !terrain.children.length)landscape()
  terrain.visible=demo;grid.visible=!demo
  scene.background=new T.Color(demo?0xc6e5f6:0x132131)
  scene.fog=new T.FogExp2(scene.background,demo?.00133:.00032)
  center.set(0,0,0);setGround(0)
  following=true; $('follow').classList.add('active')
  view(!renderer)
}
const mainVisual={aircraft,rotors,track,trailMat,curtainMat}
function createVisual(color){
 const model=aircraft.clone(),line=trailMat.clone(),curtain=curtainMat.clone()
 line.color.set(color);curtain.color.set(color)
 const group=new T.Group()
 scene.add(model,group)
 return {aircraft:model,rotors:rotors.map(r=>model.children[0].children[quad.children.indexOf(r)]),
  track:group,trailMat:line,curtainMat:curtain}
}
function disposeVisual(visual){
 scene.remove(visual.aircraft,visual.track)
 for(const mesh of visual.track.children)mesh.geometry.dispose()
 visual.trailMat.dispose();visual.curtainMat.dispose()
}
// Reuse the two GPU buffers as the recent window moves. While looking
// at the map only mark the curtain dirty, then rebuild once on return.
function rebuild(points,visual=mainVisual){
 const {track,trailMat,curtainMat}=visual
 if(visual===mainVisual)path=points
 visual.dirty=topView
 if(!renderer||points.length<2){
  for(const child of [...track.children]){track.remove(child);child.geometry.dispose()}
  return
 }
 if(topView)return
 if(!track.children.length){
  for(const [vertices,material] of [[12,trailMat],[6,curtainMat]]){
   const geometry=new T.BufferGeometry()
   const attr=new T.BufferAttribute(new Float32Array(recentLimit*vertices*3),3)
   geometry.setAttribute('position',attr.setUsage(T.DynamicDrawUsage))
   const mesh=new T.Mesh(geometry,material)
   mesh.frustumCulled=false
   track.add(mesh)
  }
 }
 const [line,curtain]=track.children.map(mesh=>mesh.geometry.attributes.position)
 let count=0
 const base=p=>demoScene&&$('layer').value==='offline'?Math.max(0,height(p.x,p.z)):groundY
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i]
  if(b.gap)continue
  const dx=b.x-a.x,dz=b.z-a.z,k=.78/(Math.hypot(dx,dz)||1)
  const x=dz*k,z=-dx*k
  let j=count*6
  curtain.setXYZ(j++,a.x,a.y,a.z)
  curtain.setXYZ(j++,a.x,base(a),a.z)
  curtain.setXYZ(j++,b.x,base(b),b.z)
  curtain.setXYZ(j++,b.x,base(b),b.z)
  curtain.setXYZ(j++,b.x,b.y,b.z)
  curtain.setXYZ(j,a.x,a.y,a.z)
  j=count*12
  for(let axis=0;axis<2;axis++){
   const u=axis?0:x,v=axis?.7:0,w=axis?0:z
   line.setXYZ(j++,a.x+u,a.y+v,a.z+w)
   line.setXYZ(j++,a.x-u,a.y-v,a.z-w)
   line.setXYZ(j++,b.x-u,b.y-v,b.z-w)
   line.setXYZ(j++,b.x-u,b.y-v,b.z-w)
   line.setXYZ(j++,b.x+u,b.y+v,b.z+w)
   line.setXYZ(j++,a.x+u,a.y+v,a.z+w)
  }
  count++
 }
 track.children[0].geometry.setDrawRange(0,count*12)
 track.children[1].geometry.setDrawRange(0,count*6)
 line.needsUpdate=curtain.needsUpdate=true
}
function view(isMap){
  if(!isMap&&(overview||distance>sceneLimit)){
   distance=overview?detailDistance:178
   followAircraft(true)
  }
  topView=isMap
  if(!isMap){
   if(mainVisual.dirty)rebuild(path)
   for(const v of fleet.values())if(v.visual.dirty)rebuild(v.points,v.visual)
  }
  if(!isMap && $('layer').value==='street')$('layer').value='satellite'
  map.style.display=isMap?'block':'none'
  stage.style.display=isMap?'none':'block'
  $('three').classList.toggle('active',!isMap);$('two').classList.toggle('active',isMap&&!overview)
  $('caption').textContent=isMap?'Local map · North up':demoScene?'Simulated terrain':'Relative altitude · 20 m grid'
}
$('three').onclick=()=>view(false);$('two').onclick=()=>{if(overview)followAircraft(true);view(true)}
function zoom(k){
 setOverview(false)
 setFitting(false)
 distance=Math.max(35,Math.min(topView?mapLimit:sceneLimit,distance*k))
}
$('plus').onclick=()=>zoom(.75); $('minus').onclick=()=>zoom(1/.75)
$('north').onclick=()=>{bearing=0;tilt=.39}
$('follow').onclick=()=>followAircraft(!following)
$('full').onclick=()=>{
 const doc=$('view').ownerDocument
 return doc.fullscreenElement?doc.exitFullscreen():$('view').requestFullscreen()
}
for(const el of [map,stage]){
  el.onwheel=e=>{e.preventDefault();zoom(Math.exp(e.deltaY*.001))}
  el.onpointerdown=e=>{drag=[e.clientX,e.clientY];el.setPointerCapture(e.pointerId)}
  el.onpointermove=e=>{
    if(!drag)return
    const dx=e.clientX-drag[0],dy=e.clientY-drag[1]
    drag=[e.clientX,e.clientY]
    if(topView||e.shiftKey||e.buttons===2){
      setOverview(false)
      followAircraft(false)
      const a=topView?0:bearing, k=distance/el.clientHeight*(topView?3:1)
      center.x-=k*(dx*cos(a)+dy*sin(a));center.z-=k*(dy*cos(a)-dx*sin(a))
    }else{
      bearing-=dx*.007;tilt=Math.max(.08,Math.min(1.55,tilt+dy*.006))
    }
  }
  el.onlostpointercapture=()=>drag=null
  el.oncontextmenu=e=>e.preventDefault()
}
function canvasContext(el){
  const w=el.clientWidth,h=el.clientHeight,r=Math.min(2,devicePixelRatio)
  if(el.width!==Math.round(w*r)||el.height!==Math.round(h*r)){
    el.width=Math.round(w*r);el.height=Math.round(h*r)
  }
  const c=el.getContext('2d')
  c.setTransform(r,0,0,r,0,0);c.clearRect(0,0,w,h)
  return [c,w,h]
}
function drawMap(d){
  const [c,w,h]=canvasContext(map),k=h/(distance*3)
  const X=x=>w/2+(x-center.x)*k,Y=z=>h/2+(z-center.z)*k
  c.shadowBlur=0
  c.fillStyle='#132432';c.fillRect(0,0,w,h)
  const tiled=geography.flat(c,w,h,k,X,Y)
  const step=10**Math.floor(Math.log10(150/k))*(150/k/10**Math.floor(Math.log10(150/k))>4?5:1)
  c.strokeStyle=tiled?'transparent':'#28404e';c.beginPath()
  for(let x=(X(0)%(k*step));x<w;x+=k*step){c.moveTo(x,0);c.lineTo(x,h)}
  for(let y=(Y(0)%(k*step));y<h;y+=k*step){c.moveTo(0,y);c.lineTo(w,y)}
  c.stroke()
  c.fillStyle='white';c.font='12px monospace';c.shadowColor='#000';c.shadowBlur=4
  c.fillRect(20,h-74,k*step,2);c.fillText(step>=1000?step/1000+' km':step+' m',20,h-81)
  c.fillText('Origin',X(0)+5,Y(0)-8)
  c.fillRect(X(0)-2,Y(0)-2,5,5)
  function drawTrack(trail,color){
   c.strokeStyle=color;c.lineWidth=3;c.beginPath()
   let first=true
   eachTrackPoint(trail,p=>{
    if(first||p.gap)c.moveTo(X(p.x),Y(p.z))
    else c.lineTo(X(p.x),Y(p.z))
    first=false
   })
   c.stroke()
  }
  for(const v of fleet.values())drawTrack(v.points,v.color)
  if(fleet.size)return
  if(reviewing)drawTrack(review.all,'#6484ab')
  drawTrack(path,'#48fadc')
  if(marker&&markerType==='model'){
    c.save();c.translate(X(marker.x),Y(marker.z));c.scale(markerScale,markerScale)
    c.rotate((d.heading??d.yaw??0)*rad)
    c.beginPath()
    if(d.heading==null&&d.yaw==null)c.arc(0,0,7,0,PI*2)
    else {c.moveTo(0,-17);c.lineTo(11,13);c.lineTo(0,8);c.lineTo(-11,13);c.closePath()}
    c.fillStyle='#10aa97';c.fill();c.strokeStyle='white';c.stroke();c.restore()
  }
}
function modelScale(){
 return markerScale*(fleet.size>1?.62:1)
}
function placeAircraft(visual,d,p,range){
  const {aircraft,rotors,track}=visual
  const [quad,wing]=aircraft.children
  if(track.children[1])track.children[1].visible=$('layer').value==='offline'
  aircraft.visible=markerType==='model' && !!p && d.roll!=null && d.pitch!=null && (d.heading??d.yaw)!=null
  if(p){
    const lift=geography.surface.visible?Math.max(0,1-Math.abs(p.y-groundY)/3)*range*.032*modelScale():0
    aircraft.position.set(p.x,p.y+lift,p.z)
    aircraft.rotation.set((d.pitch||0)*rad,-(d.heading??d.yaw??0)*rad,-(d.roll||0)*rad,'YXZ')
    wing.visible=d.vehicle===1 || (d.vehicle>=19&&d.vehicle<=25);quad.visible=!wing.visible
    aircraft.scale.setScalar(range/178*modelScale())
    if(d.armed)rotors.forEach((r,i)=>r.rotation.y=performance.now()*.02*(i%2?1:-1))
  }
}
function renderScene(d,p){
  if(fitting)fitAircraft()
  marker=p
  if(p&&following)center.set(p.x,p.y,p.z)
  $('north').firstElementChild.style.transform='rotate('+(topView?0:bearing)+'rad)'
  if(topView)return drawMap(d)
  const w=stage.clientWidth,h=stage.clientHeight
  if(!w||!h)return
  if(renderer.domElement.clientWidth!==w || renderer.domElement.clientHeight!==h || camera.aspect!==w/h || renderer.domElement.width!==Math.floor(w*renderer.getPixelRatio())){
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()
  }
  const range=distance*(demoScene?1:Math.max(1,Math.abs(center.y)/95))
  if(!demoScene) {
    for(const layer of grid.children){
      const step=layer.userData.step
      layer.position.x=Math.round(center.x/step)*step
      layer.position.z=Math.round(center.z/step)*step
    }
  }
  camera.position.set(sin(bearing)*cos(tilt),sin(tilt),cos(bearing)*cos(tilt)).multiplyScalar(range).add(center)
  camera.lookAt(center)
  scene.fog.density=(demoScene?.00133:.00032)*Math.min(1,300/range)
  geography.relief(range)
  if(!fogOn)scene.fog.density=0
  placeAircraft(mainVisual,d,fleet.size?null:p,range)
  for(const v of fleet.values())placeAircraft(v.visual,v.data,v.position,range)
  renderer.render(scene,camera)
}
