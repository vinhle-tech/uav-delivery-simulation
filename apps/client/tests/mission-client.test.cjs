const {test}=require('node:test');
const assert=require('node:assert/strict');
const m=require('../src/mission/mission-client.ts');
const {BACKEND_UNAVAILABLE}=require('../src/http.ts');
const ready={drone_id:'uav-02',mission_id:'mis-a',mission_status:'READY',order_status:'ASSIGNED',drone_status:'RESERVED',execution_status:null,revision:0};
const hw={brokerReady:true,status:'ONLINE',hardwareFault:null,missionId:null,openedForHandover:false,telemetry:{schemaVersion:2,imuReady:true,deviceMode:'IDLE',cargoLock:'LOCKED',batterySimPct:100,motorPwm:[0,0,0,0]}};
const executing=(id,state)=>({...ready,drone_id:id,mission_status:'IN_PROGRESS',execution_status:'ACTIVE',revision:3,snapshot:{flightState:state}});
test('active mission chosen ahead of historical mission',()=>{assert.equal(m.chooseMission([{id:'old',drone_id:'uav-02',status:'COMPLETED'},{id:'other',drone_id:'uav-01',status:'READY'},{id:'new',drone_id:'uav-02',status:'INTERRUPTED'}],'uav-02').id,'new');});
test('software start uses Fleet capability for either UAV',()=>{for(const id of ['uav-02','uav-03'])assert.deepEqual(m.commands({...ready,drone_id:id},null,'SOFTWARE'),['START']);assert.deepEqual(m.commands({...ready,drone_id:'uav-03'},null,null),[]);});
test('hardware start requires online idle telemetry and no fault',()=>{const e={...ready,drone_id:'uav-01'};assert.deepEqual(m.commands(e,hw,'HARDWARE'),['START']);assert.deepEqual(m.commands(e,{...hw,status:'STALE'},'HARDWARE'),[]);assert.deepEqual(m.commands(e,{...hw,hardwareFault:'DEVICE_TIMEOUT'},'HARDWARE'),[]);});
test('terminal execution cannot receive commands',()=>assert.deepEqual(m.commands({...executing('uav-02','EN_ROUTE'),execution_status:'INTERRUPTED'},null,'SOFTWARE'),[]));
test('software pause/resume and handover',()=>{assert.deepEqual(m.commands(executing('uav-02','EN_ROUTE'),null,'SOFTWARE'),['PAUSE','RETURN_HOME']);assert.deepEqual(m.commands(executing('uav-02','PAUSED'),null,'SOFTWARE'),['RESUME','RETURN_HOME']);assert.equal(m.canConfirmSuccess(executing('uav-02','WAITING_FOR_HANDOVER'),null,'SOFTWARE'),true);});
test('hardware cargo gate requires ownership and open then relock',()=>{const e=executing('uav-01','WAITING_FOR_HANDOVER');const d={...hw,missionId:'mis-a',telemetry:{...hw.telemetry,deviceMode:'WAITING_FOR_HANDOVER'}};assert.equal(m.canConfirmSuccess(e,d,'HARDWARE'),false);assert.deepEqual(m.commands(e,{...d,openedForHandover:true,telemetry:{...d.telemetry,cargoLock:'UNLOCKED'}},'HARDWARE'),['LOCK']);assert.equal(m.canConfirmSuccess(e,{...d,openedForHandover:true},'HARDWARE'),true);assert.deepEqual(m.commands(e,{...d,missionId:'wrong'},'HARDWARE'),[]);});
test('command uses caller revision and id, handover explicit boolean',()=>{assert.deepEqual(m.envelope('PAUSE',5,'c1'),{commandId:'c1',command:'PAUSE',expectedRevision:5});assert.equal(m.envelope('CONFIRM_HANDOVER',6,'c2',false).success,false);assert.throws(()=>m.envelope('CONFIRM_HANDOVER',6,'c2'));assert.throws(()=>m.envelope('START',-1,'c3'));});
test('HTTP conflict and network errors are not retried',async()=>{let n=0;await assert.rejects(m.json(async()=>{n++;return new Response(JSON.stringify({error:{code:'REVISION_CONFLICT',message:'Refresh current revision'}}),{status:409});},'/api/missions/a/execution/commands'),/REVISION_CONFLICT/);assert.equal(n,1);await assert.rejects(m.json(async()=>{n++;throw Error('offline');},'/api/missions/a/execution/commands'),/offline/);assert.equal(n,2);});
const read=(body,status)=>m.json(async()=>new Response(body,{status}),'/api/drones');

test('200 accepts valid JSON and 204 accepts no body',async()=>{
 assert.deepEqual(await read('[{"id":"uav-01"}]',200),[{id:'uav-01'}]);
 assert.equal(await read(null,204),undefined);
 await assert.rejects(read('',200),{status:200,message:/không phải JSON hợp lệ/});
});
test('503 retains status and preserves a structured Backend error',async()=>{
 await assert.rejects(read(null,503),{status:503,message:BACKEND_UNAVAILABLE});
 await assert.rejects(read('{}',503),{status:503,message:BACKEND_UNAVAILABLE});
 await assert.rejects(read('{"error":{"code":"MAINTENANCE","message":"Đang bảo trì"}}',503),{status:503,message:/MAINTENANCE Đang bảo trì/});
});
test('non-JSON HTTP errors retain status and never display raw body',async()=>{
 await assert.rejects(read('<html>gateway failed</html>',502),{status:502,message:'502: Yêu cầu bị từ chối.'});
 await assert.rejects(read('Forbidden',403),{status:403,message:/không có quyền/});
 await assert.rejects(read('{"ok":false,"code":"BLOCKED","reason":"Điều kiện chưa đạt"}',200),{status:200,message:/BLOCKED Điều kiện chưa đạt/});
});
test('network disconnect and timeout show offline notice, cancellation still propagates',async()=>{
 for(const error of [new TypeError('Failed to fetch'),new DOMException('Request timed out','TimeoutError')]) {
  await assert.rejects(m.json(async()=>{throw error;},'/api/drones'),{message:BACKEND_UNAVAILABLE});
 }
 const cancelled=new DOMException('Cancelled','AbortError');
 await assert.rejects(m.json(async()=>{throw cancelled;},'/api/drones'),error=>error===cancelled);
});
