// Run with Node.js on the viewer computer. Never write to the MAVLink source.
const http=require('node:http'),net=require('node:net'),dgram=require('node:dgram')
const {positionals,values}=require('node:util').parseArgs({
 allowPositionals:true,options:{port:{type:'string',default:'8765'}}
})
const [source='udp:127.0.0.1:14551',origin='https://mahisorn.github.io']=positionals
const listenPort=Number(values.port),address='127.0.0.1:'+listenPort
const match=/^(udp|tcp):([^:\s]+):(\d{1,5})$/.exec(source)
if(positionals.length>2||!/^\d{1,5}$/.test(values.port)||listenPort<1||listenPort>65535||
   !match||+match[3]<1||+match[3]>65535||!/^https?:\/\//.test(origin)||new URL(origin).origin!==origin){
 console.error('Usage: node bridge.js [udp:127.0.0.1:14551|tcp:127.0.0.1:5762] [viewer-origin] [--port 8765]')
 process.exit(1)
}
const [,protocol,host,port]=match
const clients=new Set()
function forward(bytes){
 // Drop slow readers instead of accumulating stale flight data.
 for(const res of clients)if(!res.write(bytes))res.destroy()
}
const server=http.createServer((req,res)=>{
 if(req.headers.host!==address||req.headers.origin!==origin||req.url!=='/mavlink'){
  res.writeHead(403).end()
  return
 }
 res.setHeader('Access-Control-Allow-Origin',origin)
 if(req.method==='OPTIONS'){
  res.setHeader('Access-Control-Allow-Methods','GET')
  res.setHeader('Access-Control-Allow-Private-Network','true')
  res.writeHead(204).end()
  return
 }
 if(req.method!=='GET'){res.writeHead(405).end();return}
 res.writeHead(200,{
  'Content-Type':'application/octet-stream','Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff','Access-Control-Expose-Headers':'X-MAVLink-Source',
  'X-MAVLink-Source':source
 })
 res.flushHeaders()
 clients.add(res)
 res.on('close',()=>clients.delete(res))
})
function ready(){
 server.listen(listenPort,'127.0.0.1',()=>console.log('Reading '+source+' for '+origin+' on http://'+address))
}
if(protocol==='udp'){
 const socket=dgram.createSocket('udp4')
 let sender
 socket.on('message',(bytes,peer)=>{
  // Keep datagrams from different senders out of the same byte stream.
  const key=peer.address+':'+peer.port
  sender??=key
  if(sender===key)forward(bytes)
 })
 socket.bind(Number(port),host,ready)
}else{
 const socket=net.connect(Number(port),host,ready)
 socket.on('data',forward)
 socket.on('close',()=>{
  console.error('TCP source closed. Restart the bridge to reconnect.')
  process.exit(1)
 })
}
