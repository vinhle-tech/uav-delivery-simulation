'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createHardwareDevice}=require('../src/simulation/hardware-device');
const {createDeviceState}=require('../src/device-state');
function fixture(timeoutMs=800){let time=1000,seq=0,boot='boot1',battery=95,imu=true,mode='IDLE',lock='LOCKED',pending=null,beats=0,behavior='ACK',published=[];
 const state=createDeviceState({now:()=>time,publish:(c,done)=>{published.push(c);pending=c;done();}});state.setReady(true);
 function telemetry(){state.acceptTelemetry({schemaVersion:2,source:'WOKWI_ESP32',deviceId:'uav-01',seq:++seq,uptimeMs:time,batterySimPct:battery,imu:{ax:0,ay:0,az:1},motorPwm:Array(4).fill(['IDLE','WAITING_FOR_HANDOVER','SAFE_STOP'].includes(mode)?0:145),cargoLock:lock,bootId:boot,deviceMode:mode,imuReady:imu});}
 telemetry();
 const hw=createHardwareDevice({
  state,heartbeat:()=>beats++,now:()=>time,timeoutMs,
  sleep:async()=>{
   time+=100;
   let newAck=false;
   if(pending&&behavior!=='DROP'){
    const p=pending;
    pending=null;
    newAck=true;
    if(behavior!=='NACK'){
     if(p.type==='SET_FLIGHT_MODE'){mode=p.value;if(mode==='IDLE')lock='LOCKED';}
     else lock=p.value==='LOCK'?'LOCKED':'UNLOCKED';
    }
    if(behavior==='TELEMETRY_BEFORE_ACK')telemetry();
    state.acceptAck({schemaVersion:2,deviceId:'uav-01',bootId:boot,
     commandId:p.commandId,status:behavior==='NACK'?'NACK':'ACK',reason:'test',cargoLock:lock,deviceMode:mode});
   }
   if(!['NO_TELEMETRY','TELEMETRY_BEFORE_ACK'].includes(behavior)&&(behavior!=='ACK_ONCE'||newAck))telemetry();
  },
 });
 return {hw,state,published,beats:()=>beats,setBattery:n=>{battery=n;telemetry();},setMode:m=>{mode=m;telemetry();},setBehavior:b=>behavior=b,reboot:()=>{boot='boot2';telemetry();},advance:n=>time+=n};}
