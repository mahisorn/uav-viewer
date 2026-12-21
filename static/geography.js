// The track and route use the same local frame as projection(). Transform XYZ tile
// corners into that frame, rather than introducing a second camera for the map.
const geography=(()=>{
 const layer=$('layer'), surface=new T.Group(), cache=new Map()
 scene.add(surface)
 const wrap=(x,n)=>((x%n)+n)%n
 const tileX=(lon,n)=>(lon+180)*n/360
 const tileY=(lat,n)=>(1-Math.asinh(Math.tan(lat*rad))/PI)*n/2
 const latitude=(y,n)=>Math.atan(Math.sinh(PI*(1-2*y/n)))/rad
 const demZ=13,minSatelliteFallback=13
 let datum=null,stamp=0,pending=false,failed=false,missing=false
 const active=new Set()
 let ready=0,slowUntil=0,lowDetail=false,builds=0
 let localFiles=new Map(),localDem=false
 const fromDisk=()=>layer.value==='local'
 $('localTools').hidden=!('webkitdirectory' in $('tileFiles'))
 $('openTiles').onclick=()=>$('tileFiles').click()
 $('tileFiles').onchange=()=>{
  const files=new Map()
  let images=0
  for(const file of $('tileFiles').files){
   const name=file.webkitRelativePath.split('/').slice(1).join('/')
   const match=/^(?:(terrarium|imagery)\/)?(\d{1,2})\/(\d+)\/(\d+)\.(?:png|jpe?g|webp)$/i.exec(name)
   if(!match)continue
   const [,folder,z,x,y]=match,dem=folder?.toLowerCase()==='terrarium'
   if(+z>19||+x>=2**z||+y>=2**z)continue
   const key=[dem?'dem':'local',+z,+x,+y].join('/')
   if(files.has(key))continue
   files.set(key,file)
   if(!dem)images++
  }
  $('tileFiles').value=''
  if(!images){
   $('tileInfo').textContent='No XYZ images found. Choose a folder containing z/x/y.png or z/x/y.jpg.'
   return
  }
  localFiles=files
  localDem=files.size>images
  $('tileInfo').textContent=images+' local images · '+(localDem?'Terrarium elevation':'Flat ground')
  $('localLayer').hidden=false
  layer.value='local'
  reset()
  layer.onchange()
 }
 function limit(){return Number($('tileLimit').value)||128}
 for(const id of ['mapDetail','tileLimit']){
  const input=$(id)
  try{
   const saved=localStorage.getItem('vector.'+id)
   if(saved&&[...input.options].some(o=>o.value===saved))input.value=saved
  }catch{}
  input.onchange=()=>{
   try{localStorage.setItem('vector.'+id,input.value)}catch{}
   trim()
  }
 }
 function stats(){
  const detail=lowDetail?'Data saver':'Full detail'
  const status=layer.value==='offline'?'Offline':(fromDisk()?'Local':detail)+' · '+active.size+' loading'
  const label=status+' · '+ready+' cached'
  if($('tileStats').textContent!==label)$('tileStats').textContent=label
 }
 const urls={
  // Ask for a missing tile error instead of Esri's grey placeholder JPEG.
  satellite:(z,x,y)=>'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/'+z+'/'+y+'/'+x+'?blankTile=false',
  street:(z,x,y)=>'https://tile.openstreetmap.org/'+z+'/'+x+'/'+y+'.png',
  dem:(z,x,y)=>'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/'+z+'/'+x+'/'+y+'.png'
 }
 function removeMesh(tile){
  if(tile.mesh){
   surface.remove(tile.mesh)
   tile.mesh.geometry.dispose()
   tile.mesh.material.map.dispose()
   tile.mesh.material.dispose()
   tile.mesh=null
  }
 }
 function discard(tile){
  removeMesh(tile)
  if(tile.ready)ready--
  if(tile.blob){URL.revokeObjectURL(tile.blob);tile.blob=null}
  if(tile.image){
   tile.image.onload=tile.image.onerror=null
   if(active.delete(tile)){
    tile.image.removeAttribute?.('src')
   }
  }
 }
 function reset(){
  cache.forEach(discard);cache.clear();datum=null;stats()
  $('credits').hidden=true
 }
 let wasLocal=false
 layer.onchange=()=>{
  if(wasLocal!==fromDisk())reset()
  wasLocal=fromDisk()
  // Reuse completed images across layer changes in the same world frame.
  for(const [key,item] of cache){
   if(!item.ready){discard(item);cache.delete(key)}
   else if(layer.value!=='satellite')removeMesh(item)
  }
  $('credits').hidden=true
  stats()
  if(layer.value==='street')view(true)
  else view(topView)
  if(!topView&&layer.value==='satellite')tilt=.61
 }
 function requestTile(type,z,x,y,cachedOnly=false){
  const n=2**z
  if(y<0||y>=n)return null
  const key=[type,z,x,y].join('/')
  let item=cache.get(key)
  if(cachedOnly)return item
  if(item?.retry && Date.now()>=item.retry){
   discard(item);cache.delete(key);item=null
  }
  if(!item){
   item={ready:false}
   cache.set(key,item)
  }
  // Deferred entries are reconsidered only while still in view. This keeps
  // a rapid pan from queuing hundreds of obsolete requests.
  if(!item.image&&!item.retry&&active.size<(lowDetail?4:8)){
   const file=fromDisk()?localFiles.get([type,z,wrap(x,n),y].join('/')):null
   if(fromDisk()&&!file){
    item.retry=Infinity;item.stamp=stamp
    return item
   }
   const image=item.image=new Image(),started=performance.now()
   item.started=started
   active.add(item)
   function complete(){
    if(item.blob){URL.revokeObjectURL(item.blob);item.blob=null}
    image.onload=image.onerror=null
    active.delete(item)
    if(performance.now()-started>1500)slowUntil=performance.now()+30000
   }
   if(!file)image.crossOrigin='anonymous'
   image.onerror=()=>{complete();item.retry=Date.now()+30000}
   image.onload=()=>{
    complete()
    if(type==='dem'){
     const canvas=document.createElement('canvas')
     canvas.width=canvas.height=256
     const c=canvas.getContext('2d')
     c.drawImage(image,0,0,256,256)
     const raw=c.getImageData(0,0,256,256).data
     const heights=new Float32Array(65536)
     for(let i=0;i<heights.length;i++)
      heights[i]=raw[4*i]*256+raw[4*i+1]+raw[4*i+2]/256-32768
     item.heights=heights
    }
    item.ready=true;ready++
   }
   if(file)item.blob=URL.createObjectURL(file)
   image.src=item.blob||urls[type](z,wrap(x,n),y)
  }
  item.stamp=stamp
  return item
 }
 function useImage(tile,image,factor){
  if(tile.source!==image){
   removeMesh(tile)
   tile.source=image
   tile.factor=factor
  }
  return tile
 }
 function fetchTile(type,z,x,y,refinement=false){
  const item=requestTile(type,z,x,y)
  if(!item)return null
  if(item.ready)return useImage(item,item.image,1)
  // Optional 3D detail already has a base mesh underneath it.
  if(refinement)return null
  let loading=!item.retry
  if(type==='satellite'||type==='local'){
   // Keep cached imagery while zooming. Only request coarser levels after
   // a miss, stopping at the regional overview to bound retries on outages.
   const floor=type==='local'?0:z>=minSatelliteFallback?minSatelliteFallback:Math.max(1,z-2)
   for(let level=z-1;level>=floor;level--){
    const factor=2**(z-level)
    const parent=requestTile(type,level,Math.floor(x/factor),Math.floor(y/factor),loading)
    if(!parent)continue
    if(parent.ready){
     parent.stamp=stamp
     return useImage(item,parent.image,factor)
    }
    if(!parent.retry)loading=true
   }
  }
  if(loading)pending=true
  else failed=true
  return null
 }
 function begin(){
  stamp++;pending=failed=missing=false
  const online=layer.value==='satellite'||layer.value==='street'
  $('credits').hidden=!online
  if(!online&&!fromDisk())return null
  const detail=$('mapDetail').value
  lowDetail=!fromDisk()&&(detail==='low'||(detail!=='high'&&(navigator.connection?.saveData||performance.now()<slowUntil)))
  builds=0
  $('imagery').hidden=layer.value==='street'
  $('streets').hidden=layer.value!=='street'
  $('elevation').hidden=topView
  const proj=projection()
  if(!proj){
   $('caption').textContent='Waiting for position'
   return null
  }
  const {ref,scale}=proj
  const lat=proj.latitude(center.z),lon=ref.lon+center.x/scale
  if(Math.abs(lat)>85 || Math.abs(ref.lat)>85){
   $('caption').textContent='Outside map coverage'
   return null
  }
  const X=(x,n)=>(x*360/n-180-ref.lon)*scale
  const Z=(y,n)=>proj.south(latitude(y,n))
  return {ref,lat,lon,scale,X,Z,latitude:proj.latitude}
 }
 function end(label){
  const state=failed?'Tiles unavailable':pending?'Loading tiles…':missing?'Elevation unavailable':label
  if($('caption').textContent!==state)$('caption').textContent=state
  trim()
 }
 function trim(){
  // Do not let a stalled server monopolize all request slots.
  const now=performance.now()
  for(const tile of active){
   const elapsed=now-tile.started
   if(elapsed>1500)slowUntil=now+30000
   if(elapsed>15000||tile.stamp<stamp-2){
    discard(tile)
    tile.image=null
    if(elapsed>15000)tile.retry=Date.now()+30000
   }
  }
  const budget=limit()
  if(cache.size>budget){
   const old=[...cache.entries()].filter(([,tile])=>tile.stamp<stamp).sort((a,b)=>a[1].stamp-b[1].stamp)
   for(const [key,tile] of old){
    if(cache.size<=Math.floor(budget*.8))break
    discard(tile);cache.delete(key)
   }
  }
  stats()
 }
 function flat(c,w,h,k,X,Y){
  const geo=begin()
  if(!geo)return false
  const native=Math.round(Math.log2(geo.scale*360*k/256))
  const z=Math.max(1,Math.min(19,native)-(lowDetail?1:0))
  const n=2**z
  const xmin=Math.floor(tileX(geo.lon-w/(2*k*geo.scale),n))
  const xmax=Math.floor(tileX(geo.lon+w/(2*k*geo.scale),n))
  const ymin=Math.floor(tileY(Math.min(85.05112878,geo.latitude(center.z-h/(2*k))),n))
  const ymax=Math.floor(tileY(Math.max(-85.05112878,geo.latitude(center.z+h/(2*k))),n))
  const cx=(xmin+xmax)/2,cy=(ymin+ymax)/2,tiles=[]
  for(let x=xmin;x<=xmax;x++)for(let y=ymin;y<=ymax;y++)tiles.push({x,y,r:(x-cx)**2+(y-cy)**2})
  tiles.sort((a,b)=>a.r-b.r)
  let drawn=false
  for(const {x,y} of tiles){
   const tile=fetchTile(layer.value,z,x,y)
   if(!tile)continue
   const left=X(geo.X(x,n)),top=Y(geo.Z(y,n))
   const {source,factor}=tile,size=256/factor
   c.drawImage(source,wrap(x,factor)*size,wrap(y,factor)*size,size,size,
    left,top,X(geo.X(x+1,n))-left+.6,Y(geo.Z(y+1,n))-top+.6)
   drawn=true
  }
  end('North up · '+(fromDisk()?'Local tiles':layer.value==='street'?'Streets':'Satellite'))
  return drawn
 }
 // Interpolate at pixel centres in a continuous DEM across tile boundaries.
 function sampler(z){
  const local=new Map()
  function pixel(i,j){
   const tx=Math.floor(i/256),ty=Math.floor(j/256),key=ty*65536+tx
   if(!local.has(key))local.set(key,fetchTile('dem',z,tx,ty)?.heights)
   return local.get(key)?.[(j&255)*256+(i&255)]
  }
  return (x,y)=>{
   const u=x*256-.5,v=y*256-.5,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j
   return (pixel(i,j)*(1-a)+pixel(i+1,j)*a)*(1-b)+(pixel(i,j+1)*(1-a)+pixel(i+1,j+1)*a)*b
  }
 }
 function build(tile,geo,x,y,z,demLevel,sampleHeight){
  if(builds>=(lowDetail?2:6)){pending=true;return}
  const n=2**z,ratio=2**(demLevel-z),steps=Math.min(lowDetail?24:64,Math.max(8,Math.round(256*ratio)))
  const elevations=[]
  for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++){
   const value=sampleHeight((x+i/steps)*ratio,(y+j/steps)*ratio)
   if(!Number.isFinite(value)){missing=true;return}
   elevations.push(value-datum)
  }
  builds++
  const geometry=new T.PlaneGeometry(1,1,steps,steps)
  const pos=geometry.attributes.position
  for(let i=0;i<pos.count;i++){
   pos.setXYZ(i,geo.X(x+i%(steps+1)/steps,n),elevations[i],geo.Z(y+Math.floor(i/(steps+1))/steps,n))
  }
  geometry.computeVertexNormals()
  const texture=new T.Texture(tile.source)
  if(tile.factor>1){
   // XYZ rows start at the north edge. Texture V starts at the south edge.
   const f=tile.factor
   texture.repeat.set(1/f,1/f)
   texture.offset.set(wrap(x,f)/f,1-(wrap(y,f)+1)/f)
  }
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4;texture.needsUpdate=true
  tile.mesh=new T.Mesh(geometry,contoured(new T.MeshBasicMaterial({map:texture,side:T.DoubleSide})))
  surface.add(tile.mesh)
 }
 function relief(range){
  const geo=begin()
  surface.visible=false
  if(geo){
   for(const mesh of surface.children)mesh.visible=false
   const z=Math.max(3,Math.min(18,Math.floor(Math.log2(geo.scale*360/(range*1.25))))-(lowDetail?1:0))
   const n=2**z, cx=tileX(geo.lon,n),cy=tileY(geo.lat,n)
   const flatGround=fromDisk()&&!localDem
   const imagery=fromDisk()?'local':'satellite'
   const demLevel=Math.min(z,demZ),sampleHeight=flatGround?()=>0:sampler(demLevel)
   // For a ground start, anchor the DEM surface to zero at the initial fix.
   // For a mid-air connection use MAVLink's inferred home MSL altitude.
   if(flatGround)datum=0
   if(datum==null){
    if(!demoScene && Math.abs(geo.ref.alt)>3 && Number.isFinite(geo.ref.msl)){
     datum=geo.ref.msl-geo.ref.alt
    }else{
     const base=sampler(demZ)(tileX(geo.ref.lon,2**demZ),tileY(geo.ref.lat,2**demZ))
     if(Number.isFinite(base))datum=base
    }
   }
   const tiles=[]
   for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){
    const x=Math.floor(cx)+i,y=Math.floor(cy)+j
    const dx=geo.X(x+.5,n)-center.x,dz=geo.Z(y+.5,n)-center.z
    const radius=Math.hypot(dx,dz),span=geo.scale*360/n
    const behind=dx*sin(bearing)+dz*cos(bearing)
    if(radius>range*4.8+span*.75 || behind>range+span)continue
    tiles.push({x,y,radius})
   }
   tiles.sort((a,b)=>a.radius-b.radius)
   for(const {x,y,radius} of tiles){
    // Refine the ground near the aircraft. Keep the parent mesh visible until
    // all four child textures and elevations are ready.
    if(!lowDetail && z<19 && radius<geo.scale*360/n*1.25){
     const children=[]
     for(let j=0;j<2;j++)for(let i=0;i<2;i++){
      const child=fetchTile(imagery,z+1,x*2+i,y*2+j,true)
      if(!child||datum==null)continue
      if(!child.mesh)build(child,geo,x*2+i,y*2+j,z+1,demLevel,sampleHeight)
      if(child.mesh)children.push(child.mesh)
     }
     if(children.length===4){
      for(const child of children)child.visible=true
      surface.visible=true
      continue
     }
    }
    const tile=fetchTile(imagery,z,x,y)
    if(!tile||datum==null)continue
    if(!tile.mesh)build(tile,geo,x,y,z,demLevel,sampleHeight)
    if(tile.mesh){tile.mesh.visible=true;surface.visible=true}
   }
   end(fromDisk()?'Local tiles · '+(flatGround?'Flat ground':'3D terrain'):'3D terrain · '+(demoScene?'Demo':'Relative altitude'))
  }
  grid.visible=!demoScene&&!surface.visible
  terrain.visible=demoScene&&!surface.visible&&!geo
  if(demoScene&&geo&&!surface.visible)grid.visible=true
  scene.background.set(surface.visible?0xc4def2:terrain.visible?0xc6e5f6:0x132131)
  scene.fog.color.copy(scene.background)
  if(surface.visible){
   scene.fog.density=.39/range
  }
 }
 return {reset,flat,relief,surface,get cached(){return cache.size},get loading(){return active.size}}
})()
