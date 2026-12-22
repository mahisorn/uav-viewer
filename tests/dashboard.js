// Exercise the dashboard and Three.js scene in Node without a GPU or browser.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const ctx=new Proxy({}, {get:(o,k)=>o[k] || (()=>ctx)})
function element(){
 return {
  remove(){},setAttribute(){},addEventListener(){},close(){},style:{setProperty(){}},classList:{add(){},remove(){},toggle(){}},append(){},prepend(){},replaceChildren(){},
  clientHeight:510,clientWidth:900,firstElementChild:{style:{}},getContext:()=>ctx,
  click(){this.onclick()}
 }
}
function dashboard(server){
 const ids={}
 for(const [,id] of fs.readFileSync('static/index.html','utf8').matchAll(/id="(.*?)"/g))ids[id]=element()
 for(const k of ['roll','pitch','heading','alt','speed','air','climb'])ids[k]=element()
 ids.systemFilter.value='';ids.systemFilter.validity={};ids.bridgePort.value='8765'
 ids.fields.value='Motion';ids.range.value='60 s';ids.fogOn.checked=true;ids.contours.checked=false
 const page={
  document:{documentElement:{hasAttribute:key=>server&&key==='data-viewer-server'},
   getElementById:id=>ids[id],createElement:element,querySelectorAll:()=>[],createTextNode:x=>x},
  console,performance,devicePixelRatio:1,location:server?{protocol:'http:'}:{protocol:'https:',origin:'https://mahisorn.github.io'},
  navigator:{},TextDecoder,AbortController,setTimeout,clearTimeout,URL,ReadableStream,
  requestAnimationFrame(){},setInterval(){},EventSource:class {constructor(){page.events=this}}
 }
 page.window=page
 const run=s=>vm.runInNewContext(s,page)
 const load=f=>run(fs.readFileSync('static/'+f+'.js','utf8'))
 load('vendor/three')
 page.THREE.WebGLRenderer=class {
  domElement=element()
  setPixelRatio(){}getPixelRatio(){return 1}setSize(){}
  render(scene,camera){
   scene.updateMatrixWorld()
   assert(camera.position.toArray().every(Number.isFinite))
  }
 }
 load('windows');load('scene');load('flightpath');load('accuracy');load('geography');load('mission');load('mavlink');load('fleet')
 load('dataflash');load('analysis');load('replay');load('app')
 return {page,run,ids}
}
const {page,run,ids}=dashboard(true)
const send=data=>page.events.onmessage({data:JSON.stringify(data)})
send({data:{},events:[],session:1})
run('frame(100)')
assert.equal(ids.status.textContent,'Demo flight')
assert.match(ids.airTime.textContent,/^00:01:0[89]$/)
assert(ids.timeEstimate.hidden)
assert(run('terrain.visible && track.children.length===2 && points.length>100'))
const live=process.argv[2]?JSON.parse(fs.readFileSync(process.argv[2])):{data:{armed:true,mode:'AUTO',lat:1,lon:1,alt:430.178,roll:3,pitch:4,heading:90,vehicle:20},system:1,events:[],session:1}
send(live);run('tick();frame(200)')
assert.equal(ids.status.textContent,'Live MAVLink')
assert.equal(ids.mode.textContent,live.data.mode)
assert.equal(ids.alt.textContent,live.data.alt.toFixed(1))
assert(run('!terrain.visible && aircraft.visible && wing.visible && points.length===1'))
ids.two.click();run('frame(300)')
ids.pause.click();assert(run('paused.length>0'))
ids.three.click();page.events.onerror();run('tick();frame(400)')
assert.equal(ids.status.textContent,'Link lost')
assert.equal(ids.airTime.textContent,'—')
assert.equal(ids.alt.textContent,'—')
assert(run('!aircraft.visible'))
console.log('PASS dashboard source switching, scene, instruments, plot hold and link loss')
const check=expr=>assert(run(expr),expr)
check('errors({lat:0,lon:0,alt:10},[{lat:0,lon:-.01,alt:0},{lat:0,lon:.01,alt:40}],1,true).vertical===-10')
check('Math.abs(errors({lat:0,lon:0},[{lat:0,lon:.001},{lat:0,lon:.01}],1,false).xte-111.31949)<.001')
check('Math.abs(errors({lat:.001,lon:0},[{lat:0,lon:-.01},{lat:0,lon:.01}],1,false).xte-110.574)<.001')
check('errors({lat:0,lon:0},[{lat:0,lon:0},{lat:1,lon:1},{lat:1,lon:0}],2,true).xte>100000')
check('errors({lat:0,lon:0},[{lat:0,lon:0},{lat:1,lon:1},{lat:1,lon:0}],2,false).xte===0')
// Fog and contour switches. Fog defaults on; contours default off and are hooked only into terrain.
run('switchSource(true);frame(450)')
check('scene.fog.density>0 && contour.on.value===0')
assert(ids.fogOn.checked===true && ids.contours.checked===false)
ids.fogOn.checked=false;ids.fogOn.onchange();run('frame(490)')
check('scene.fog.density===0')
ids.fogOn.checked=true;ids.fogOn.onchange();run('frame(530)')
check('scene.fog.density>0')
ids.contours.checked=true;ids.contours.onchange()
check('contour.on.value===1 && contour.step.value===20')
check('terrain.children[0].material.customProgramCacheKey()==="contour" && !terrain.children[1].material.onBeforeCompile.length')
ids.contours.checked=false;ids.contours.onchange();check('contour.on.value===0')
console.log('PASS fog and contour switches')
// Clearing the flight path keeps origin, plots and the live position; a pass locks the button.
run('switchSource(true);frame(600)')
check('points.length>100 && track.children.length===2')
const plotted=run('samples.length'),anchor=run('origin')
ids.clearTrack.click()
check('points.length===0 && track.children.length===0 && path.length===0')
assert.equal(run('samples.length'),plotted);assert.equal(run('origin'),anchor)
run('started-=5000;tick()');check('points.length===1')
ids.clearTrack.click();check('points.length===1')
assert(!ids.clearTrack.disabled);run('toggleAccuracy()');ids.record.click()
assert(ids.clearTrack.disabled);ids.record.click();assert(!ids.clearTrack.disabled);run('toggleAccuracy()')
console.log('PASS clear flight path')
check('parseRoute("QGC WPL 110\\n1 0 3 16 0 0 0 0 10 20 80 1")[0].alt===80')
check('parseRoute("lat,lon,alt\\n1,2,3\\n3,4,")[1].alt===null')
assert.throws(()=>run('parseRoute("999,1")'))
run('switchSource(true);toggleAccuracy();fitRoute();frame(500);tick()')
ids.record.click()
run('tick();tick();tick()')
ids.record.click()
check('historyRows.length===1 && historyRows[0].n===3 && Number.isFinite(historyRows[0].rms_m)')
console.log('PASS waypoint distance, endpoint clamping, leg selection, altitude interpolation, parsing and pass history')
check('repeatability([{east_m:3,north_m:4,closest_m:5},{east_m:3,north_m:4,closest_m:5}]).spread===0')
check('repeatability([{east_m:3,north_m:4,closest_m:5},{east_m:-3,north_m:-4,closest_m:5}]).spread===5')
send(live);run('switchSource(false);replaceRoute([{lat:data.lat,lon:data.lon,alt:data.alt}]);tick()')
ids.record.click()
run('tick();tick();tick()')
ids.record.click()
check('historyRows[0].n===1 && historyRows[0].closest_m===0')
console.log('PASS repeated offset vs scattered passes and duplicate position suppression')
// A GPS fix can precede the estimator's first valid global position.
run('switchSource(true)')
const fix={...live, data:{...live.data,fix:6,alt:0,msl:0,lat:.0000569,lon:.000025}}
send(fix)
run('switchSource(false);tick()')
check('origin===null && points.length===0 && position===null')
send({...fix,data:{...fix.data,lat:13.670954,lon:99.732689,alt:77,msl:110}})
run('tick()')
check('origin.lat===13.670954 && position.x===0 && position.z===0 && points.length===1')
// Even a larger startup offset outside the near-zero guard must re-anchor.
send({...fix,data:{...fix.data,lat:0,lon:0.2}})
run('tick()')
check('origin.lat===0 && origin.lon===0.2 && points.length===1 && position.x===0')
console.log('PASS invalid startup position and terrain origin recovery')
// A parked aircraft reporting itself below home gets a warning. "Set ground" moves only the drawn ground.
send({...fix,data:{...fix.data,lat:0,lon:0.2,alt:-12,speed:0}});run('tick()')
assert(!ids.altWarning.hidden);assert.match(ids.altWarning.textContent,/12\.0 m below home/)
assert(!ids.groundTools.hidden && !ids.setGround.disabled && ids.resetGround.disabled)
ids.setGround.click();run('frame(700)')
check('groundY===-12 && grid.position.y===-12 && geography.surface.position.y===-12')
check('data.alt===-12')
assert.match(ids.groundInfo.textContent,/12\.0 m below home/)
assert(!ids.resetGround.disabled)
send({...fix,data:{...fix.data,lat:0,lon:0.2,alt:-12,speed:6}});run('tick()')
assert(ids.altWarning.hidden)
send({...fix,data:{...fix.data,lat:0,lon:0.2,alt:-2,speed:0}});run('tick()')
assert(ids.altWarning.hidden)
ids.resetGround.click();check('groundY===0 && grid.position.y===0')
ids.setGround.click();run('switchSource(true)');check('groundY===0');assert(ids.groundTools.hidden)
run('switchSource(false);tick()')
console.log('PASS below-home warning and display-only ground shift')
const profile={...live,session:'mission-test',data:{...live.data,mission:5},plan:{revision:1,completed:1,success:true,busy:false,version:0,status:'2 waypoints loaded',route:[{seq:2,lat:1,lon:1,alt:10},{seq:5,lat:1.001,lon:1,alt:10}],results:[]}}
send(profile)
run('tick()')
check('showMission && route.length===2 && wpNumber(target)===5')
send({...profile,plan:{revision:1,completed:1,success:true,busy:false,version:1,results:[{time:Date.now(),seq:5,trigger:22,closest:3,updating:false}]}})
run('tick()')
assert.match(ids.lastReach.textContent,/WP 5 reached · Closest 3.00 m/)
assert.match(ids.lastReach.textContent,/At trigger 22.00 m/)
ids.markerType.value='arrow'
ids.markerScale.value='45'
run('appearance();view(false);frame(800)')
check('!aircraft.visible && markerScale===.45')
ids.usePlan.checked=false
ids.usePlan.onchange()
check('!showMission && route.length===0')
console.log('PASS downloaded route, sequence tracking, result and aircraft symbol')

