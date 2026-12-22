// Read-only MAVLink 1/2 subset. No device writes or stream-rate requests.
class MavlinkReceiver {
 constructor(source,filter=null){
  this.source=source
  this.pending=new Uint8Array()
  this.filter=filter
  this.systems=new Map()
 }
 feed(chunk,now=performance.now()){
  const bytes=new Uint8Array(this.pending.length+chunk.length)
  bytes.set(this.pending);bytes.set(chunk,this.pending.length)
  let i=0,partial=null
  while(i+2<=bytes.length){
   const v2=bytes[i]===0xfd,header=v2?10:6
   if(!v2&&bytes[i]!==0xfe){i++;continue}
   if(i+header>bytes.length){partial??=i;i++;continue}
   const size=bytes[i+1],flags=v2?bytes[i+2]:0
   if(flags&~1){i++;continue}
   const crcAt=i+header+size,end=crcAt+2+(flags&1?13:0)
   const id=v2?bytes[i+7]+256*bytes[i+8]+65536*bytes[i+9]:bytes[i+5]
   const extra=MavlinkReceiver.crcExtra[id]
   // A stream can start mid-frame. Trust a length only after verifying the CRC.
   if(extra==null){i++;continue}
   if(end>bytes.length){partial??=i;i++;continue}
   let crc=65535
   for(let j=i+1;j<=crcAt;j++){
    let t=(crc^(j===crcAt?extra:bytes[j]))&255
    t^=(t<<4)&255
    crc=(crc>>8)^(t<<8)^(t<<3)^(t>>4)
   }
   if(crc!==bytes[crcAt]+256*bytes[crcAt+1]){i++;continue}
   partial=null
   const sys=bytes[i+(v2?5:3)],component=bytes[i+(v2?6:4)]
   if(sys&&component===1&&(!this.filter||this.filter===sys)&&(id===0||this.systems.has(sys))){
    // MAVLink 2 omits trailing zero bytes, including parts of numeric fields.
    const payload=new Uint8Array(Math.max(54,size))
    payload.set(bytes.subarray(i+header,crcAt))
    const p=new DataView(payload.buffer)
    if(id===0){
     if(p.getUint8(5)===8||p.getUint8(4)===6||p.getUint8(8)!==3){i=end;continue}
     if(!this.systems.has(sys))this.systems.set(sys,new MavlinkSystem())
    }
    this.systems.get(sys).consume(id,p,now)
   }
   i=end
  }
  this.pending=bytes.slice(partial??i)
 }
 static crcExtra={0:50,1:124,24:24,30:39,33:104,62:183,74:20,147:154,241:90,245:130,253:83}
 static copter=['STABILIZE','ACRO','ALT_HOLD','AUTO','GUIDED','LOITER','RTL','CIRCLE','POSITION','LAND',
  'OF_LOITER','DRIFT',,'SPORT','FLIP','AUTOTUNE','POSHOLD','BRAKE','THROW','AVOID_ADSB','GUIDED_NOGPS',
  'SMART_RTL','FLOWHOLD','FOLLOW','ZIGZAG','SYSTEMID','AUTOROTATE','AUTO_RTL']
 static plane=['MANUAL','CIRCLE','STABILIZE','TRAINING','ACRO','FBWA','FBWB','CRUISE','AUTOTUNE',,
  'AUTO','RTL','LOITER','TAKEOFF','AVOID_ADSB','GUIDED','INITIALISING','QSTABILIZE','QHOVER','QLOITER',
  'QLAND','QRTL','QAUTOTUNE','QACRO','THERMAL','LOITERALTQLAND','AUTOLAND']
}

