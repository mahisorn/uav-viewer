// Index packet offsets once. All fields on a message share that index, so
// selecting another channel never duplicates a high-rate stream in memory.
async function readDataFlash(buffer,progress=()=>{}){
 const view=new DataView(buffer),bytes=new Uint8Array(buffer),decoder=new TextDecoder()
 const string=(p,size)=>decoder.decode(bytes.subarray(p,p+size)).split('\0')[0].trim()
 const types={
  b:[1,'Int8'],B:[1,'Uint8'],M:[1,'Uint8'],h:[2,'Int16'],H:[2,'Uint16'],
  i:[4,'Int32'],I:[4,'Uint32'],f:[4,'Float32'],d:[8,'Float64'],
  q:[8,'BigInt64'],Q:[8,'BigUint64'],c:[2,'Int16',.01],C:[2,'Uint16',.01],
  e:[4,'Int32',.01],E:[4,'Uint32',.01],L:[4,'Int32',1e-7],n:[4],N:[16],Z:[64],a:[64]
 }
 const formats=new Map(),metadata=new Map(),units=new Map(),multipliers=new Map()
 const groups=new Map(),events=[],parameters=new Map()
 let first=Infinity,last=-Infinity,skipped=0,checkpoint=0
 function define(p){
  const id=bytes[p+3],size=bytes[p+4],name=string(p+5,4)
  const codes=string(p+9,16),labels=string(p+25,64).split(',')
  if(!/^[A-Za-z0-9_]+$/.test(name)||size<4||id===128)return
  const columns=new Map()
  let offset=3
  for(let i=0;i<codes.length;i++){
   const code=codes[i],label=labels[i]?.trim()
   if(!types[code])break
   const [length,kind,scale]=types[code],start=offset
   offset+=length
   if(offset>size||!label||code==='a')continue
   const read=kind?pos=>Number(view['get'+kind](pos+start,true)):pos=>string(pos+start,length)
   columns.set(label,{read,scale,code,index:i,numeric:!!kind})
  }
  const clock=columns.get('TimeUS')||columns.get('TimeMS')
  const stamp=clock?.numeric?clock.read:null
  formats.set(id,{name,size,columns,stamp,divisor:columns.has('TimeUS')?1000:1})
 }
 for(let p=0;p<bytes.length;){
  if(p-checkpoint>2**21){
   checkpoint=p
   progress(p/bytes.length)
   await new Promise(resolve=>setTimeout(resolve,0))
  }
  if(bytes[p]!==163||bytes[p+1]!==149){skipped++;p++;continue}
  const id=bytes[p+2]
  if(id===128&&p+89<=bytes.length){define(p);p+=89;continue}
  const fmt=formats.get(id)
  if(!fmt||p+fmt.size>bytes.length){skipped++;p++;continue}
  const pos=p
  p+=fmt.size
  const {name,columns,stamp,divisor}=fmt
  const get=label=>columns.get(label)?.read(pos)
  if(name==='FMTU'){
   const info={unit:get('UnitIds'),mult:get('MultIds')}
   metadata.set(get('FmtType'),info)
   continue
  }
  if(name==='UNIT'){units.set(String.fromCharCode(get('Id')),get('Label'));continue}
  if(name==='MULT'){multipliers.set(String.fromCharCode(get('Id')),get('Mult'));continue}
  if(name==='PARM'){parameters.set(get('Name'),get('Value'));continue}
  if(!stamp)continue
  const t=stamp(pos)/divisor
  if(!Number.isFinite(t)||t<0||t>Number.MAX_SAFE_INTEGER/1000)continue
  if(!fmt.instance){
   const idx=metadata.get(id)?.unit?.indexOf?.('#')
   const fallback=columns.get('I')||columns.get('Inst')
   fmt.instance=[...columns.values()].find(c=>c.index===idx)||
    (idx==null&&fallback?.code==='B'?fallback:{})
  }
  const instance=fmt.instance.numeric?fmt.instance.read(pos):null
  const key=instance==null?name:name+'['+instance+']'
  let group=groups.get(key)
  if(!group){
   if(groups.size>=4096)throw Error('Too many sensor instances in DataFlash log.')
   group={fmt,id,offsets:[],last:-Infinity}
   groups.set(key,group)
  }
  if(group.fmt!==fmt&&group.fmt.size!==fmt.size)throw Error('Log format changed mid-flight. Open one flight at a time.')
  if(t<group.last)group.unsorted=true
  group.last=t;group.offsets.push(pos)
  first=Math.min(first,t);last=Math.max(last,t)
  if(events.length<20000){
   let message
   if(name==='MSG')message=get('Message')
   if(name==='MODE')message='Mode '+(get('ModeNum')??get('Mode'))
   if(name==='ARM')message=get('ArmState')?'Armed':'Disarmed'
   if(name==='EV')message='Event '+get('Id')
   if(name==='ERR')message='Subsystem '+get('Subsys')+' · Error '+get('ECode')
   if(message)events.push({t,message:String(message),error:name==='ERR'})
  }
 }
 const fields=new Map()
 for(const [key,group] of groups){
  const {fmt,id}=group,{columns,stamp,divisor}=fmt
  const offsets=Uint32Array.from(group.offsets)
  group.offsets=null
  if(group.unsorted)offsets.sort((a,b)=>stamp(a)-stamp(b))
  const time=i=>stamp(offsets[i])/divisor-first
  const info=metadata.get(id)
  for(const [label,col] of columns){
   if(!col.numeric||col.read===stamp||col===fmt.instance||!/^[a-z0-9_]+$/i.test(label))continue
   const unit=units.get(info?.unit?.[col.index])||''
   const factor=col.scale||multipliers.get(info?.mult?.[col.index])||1
   const value=i=>col.read(offsets[i])*factor
   fields.set(key+'.'+label,{length:offsets.length,time,value,unit})
  }
 }
 if(!fields.size)throw Error('No timestamped numeric fields. Choose an ArduPilot DataFlash .BIN file.')
 for(const event of events)event.t-=first
 events.sort((a,b)=>a.t-b.t)
 return {fields,duration:last-first,events,parameters,skipped}
}