// At the intersection of four tiles, each fallback must use a different corner.
{
 const {page,run,ids}=dashboard(false),draws=[],requests=[]
 page.canvas={drawImage:(...args)=>draws.push(args)}
 page.Image=class {
  set src(url){
   if(url.includes('terrarium'))return this.onload()
   assert(url.endsWith('?blankTile=false'))
   this.level=Number(url.split('/').at(-3))
   requests.push(this)
   if(this.level===17)this.onload()
  }
 }
 ids.layer.value='satellite'
 run('demo=false;origin={lat:0,lon:0,alt:20,msl:20};center.set(0,0,0);view(true)')
 function flat(level){
  draws.length=0
  return run('geography.flat(canvas,2,2,256*2**'+level+'/(111195*360),x=>x,y=>y)')
 }
 assert(flat(17))
 assert(flat(19)) // While 19 loads, reuse cached 17 without requesting 18.
 assert.deepEqual(draws.map(d=>d.slice(1,5)),[[192,192,64,64],[192,0,64,64],[0,192,64,64],[0,0,64,64]])
 assert.equal(requests.length,8)
 requests[4].onload()
 for(const image of requests.slice(5))image.onerror()
 assert(flat(19))
 assert.deepEqual(draws.map(d=>d[0].level),[19,17,17,17])
 for(const image of requests.slice(8))image.onerror()
 assert(flat(19))
 assert.equal(ids.caption.textContent,'North up · Satellite')

 // Start cold in 3D. Simulate missing imagery above 17 and flat elevation.
 ctx.getImageData=()=>({data:new Uint8Array(256*256*4)})
 run('geography.reset();view(false);geography.relief(90)')
 for(let i=0;i<40&&ids.caption.textContent!=='3D terrain · Relative altitude';i++){
  for(const image of requests.filter(i=>i.level>17&&i.onerror))image.onerror()
  run('geography.relief(90)')
 }
 delete ctx.getImageData
 const textures=run('geography.surface.children.filter(m=>m.visible).map(m=>m.material.map)')
 assert(textures.length>0)
 assert(textures.every(t=>t.image.level===17&&t.repeat.x===.5&&t.repeat.y===.5))
 // Requests complete in batches. Check each quadrant by position, independent of load order.
 const corners=run(`geography.surface.children.filter(m=>m.visible).map(m=>{
  const p=m.geometry.attributes.position
  const x=(p.getX(0)+p.getX(p.count-1))/2,z=(p.getZ(0)+p.getZ(p.count-1))/2
  return {x,z,t:m.material.map}
 }).filter(p=>Math.abs(p.x)<100&&Math.abs(p.z)<100)`)
 assert.equal(corners.length,4)
 for(const {x,z,t} of corners){
  assert.equal(t.offset.x,x<0?.5:0)
  assert.equal(t.offset.y,z<0?0:.5)
 }
 assert.match(ids.caption.textContent,/3D terrain/)

 run('geography.reset();view(true)')
 const levels=[]
 page.Image=class {
  set src(url){levels.push(Number(url.split('/').at(-3)));this.onerror()}
 }
 assert(!flat(19))
 assert.equal(Math.min(...levels),13)
 assert.equal(ids.caption.textContent,'Tiles unavailable')
 console.log('PASS cached satellite zoom, mixed coverage and 3D texture fallback')
}

