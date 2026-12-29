const test=require('node:test');const assert=require('node:assert/strict');const {createDeviceState}=require('../src/device-state');
const sample=(seq=1,uptimeMs=1000)=>({schemaVersion:1,source:'WOKWI_ESP32',deviceId:'uav-01',seq,uptimeMs,batterySimPct:78,imu:{ax:0,ay:0,az:9.81},motorPwm:[0,0,0,0],cargoLock:'LOCKED'});
const ack=(commandId='cmd1',status='ACK',cargoLock='LOCKED')=>({schemaVersion:1,deviceId:'uav-01',commandId,status,cargoLock,reason:status==='ACK'?'LOCKED':'NOT_AT_DELIVERY_POINT',deviceMode:'IDLE'});
function setup(){let time=10000;const sent=[];const state=createDeviceState({now:()=>time,publish:(c,cb)=>{sent.push(c);cb();}});state.setReady(true);state.acceptTelemetry(sample());return {state,sent,advance:n=>{time+=n;state.tick();}};}
const lock={commandId:'cmd1',value:'LOCK'};
test('valid telemetry and online',()=>{const {state}=setup();assert.equal(state.snapshot().status,'ONLINE');assert.equal(state.snapshot().telemetry.seq,1);});
test('invalid shape / wrong device / retained',()=>{const {state}=setup();assert.equal(state.acceptTelemetry({...sample(2),batterySimPct:101}),false);assert.equal(state.acceptTelemetry({...sample(2),deviceId:'uav-02'}),false);assert.equal(state.acceptTelemetry(sample(2),true),false);});
test('duplicate and out-of-order',()=>{const {state}=setup();assert.equal(state.acceptTelemetry(sample(2,2000)),true);assert.equal(state.acceptTelemetry(sample()),false);assert.equal(state.acceptTelemetry(sample(2,2000)),false);});
test('rejected telemetry records a reason without advancing the freshness clock',()=>{
 const {state,advance}=setup();
 advance(4000);
 assert.equal(state.acceptTelemetry(sample()),false);
 assert.deepEqual(state.snapshot().lastTelemetryRejection,{reason:'NON_MONOTONIC',at:14000});
 assert.equal(state.snapshot().receivedAt,10000);
 advance(4001);
 assert.equal(state.snapshot().status,'STALE');
});
test('stale and reboot recovery',()=>{const {state,advance}=setup();state.acceptTelemetry(sample(50,50000));advance(8001);assert.equal(state.snapshot().status,'STALE');assert.equal(state.acceptTelemetry(sample()),true);assert.equal(state.snapshot().status,'ONLINE');});
test('allowlist and one pending',()=>{const {state}=setup();assert.equal(state.submit({commandId:'x',value:'START'}).http,400);assert.equal(state.submit(lock).http,202);assert.equal(state.submit({commandId:'y',value:'LOCK'}).http,409);});
test('ACK correlation and expected lock',()=>{const {state}=setup();state.submit(lock);assert.equal(state.acceptAck(ack('wrong')),false);assert.equal(state.acceptAck(ack('cmd1','ACK','UNLOCKED')),false);assert.equal(state.acceptAck(ack()),true);assert.equal(state.snapshot().lastCommand.status,'ACK');});
test('NACK result',()=>{const {state}=setup();state.submit({...lock,value:'UNLOCK'});assert.equal(state.acceptAck(ack('cmd1','NACK')),true);assert.equal(state.snapshot().lastCommand.status,'NACK');});
test('duplicate command ID is not republished',()=>{const {state,sent}=setup();state.submit(lock);state.submit(lock);state.acceptAck(ack());assert.equal(state.submit(lock).duplicate,true);assert.equal(state.submit({...lock,value:'UNLOCK'}).http,409);assert.equal(sent.length,1);});
test('timeout and late ACK ignored',()=>{const {state,advance}=setup();state.submit(lock);advance(15001);assert.equal(state.snapshot().lastCommand.status,'TIMEOUT');assert.equal(state.acceptAck(ack()),false);});
test('offline rejects new command and pending becomes unknown',()=>{const {state}=setup();state.submit(lock);state.setReady(false);assert.equal(state.snapshot().lastCommand.status,'UNKNOWN');assert.equal(state.submit({commandId:'next',value:'LOCK'}).http,503);state.setReady(true);assert.notEqual(state.snapshot().status,'ONLINE');state.acceptTelemetry(sample(2,2000));assert.equal(state.snapshot().status,'ONLINE');});
