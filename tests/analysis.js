const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const run=vm.createContext({TextDecoder,DataView,Uint8Array,Uint32Array,Float64Array,ArrayBuffer,console,setTimeout})
const load=name=>vm.runInContext(fs.readFileSync('static/'+name+'.js','utf8'),run)
function fmt(id,name,types,labels,size){
 const row=Buffer.alloc(89)
 row.set([163,149,128,id,size, ...Buffer.from(name)])
 row.write(types,9);row.write('TimeUS,'+labels,25)
 return row
}
function sample(id,t,size){
 const row=Buffer.alloc(size)
 row.set([163,149,id]);row.writeBigUInt64LE(BigInt(t),3)
 return row
}
function attitude(t,roll,sensor=0){
 const row=sample(10,t,16)
 row.writeUInt8(sensor,11);row.writeInt16LE(roll,12);row.writeUInt16LE(35950,14)
 return row
}
async function test(){
 load('dataflash')
 const parse=vm.runInContext('readDataFlash',run)
 const input=Buffer.concat([fmt(10,'ATT','QBcC','I,Roll,Yaw',16),
  attitude(5000000,-200),attitude(5000100,400,1),attitude(5000500,550),
  attitude(5000250,420),attitude(5000900,100).subarray(0,12)])
 const log=await parse(Uint8Array.from(input).buffer)
 const field=log.fields.get('ATT[0].Roll')
 assert.equal(field.length,3)
 assert.equal(field.time(1),.25)
 assert.equal(field.value(0),-2)
 assert.equal(field.value(2),5.5)
 assert.equal(log.fields.get('ATT[1].Yaw').value(0),359.5)
 assert.equal(log.duration,.5)
 assert(log.skipped>0)
 await assert.rejects(parse(new ArrayBuffer(90)),/DataFlash/)
 console.log('PASS DataFlash timestamps, sensor separation, scaling, partial and invalid logs')
 const format=sample(11,10,44),unit=sample(12,10,76),mult=sample(13,10,20)
 format.writeUInt8(14,11);format.write('s#-m',12);format.write('F--B',28)
 unit.writeUInt8(109,11);unit.write('m',12)
 mult.writeUInt8(66,11);mult.writeDoubleLE(.01,12)
 const pos=sample(14,1000,15)
 pos.set([1,3],11);pos.writeInt16LE(525,13)
 const msg=sample(15,2000,75),param=sample(16,1000,31)
 msg.write('Throttle armed',11);param.write('PITCH_P',11);param.writeFloatLE(1.25,27)
 const annotated=await parse(Uint8Array.from(Buffer.concat([
  fmt(11,'FMTU','QBNN','FmtType,UnitIds,MultIds',44),format,
  fmt(14,'XYZ','QBBh','Sensor,I,Height',15),pos,
  fmt(12,'UNIT','QBZ','Id,Label',76),unit,fmt(13,'MULT','QBd','Id,Mult',20),mult,
  fmt(15,'MSG','QZ','Message',75),msg,fmt(16,'PARM','QNf','Name,Value',31),param
 ])).buffer)
 assert.equal(annotated.fields.get('XYZ[1].Height').value(0),5.25)
 assert.equal(annotated.fields.get('XYZ[1].I').value(0),3)
 assert.equal(annotated.fields.get('XYZ[1].Height').unit,'m')
 assert.equal(annotated.events[0].t,1)
 assert.equal(annotated.parameters.get('PITCH_P'),1.25)
 console.log('PASS FMTU, units, multipliers, events and parameters')
 load('analysis')
 const scan=vm.runInContext('scanField',run)
 const result=scan(field,0,.25,1)
 assert.equal(result.count,2)
 assert.equal(result.mean,1.1)
 assert.equal(result.max,4.2)
 assert.equal(result.min,-2)
 assert(Math.abs(result.rms-Math.sqrt(10.82))<1e-8)
 const spikes=scan({length:5000,time:i=>i,value:i=>i===501?99:i===502?-5:1},0,5000,10)
 assert(spikes.line.length<50&&spikes.line.includes(501)&&spikes.line.includes(502))
 console.log('PASS interval statistics and spike-preserving plot reduction')
 load('replay')
 const replay=vm.runInContext('flightReplay',run)(log)
 assert.equal(replay.at(.3).roll,4.2)
 assert.equal(replay.at(.1).roll,-2)
 assert.equal(replay.at(4000).roll,undefined)
 assert.equal(replay.at(.2).lat,undefined)
 const armed=vm.runInContext('flightReplay',run)(annotated)
 assert.equal(armed.at(.5).armed,undefined)
 assert.equal(armed.at(1).armed,true)
 console.log('PASS replay seeks without future, stale or fabricated position data')
}
module.exports={fmt,sample,attitude}
if(require.main===module)test().catch(error=>{console.error(error);process.exitCode=1})