// Simulate 100 km at 20 m/s with a turn across the date line. Retain the
// older leg on the map without expanding the 3D geometry or plot history.
{
 const {run,ids}=dashboard(true)
 run(`
  switchSource(false)
  samples=[];origin={lat:13.7,lon:179.8,msl:100,alt:80}
  const longProj=projection()
  const at=(x,z)=>({lat:longProj.latitude(z),lon:wrapLongitude(origin.lon+x/longProj.scale),alt:80})
  for(let i=0;i<=12500;i++){
   const d=at(Math.min(i*8,40000),Math.max(0,i*8-40000))
   checkPosition(d)
   sample(d,i*400)
  }
  rebuild(points)
 `)
 assert(run('points.length===1500&&samples.length<310&&archives.get(points).length<=4096'))
 assert(run('archives.get(points)[0].x===0&&archives.get(points).some(p=>Math.abs(p.x-40000)<.01&&Math.abs(p.z)<.01)'))
 assert(run('Math.abs(position.x-40000)<.01&&Math.abs(position.z-60000)<.01'))
 assert(run('Math.abs(longProj.south(longProj.latitude(500000))-500000)<.001'))
 assert(run('Math.abs(eastScale(0)-111319.49079)<.001&&Math.abs(northing(1)-110574.389)<.01'))
 const oldBuffer=run('track.children[0].geometry')
 ids.overview.click()
 assert(run('overview&&topView&&!following&&distance>10000&&Math.abs(center.z-30000)<.1'))
 run('frame(100);sample(at(40000,75000),6000000);rebuild(points);fitFlight()')
 assert(run('points.at(-1).gap&&archives.has(points)&&Math.abs(center.z-37500)<.1'))
 ids.three.click()
 assert(run('!overview&&!topView&&following&&distance===178&&track.children[0].geometry.drawRange.count===1498*12'))
 assert.equal(run('track.children[0].geometry'),oldBuffer)
 run('replaceRoute([at(0,0),at(0,500000)]);fitRoute()')
 assert(run('topView&&distance>=250000&&Math.abs(center.z-250000)<.1'))
 ids.clearTrack.click()
 assert(run('!archives.has(points)&&points.length===0'))
 run(`
  const breaks=[]
  for(let i=0;i<12000;i++)recordPoint(breaks,{x:i,z:i%2,t:i*3000})
 `)
 assert(run('archives.get(breaks).length<=4096&&archives.get(breaks).slice(1).every(p=>p.gap)'))
 console.log('PASS 100 km trail, date line, gaps, buffer reuse and 500 km route fit')
}