const snapshot=flightState=>({flightState});
test('preflight caps ADC and refuses offline or low battery',()=>{const f=fixture();assert.equal(f.hw.prepare('m',{batteryPct:100}).batteryPct,95);f.setBattery(20);assert.equal(f.hw.prepare('m',{batteryPct:100}),null);f.state.setReady(false);assert.equal(f.hw.prepare('m',{batteryPct:100}),null);});
test('mode waits for ACK and later telemetry; pause resume return idle',async()=>{const f=fixture();await f.hw.sync('m',snapshot('PRE_FLIGHT_CHECK'),true);await f.hw.sync('m',snapshot('PAUSED'));await f.hw.sync('m',snapshot('EN_ROUTE'));await f.hw.sync('m',snapshot('RETURNING'));await f.hw.sync('m',snapshot('COMPLETED'));f.hw.finish('m');assert.deepEqual(f.published.map(c=>c.value),['EN_ROUTE','PAUSED','EN_ROUTE','RETURNING','IDLE']);assert.equal(f.hw.status().missionId,null);});
test('handover requires confirmed unlock and relock; holds simulation clock',async()=>{const f=fixture();await f.hw.sync('m',snapshot('TAKEOFF'),true);await f.hw.sync('m',snapshot('WAITING_FOR_HANDOVER'));assert.equal(f.hw.hold('m'),true);assert.equal(f.hw.handoverAllowed('m',true),false);await f.hw.cargo('m','UNLOCK');assert.equal(f.hw.handoverAllowed('m',true),false);await f.hw.cargo('m','LOCK');assert.equal(f.hw.handoverAllowed('m',true),true);});
test('NACK does not confirm mode',async()=>{const f=fixture();f.setBehavior('NACK');await assert.rejects(f.hw.sync('m',snapshot('TAKEOFF'),true),e=>e.code==='DEVICE_NACK');});
test('ACK without fresh telemetry is insufficient',async()=>{const f=fixture();f.setBehavior('NO_TELEMETRY');await assert.rejects(f.hw.sync('m',snapshot('TAKEOFF'),true),e=>e.code==='DEVICE_CONFIRM_TIMEOUT');});
test('uses post-ACK telemetry already received before the next confirm poll',async()=>{
 const f=fixture();
 f.setBehavior('ACK_ONCE');
 await f.hw.sync('m',snapshot('TAKEOFF'),true);
 assert.equal(f.hw.status().confirmedMode,'EN_ROUTE');
 assert.equal(f.hw.status().telemetry.seq,2);
});
test('a matching mode received before ACK is insufficient on its own',async()=>{
 const f=fixture();
 f.setBehavior('TELEMETRY_BEFORE_ACK');
 await assert.rejects(f.hw.sync('m',snapshot('TAKEOFF'),true),e=>e.code==='DEVICE_CONFIRM_TIMEOUT');
 assert.equal(f.hw.status().lastCommand.ackTelemetrySeq,2);
});
test('ACK followed by stale telemetry retains a specific fault detail and disables the lease',async()=>{
 const f=fixture(9000);
 f.setBehavior('NO_TELEMETRY');
 await assert.rejects(f.hw.sync('m',snapshot('TAKEOFF'),true),error=>{
  assert.equal(error.code,'DEVICE_OFFLINE_REBOOT_OR_LOW_BATTERY');
  assert.equal(error.detail,'TELEMETRY_STALE');
  f.hw.stop(error.code,error.detail);
  return true;
 });
 assert.equal(f.hw.status().lastCommand.status,'ACK');
 assert.equal(f.hw.status().hardwareFaultDetail,'TELEMETRY_STALE');
 f.hw.pump();
 assert.equal(f.beats(),0);
});
test('no ACK times out',async()=>{const f=fixture();f.setBehavior('DROP');await assert.rejects(f.hw.sync('m',snapshot('TAKEOFF'),true),e=>e.code==='DEVICE_CONFIRM_TIMEOUT');});
test('low battery removes lease and requests SAFE_STOP',async()=>{const f=fixture();await f.hw.sync('m',snapshot('TAKEOFF'),true);f.hw.pump();const n=f.beats();f.setBattery(20);f.hw.pump();assert.equal(f.beats(),n);assert.equal(f.published.at(-1).value,'SAFE_STOP');assert.throws(()=>f.hw.guard('m'));});
test('a SAFE_STOP ACK suppresses retries until newer telemetry shows continued motion',async()=>{
 const f=fixture();
 await f.hw.sync('m',snapshot('TAKEOFF'),true);
 f.hw.stop('TEST_FAULT');
 const stop=f.published.at(-1);
 assert.equal(stop.value,'SAFE_STOP');
 assert.equal(f.state.acceptAck({schemaVersion:2,deviceId:'uav-01',commandId:stop.commandId,
  bootId:'boot1',status:'ACK',reason:'MODE_SET',cargoLock:'LOCKED',deviceMode:'SAFE_STOP'}),true);
 f.hw.pump();
 f.hw.pump();
 assert.equal(f.published.filter(command=>command.value==='SAFE_STOP').length,1);
 f.setMode('EN_ROUTE');
 f.hw.pump();
 assert.equal(f.published.filter(command=>command.value==='SAFE_STOP').length,2);
 assert.equal(f.beats(),0);
});
test('reboot and untracked motion latch fault; never auto restart',async()=>{const f=fixture();await f.hw.sync('m',snapshot('TAKEOFF'),true);f.reboot();f.hw.pump();assert.throws(()=>f.hw.guard('m'));const g=fixture();g.setMode('EN_ROUTE');g.hw.pump();assert.equal(g.hw.status().hardwareFault,'UNTRACKED_DEVICE');assert.equal(g.hw.prepare('x',{batteryPct:90}),null);});
