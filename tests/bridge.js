// Exercise the downloadable bridge using loopback sockets only.
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const net=require('node:net'),dgram=require('node:dgram')
const host='127.0.0.1',url='http://127.0.0.1:8765/mavlink',origin='https://mahisorn.github.io'
async function check(udp){
 const socket=udp?dgram.createSocket('udp4'):net.createServer()
 if(udp)socket.bind(0,host)
 else socket.listen(0,host)
 await once(socket,'listening')
 const source=(udp?'udp':'tcp')+':'+host+':'+socket.address().port
 const peer=udp?null:once(socket,'connection')
 if(udp){
  socket.close()
  await once(socket,'close')
 }
 const bridge=spawn(process.execPath,['static/bridge.js',source],{stdio:['ignore','pipe','inherit']})
 const sender=udp?dgram.createSocket('udp4'):null
 try{
  await Promise.race([once(bridge.stdout,'data'),once(bridge,'exit').then(()=>{throw Error('Bridge exited')})])
  const denied=await fetch(url,{headers:{origin:'https://example.com'}})
  assert.equal(denied.status,403)
  const response=await fetch(url,{headers:{origin},signal:AbortSignal.timeout(5000)})
  assert.equal(response.headers.get('access-control-allow-origin'),origin)
  assert.equal(response.headers.get('x-mavlink-source'),source)
  const bytes=Buffer.from('fe09000c01000300000002038104031d6f','hex')
  if(udp)sender.send(bytes,Number(source.split(':')[2]),host)
  else (await peer)[0].write(bytes)
  const reader=response.body.getReader()
  let data=Buffer.alloc(0)
  while(data.length<bytes.length)data=Buffer.concat([data,(await reader.read()).value])
  assert.deepEqual(data,bytes)
  await reader.cancel()
  console.log('PASS',source,'forwarding and origin check')
 }finally{
  if(bridge.exitCode===null){
   bridge.kill()
   await once(bridge,'exit')
  }
  if(udp)sender.close()
  else socket.close()
 }
}
check(true).then(()=>check(false)).catch(e=>{console.error(e);process.exitCode=1})