{
 const {run,ids,page}=dashboard(false),loads=[]
 page.Image=class {
  set src(url){loads.push(this);this.z=Number(url.split('/').at(-3))}
 }
 ids.layer.value='satellite'
 ids.mapDetail.value='high'
 ids.tileLimit.value='96'
 run(`
  switchSource(false);origin={lat:13.7,lon:100,msl:100,alt:80};view(true)
  const flatView=()=>geography.flat(map.getContext('2d'),1200,800,1,x=>x,z=>z)
  flatView()
 `)
 assert.equal(loads.length,8)
 assert.equal(run('geography.loading'),8)
 run('flatView();flatView()')
 assert.equal(loads.length,8)
 const first=loads[0].z
 for(const image of loads)image.onload()
 ids.layer.value='offline';ids.layer.onchange()
 ids.layer.value='satellite';ids.layer.onchange()
 assert(run('flatView()')) // Completed tiles survived the layer change.
 const pending=loads.filter(i=>i.onload)
 run('geography.reset()')
 assert(pending.every(i=>!i.onload))
 ids.mapDetail.value='low'
 run('flatView()')
 assert.equal(run('geography.loading'),4)
 assert.equal(loads.at(-1).z,first-1)
 page.Image=class {set src(url){this.onload()}}
 run('geography.reset();for(let i=0;i<100;i++){center.x=i*1000;flatView()}')
 assert(run('geography.cached<=96&&geography.loading===0'))
 assert.match(ids.tileStats.textContent,/Data saver/)
 let clock=0
 page.performance={now:()=>clock}
 page.Image=class {set src(url){loads.push(this)}}
 ids.mapDetail.value='auto'
 run('geography.reset();flatView()')
 clock=1600
 run('flatView();flatView()')
 assert.match(ids.tileStats.textContent,/Data saver/)
 clock=17000
 run('flatView()')
 assert.equal(run('geography.loading'),0)
 run('geography.reset()')
 console.log('PASS tile load limits, reuse, cancellation, data saver and cache eviction')
}