// Each autopilot on this byte stream owns its own heartbeat and field lifetimes.
class MavlinkSystem {
 constructor(){
  this.data={}
  this.expires={}
  this.events=[]
  this.positionId=0
 }
 consume(id,p,now){
  const byte=i=>p.getUint8(i),u16=i=>p.getUint16(i,true),i16=i=>p.getInt16(i,true)
  const i32=i=>p.getInt32(i,true),float=i=>p.getFloat32(i,true)
  const update=(values,ttl=3000)=>{
   for(const [key,value] of Object.entries(values)){
    this.data[key]=value
    this.expires[key]=now+ttl
   }
  }
  if(id===0){
   const vehicle=byte(4),autopilot=byte(5),mode=p.getUint32(0,true)
   const modes=[1,19,20,21,22,23,24,25].includes(vehicle)?MavlinkReceiver.plane:
    [2,3,4,13,14,15,29,35].includes(vehicle)?MavlinkReceiver.copter:[]
   const name=autopilot===3&&(byte(6)&1)?modes[mode]:null
   update({vehicle,armed:!!(byte(6)&128),mode:name||'Mode '+mode})
   return
  }
  if(!(this.expires.armed>now))return
  switch(id){
   case 33: // GLOBAL_POSITION_INT
    if(i32(4)||i32(8))update({lat:i32(4)/1e7,lon:i32(8)/1e7,msl:i32(12)/1000,alt:i32(16)/1000,
     positionId:++this.positionId,speed:Math.hypot(i16(20),i16(22))/100,climb:-i16(24)/100,
     heading:u16(26)===65535?null:u16(26)/100})
    break
   case 30: // ATTITUDE
    update({roll:float(4)*180/Math.PI,pitch:float(8)*180/Math.PI,yaw:(float(12)*180/Math.PI+360)%360,
     rollRate:float(16)*180/Math.PI,pitchRate:float(20)*180/Math.PI,yawRate:float(24)*180/Math.PI})
    break
   case 62: // NAV_CONTROLLER_OUTPUT
    update({navRoll:float(0),navPitch:float(4),navAlt:float(8),navXte:float(16),wpDist:u16(24)})
    break
   case 241: // VIBRATION
    update({vibeX:float(8),vibeY:float(12),vibeZ:float(16),
     clip0:p.getUint32(20,true),clip1:p.getUint32(24,true),clip2:p.getUint32(28,true)})
    break
   case 24: // GPS_RAW_INT
    update({fix:byte(28),hdop:u16(20)===65535?null:u16(20)/100,sats:byte(29)===255?null:byte(29)},5000)
    break
   case 74: // VFR_HUD
    update({air:float(0),throttle:u16(18)})
    break
   case 1: // SYS_STATUS
   case 147: { // BATTERY_STATUS
    if(id===147&&byte(32)!==0)break
    let mv=0
    if(id===1)mv=u16(14)
    else for(let i=10;i<30;i+=2)if(u16(i)!==65535)mv+=u16(i)
    const amps=i16(id===1?16:30),battery=p.getInt8(id===1?30:35)
    if(mv>0&&mv!==65535)update({volts:mv/1000},5000)
    if(amps!==-1)update({amps:amps/100},5000)
    if(battery>=0)update({battery},5000)
    break
   }
   case 245: // EXTENDED_SYS_STATE
    update({landedState:byte(1)})
    break
   case 253: { // STATUSTEXT
    const message=new TextDecoder().decode(new Uint8Array(p.buffer,1,50)).split('\0')[0]
    this.events.push([Math.max(Date.now(),(this.events.at(-1)?.[0]||0)+.01),byte(0),message])
    if(this.events.length>60)this.events.shift()
    break
   }
  }
 }
 snapshot(now=performance.now()){
  const data={}
  if(this.expires.armed>now){
   for(const [key,value] of Object.entries(this.data)){
    if(this.expires[key]>now&&(typeof value!=='number'||Number.isFinite(value)))data[key]=value
   }
  }
  return data
 }
}

// Count observed flight time in this tab, independently of plot pause and focus.
class FlightTimer {
 elapsed=0
 estimated=false
 airborne=false
 last=null
 update(d,now=performance.now()){
  const reported=d.landedState>=1&&d.landedState<=4
  if(d.armed==null||(d.armed&&!reported&&d.alt==null)){
   this.last=null
   return null
  }
  // MAV_LANDED_STATE 1 is on ground. Include takeoff, flight and landing.
  // With only relative altitude, separate the start and stop thresholds.
  const flying=d.armed&&(reported?d.landedState!==1:
   this.airborne?d.alt>1||d.speed>2||Math.abs(d.climb)>.5:d.alt>=2)
  const gap=this.last==null||now-this.last>=3000
  if(flying&&!this.airborne){
   this.elapsed=0
   this.estimated=gap||!reported
  }else if(this.airborne){
   if(!gap)this.elapsed+=now-this.last
   if(gap||d.armed&&!reported)this.estimated=true
  }
  this.last=now
  this.airborne=flying
  return this.elapsed
 }
}
