// Exercise the dashboard and Three.js scene in Node without a GPU or browser.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const ctx=new Proxy({}, {get:(o,k)=>o[k] || (()=>ctx)})
function element(){
 return {
  addEventListener(){},close(){},style:{setProperty(){}},classList:{add(){},toggle(){}},append(){},prepend(){},replaceChildren(){},
  clientHeight:510,clientWidth:900,firstElementChild:{style:{}},getContext:()=>ctx,
  click(){this.onclick()}
 }
}
function dashboard(server){
 const ids={}
 for(const [,id] of fs.readFileSync('static/index.html','utf8').matchAll(/id="(.*?)"/g))ids[id]=element()
 for(const k of ['roll','pitch','heading','alt','speed','air','climb'])ids[k]=element()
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
 load('scene');load('accuracy');load('geography');load('mission');load('mavlink');load('app')
 return {page,run,ids}
}
const {page,run,ids}=dashboard(true)
const send=data=>page.events.onmessage({data:JSON.stringify(data)})
send({data:{},events:[],session:1})
run('frame(100)')
assert.equal(ids.status.textContent,'Demo flight')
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
 for(const image of requests.filter(i=>i.level>17&&i.onerror))image.onerror()
 run('geography.relief(90)')
 delete ctx.getImageData
 const textures=run('geography.surface.children.filter(m=>m.visible).map(m=>m.material.map)')
 assert(textures.length>0)
 assert(textures.every(t=>t.image.level===17&&t.repeat.x===.5&&t.repeat.y===.5))
 // The first four meshes surround (0,0), ordered north to south, west to east.
 assert.deepEqual(Array.from(textures.slice(0,4),t=>[t.offset.x,t.offset.y]),[[.5,0],[0,0],[.5,.5],[0,.5]])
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

// Frames packed with pymavlink, including truncated MAVLink 2 payloads.
const frames={
 heartbeat:'fd090000000c0100000003000000020381040317a3',
 v1:'fe09000c01000300000002038104031d6f',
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
assert.equal(rx.system,null)
rx.feed([0xfe,255,0,12,1,255,0xfe,255,0,12,1,0],0)
for(const b of bytes('v1'))rx.feed([b],0)
assert.equal(rx.system,12)
assert.equal(rx.snapshot(0).data.lat,undefined)
rx.feed(bytes('other','position','gps','attitude','status','power','air'),10)
const snapshot=rx.snapshot(100)
assert.equal(snapshot.system,12)
assert.equal(snapshot.events[0][2],'Test flight')
const d=snapshot.data
assert.deepEqual([d.mode,d.armed,d.lat,d.lon,d.alt,d.msl,d.speed,d.climb,d.heading,d.fix,d.sats,d.air,d.volts,d.amps,d.battery],
 ['AUTO',true,13,99,75,250,5,1,null,3,17,10,15.9,1.1,72])
assert(Math.abs(d.roll-5.73)<.01&&Math.abs(d.yaw-342.81)<.01)
rx.feed(bytes('battery','heartbeat'),2500)
assert.equal(rx.snapshot(3100).data.volts,12.3)
assert.equal(rx.snapshot(3100).data.lat,undefined)
assert.equal(rx.snapshot(3100).data.sats,17)
assert.equal(rx.snapshot(5100).data.sats,undefined)
assert.deepEqual(Object.keys(rx.snapshot(5500).data),[])
console.log('PASS MAVLink framing, CRC, system lock, unit conversion and expiry')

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
  assert(ids.readWP.disabled&&!ids.disconnect.hidden)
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
hosted().catch(err=>{console.error(err);process.exitCode=1})