{
 const {run,ids,page}=dashboard(false)
 const urls=[],revoked=[]
 page.URL={createObjectURL:file=>'blob:'+file.webkitRelativePath,revokeObjectURL:url=>revoked.push(url)}
 page.Image=class {
  set src(url){urls.push(url);this.onload()}
 }
 ids.tileFiles.files=[{webkitRelativePath:'example/notes.txt'}]
 ids.tileFiles.onchange()
 assert.match(ids.tileInfo.textContent,/No XYZ/)
 ids.tileFiles.files=[{webkitRelativePath:'example/imagery/0/0/0.png'}]
 ids.tileFiles.onchange()
 assert.equal(ids.layer.value,'local')
 run('view(true);frame(100);view(false);for(let i=0;i<20;i++)geography.relief(178)')
 assert(run('geography.surface.visible'))
 assert.match(ids.caption.textContent,/Flat ground/)
 assert(urls.length&&urls.every(url=>url==='blob:example/imagery/0/0/0.png'))
 assert.deepEqual(urls,revoked)
 // An incomplete local DEM must not trigger a request to an online service.
 ids.tileFiles.files.push({webkitRelativePath:'example/terrarium/13/0/0.png'})
 ids.tileFiles.onchange()
 run('geography.relief(178)')
 assert(!run('geography.surface.visible'))
 for(const x of [4095,4096])for(const y of [4095,4096]){
  ids.tileFiles.files.push({webkitRelativePath:'example/terrarium/13/'+x+'/'+y+'.png'})
 }
 ctx.getImageData=()=>({data:new Uint8Array(256*256*4)})
 ids.tileFiles.onchange()
 run('demo=false;demoScene=false;origin={lat:0,lon:0,alt:0,msl:0};center.set(0,0,0);for(let i=0;i<20;i++)geography.relief(178)')
 delete ctx.getImageData
 assert(run('geography.surface.visible'))
 assert.match(ids.caption.textContent,/3D terrain/)
 assert(urls.every(url=>url.startsWith('blob:')))
 console.log('PASS local XYZ imagery, missing terrain and no network fallback')
}

// Frames packed with pymavlink, including truncated MAVLink 2 payloads.
const frames={
 vibration:'fd1d0000000c01f1000000000000000000000000803f0000004000004040040000000500000006056b',
 nav:'fd190000000c013e00000000803f000000400000c0400000e0400000004103000400050bb2',
 ground:'fd020000000c01f500000001cb53',
 takeoff:'fd020000000c01f5000000037b60',
 flying:'fd020000000c01f500000002a379',
 landing:'fd020000000c01f500000004732d',
 heartbeat:'fd090000000c0100000003000000020381040317a3',
 v1:'fe09000c01000300000002038104031d6f',
 otherPosition:'fd1c0000000d0121000009000000f0bbbf07c052023b38320400c8af00002c0190019cfffc082574',
 secondPosition:'fd1c0000000c0121000009000000b09cbf074014023b280b0400084c01002c0190019cfffc0854c8',
 other:'fd090000000d010000000300000002038104033deb',
 position:'fd1c0000000c012100000900000080a4bf078033023b90d00300f82401002c0190019cffffff0090',
 gps:'fd1e0000000c01180000160000000000000000000000000000000000000000000000000000000311fa22',
 attitude:'fd100000000c011e000000000000cdcccc3dcdcc4c3e9a9999be9a4f',
 status:'fd0c0000000c01fd0000055465737420666c696768744d4c',
 power:'fd1f0000000c0101000000000000000000000000000000001c3e6e0000000000000000000000000048512e',
 air:'fd130000000c014a000000002041000000000000000000000000000032e5ff',
 battery:'fd240000000c0193000000000000000000000000041004100410ffffffffffffffffffffffffffff780000000058295d'
}
const bytes=(...names)=>Buffer.from(names.map(k=>frames[k]).join(''),'hex')
const rx=run('new MavlinkReceiver()')
rx.feed(bytes('position'),0)
const bad=bytes('heartbeat')
bad[10]^=1
rx.feed(bad,0)
assert.equal(rx.systems.size,0)
rx.feed([0xfe,255,0,12,1,255,0xfe,255,0,12,1,0],0)
for(const b of bytes('v1'))rx.feed([b],0)
const sys=rx.systems.get(12)
assert(sys)
assert.equal(sys.snapshot(0).lat,undefined)
rx.feed(bytes('other','position','gps','attitude','status','power','air','vibration','nav'),10)
assert.equal(rx.systems.size,2)
assert.equal(rx.systems.get(13).snapshot(100).lat,undefined)
assert.equal(sys.events[0][2],'Test flight')
const d=sys.snapshot(100)
assert.deepEqual([d.vibeX,d.vibeY,d.vibeZ,d.clip2,d.navRoll,d.navPitch,d.navXte,d.rollRate,d.hdop],[1,2,3,6,1,2,8,0,0])
assert.deepEqual([d.mode,d.armed,d.lat,d.lon,d.alt,d.msl,d.speed,d.climb,d.heading,d.fix,d.sats,d.air,d.volts,d.amps,d.battery],
 ['AUTO',true,13,99,75,250,5,1,null,3,17,10,15.9,1.1,72])
assert(Math.abs(d.roll-5.73)<.01&&Math.abs(d.yaw-342.81)<.01)
rx.feed(bytes('battery','heartbeat'),2500)
assert.equal(sys.snapshot(3100).volts,12.3)
assert.equal(sys.snapshot(3100).lat,undefined)
assert.equal(sys.snapshot(3100).sats,17)
assert.equal(sys.snapshot(5100).sats,undefined)
assert.deepEqual(Object.keys(sys.snapshot(5500)),[])
console.log('PASS MAVLink framing, CRC, system isolation, unit conversion and expiry')

{
 const timer=run('new FlightTimer()'),stream=run('new MavlinkReceiver()')
 function observe(state,now){
  stream.feed(bytes('heartbeat','position',state),now)
  return timer.update(stream.systems.get(12).snapshot(now),now)
 }
 assert.equal(observe('ground',0),0) // Armed and 75 m relative, but explicitly on ground.
 assert.equal(observe('ground',2000),0)
 assert.equal(observe('takeoff',2500),0)
 assert.equal(observe('flying',4500),2000)
 assert.equal(observe('landing',5000),2500)
 assert.equal(observe('ground',5700),3200)
 assert.equal(observe('ground',7200),3200)
 assert(!timer.estimated)
 assert.equal(observe('takeoff',8000),0)
 assert.equal(observe('flying',9500),1500)
 assert.equal(timer.update({},12500),null)
 assert.equal(observe('flying',14000),1500)
 assert(timer.estimated)
 assert.equal(timer.update({armed:false},15000),2500)
 assert.equal(timer.update({armed:false},16000),2500)
 assert.equal(timer.update({armed:true},17000),null)
 assert.equal(timer.update({armed:true,alt:3},18000),0)
 assert.equal(timer.update({armed:true,alt:1.5},19000),1000)
 assert.equal(timer.update({armed:true,alt:0},20000),2000)
 assert.equal(timer.update({armed:true,alt:0},21000),2000)
 assert(timer.estimated)
 assert.equal(run('durationText(90061000)'),'25:01:01')
 console.log('PASS time in air, landing, restart, missing telemetry and altitude estimate')
}

async function hosted(){
 const {page,run,ids}=dashboard(false)
 assert.equal(page.events,undefined)
 assert.equal(ids.status.textContent,'Demo flight')
 assert(ids.readWP.hidden&&ids.live.hidden)
 ids.inputKind.value='bridge'
 run('details()')
 assert(ids.serialTools.hidden&&!ids.networkTools.hidden)
 let closed=false
 for(const serial of [false,true]){
  ids.inputKind.value=serial?'serial':'bridge'
  ids.inputKind.onchange()
  const stream=new ReadableStream({start(controller){controller.enqueue(bytes('heartbeat','position'))}})
  page.fetch=async url=>{
   assert.equal(url,'http://127.0.0.1:8765/mavlink')
   return new Response(stream)
  }
  page.navigator.serial={requestPort:async()=>({
   open:async opts=>assert.equal(opts.baudRate,57600),readable:stream,close:async()=>{closed=true}
  })}
  ids.baud.value='57600'
  const done=(serial?ids.serialConnect:ids.bridgeConnect).onclick()
  await new Promise(resolve=>setImmediate(resolve))
  run('tick();details()')
  assert.equal(ids.status.textContent,'Live MAVLink')
  assert.equal(ids.alt.textContent,'75.0')
  assert(ids.readWP.disabled&&!ids.addInput.hidden)
  await ids.disconnect.onclick()
  await done
  assert.equal(ids.alt.textContent,'—')
  assert.match(ids.notice.textContent,/Disconnected/)
  ids.demo.click()
 }
 assert(closed)
 console.log('PASS static hosting, bridge and USB streams, disconnect and demo recovery')
 let socket
 page.WebSocket=class {
  constructor(url){this.url=url;socket=this}
  close(){this.closed=true}
 }
 for(const [kind,url] of [['mission','ws://127.0.0.1:56781/websocket/raw'],['sitl','ws://127.0.0.1:8766/'],['custom','wss://example.org/mavlink']]){
  ids.inputKind.value=kind
  ids.inputKind.onchange()
  ids.socketUrl.value=url
  assert(!ids.socketConnect.hidden&&ids.networkTools.hidden)
  const done=ids.socketConnect.onclick()
  assert.equal(socket.url,url)
  assert.equal(socket.binaryType,'arraybuffer')
  socket.onopen()
  socket.onmessage({data:Uint8Array.from(bytes('v1','position')).buffer})
  await new Promise(resolve=>setImmediate(resolve))
  run('tick()')
  assert.equal(ids.status.textContent,'Live MAVLink')
  assert.equal(ids.alt.textContent,'75.0')
  if(kind==='mission')socket.onclose()
  else if(kind==='custom')socket.onmessage({data:'unexpected text'})
  else await ids.disconnect.onclick()
  await done
  assert(socket.closed)
  assert.equal(ids.alt.textContent,'—')
  ids.demo.click()
 }
 assert.match(ids.inputResult.textContent,/binary MAVLink/)
 for(const invalid of ['ws://example.org','https://example.org','wss://user:pw@example.org','bad']){
  socket=null
  ids.socketUrl.value=invalid
  await ids.socketConnect.onclick()
  assert.equal(socket,null)
  assert.equal(ids.status.textContent,'Demo flight')
 }
 console.log('PASS direct binary WebSockets, address validation, text rejection and disconnect')
}
async function multiple(){
 const {page,run,ids}=dashboard(false)
 let clock=0
 page.performance={now:()=>clock}
 const storage=new Map(),requests=[]
 page.localStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)}
 const streams=[]
 page.fetch=async url=>{
  requests.push(url)
  return new Response(new ReadableStream({start(controller){streams.push(controller)}}))
 }
 const settle=async()=>{
  await new Promise(resolve=>setImmediate(resolve))
  run('tick();frame(lastRender+100)')
 }
 ids.inputKind.value='bridge'
 for(const invalid of ['','0','1.2','65536','1e3']){
  ids.bridgePort.value=invalid
  await ids.bridgeConnect.onclick()
  assert.match(ids.inputResult.textContent,/65535/)
 }
 ids.bridgePort.value='8801'
 ids.bridgePort.oninput()
 assert.match(ids.bridgeCommands.textContent,/--port 8801/)
 ids.systemFilter.value='256'
 await ids.bridgeConnect.onclick()
 assert.equal(requests.length,0)
 ids.systemFilter.value=''
 const first=ids.bridgeConnect.onclick()
 await settle()
 streams[0].enqueue(bytes('heartbeat','position','attitude','other','otherPosition'))
 await settle()
 clock=1500
 await settle()
 assert.equal(ids.airTime.textContent,'00:00:01')
 assert(!ids.timeEstimate.hidden)
 assert.equal(run('fleet.size'),2)
 assert(run('!track.children.length&&fitting&&selected.system===12&&!aircraft.visible'))
 assert(!ids.fleet.hidden)
 const [a,b]=run('[...fleet.values()]')
 assert(a.visual.aircraft.visible&&!b.visual.aircraft.visible)
 assert.notEqual(a.color,b.color)
 assert.equal(a.position.y,75)
 assert.equal(b.position.y,100) // MSL 275, shared home 175, relative altitude 45.
 assert(b.position.x>80&&b.position.z< -60)
 run('replaceRoute([{lat:13,lon:99,alt:75}]);tick()')
 ids.record.click()
 run('tick()')
 b.button.click()
 assert.equal(ids.alt.textContent,'45.0')
 assert(run('!fitting&&following&&!run&&!historyRows.length&&!route.length'))
 a.button.click()
 assert(run('historyRows.length===1&&historyRows[0].system===12&&route.length===1'))
 ids.addInput.click()
 assert.equal(ids.bridgePort.value,'8802')
 ids.bridgePort.value='8801'
 await ids.bridgeConnect.onclick()
 assert.match(ids.inputResult.textContent,/already connected/)
 ids.bridgePort.value='8802'
 ids.systemFilter.value='12'
 const second=ids.bridgeConnect.onclick()
 await settle()
 streams[1].enqueue(bytes('other','otherPosition','v1','secondPosition','attitude'))
 await settle()
 assert.deepEqual(requests,['http://127.0.0.1:8801/mavlink','http://127.0.0.1:8802/mavlink'])
 assert.equal(run('fleet.size'),3)
 const c=run('[...fleet.values()][2]')
 assert(c.visual.aircraft.visible)
 assert.match(c.label,/8802/)
 assert.match(a.label,/8801/)
 c.button.click()
 assert.equal(ids.airTime.textContent,'00:00:00')
 clock=2500
 run('tick()')
 assert.equal(ids.airTime.textContent,'00:00:01')
 assert.equal(ids.alt.textContent,'85.0')
 assert(run('!route.length&&!historyRows.length&&samples.every(p=>p.alt===85)'))
 for(const v of [a,b,c])v.points[0].t-=500
 run('tick()')
 ids.clearTrack.click()
 assert(!c.points.length&&b.points.length===2&&a.visual.track.children.length===2)
 ids.two.click();ids.fitAll.click()
 run('tick();frame(lastRender+100)')
 assert(run('topView&&fitting&&Number.isFinite(center.x)'))
 ids.three.click()
 c.rx.expires.armed=0
 run('tick();frame(lastRender+100)')
 assert(!c.position&&!c.visual.aircraft.visible&&a.visual.aircraft.visible)
 assert.match(c.button.textContent,/Lost/)
 assert.equal(ids.alt.textContent,'—')
 streams[1].enqueue(bytes('heartbeat','secondPosition'))
 await settle()
 assert.equal(ids.alt.textContent,'85.0')
 await c.link.stop.onclick()
 await second
 assert.equal(run('fleet.size'),2)
 assert.equal(ids.alt.textContent,'75.0')
 assert.equal(ids.airTime.textContent,'00:00:02')
 assert(!c.visual.track.parent&&!c.visual.aircraft.parent)
 assert(a.visual.track.parent)
 await ids.disconnect.onclick()
 await first
 assert(ids.fleet.hidden)
 assert(run('!inputs.size&&!fleet.size&&!selected&&!origin&&!position&&!fitting'))
 assert.equal(ids.alt.textContent,'—')
 console.log('PASS combined systems, bridge ports, filtering, shared coordinates, selection, loss and disconnect')
}
hosted().then(multiple).catch(err=>{console.error(err);process.exitCode=1})
