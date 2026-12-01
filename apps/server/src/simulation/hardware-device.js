'use strict';
const {randomUUID}=require('node:crypto');
const {traceStart,deviceEvidence}=require('./start-diagnostics');
class HardwareFault extends Error {constructor(code,detail){super(code);this.code=code;this.detail=detail;}}
const desired=s=>({TAKEOFF:'EN_ROUTE',PRE_FLIGHT_CHECK:'EN_ROUTE',EN_ROUTE:'EN_ROUTE',PAUSED:'PAUSED',LANDING:'EN_ROUTE',WAITING_FOR_HANDOVER:'WAITING_FOR_HANDOVER',RETURNING:'RETURNING',COMPLETED:'IDLE',FAILED:'SAFE_STOP'})[s];
// One owner; no raw MQTT control endpoints. All outputs are educational LED/servo proxies.
function createHardwareDevice({state,heartbeat,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),timeoutMs=20000}){
 let owner=null,boot=null,mode=null,opened=false,failed=null,failedDetail=null,busy=false,lastProgress=0,waitingSince=null,stopCommandId=null;
 const view=()=>state.snapshot();
 const online=d=>d.status==='ONLINE'&&d.telemetry?.schemaVersion===2;
 const valid=(t,m)=>t.deviceMode===m&&( ['IDLE','WAITING_FOR_HANDOVER','SAFE_STOP'].includes(m)?t.motorPwm.every(x=>x===0):t.motorPwm.every(x=>x>0));
 function fault(code,detail){throw new HardwareFault(code,detail);}
 function stop(code,detail){
  if(!failed){failed=code;failedDetail=detail??null;}
  const d=view(),t=d.telemetry,previous=d.lastCommand;
  if(!online(d)||t.deviceMode==='SAFE_STOP'||previous?.status==='PENDING')return;
  // An ACK avoids sending repeated stops based on a telemetry snapshot from before that ACK.
  if(previous&&previous.commandId===stopCommandId&&previous.bootId===t.bootId&&
     previous.status==='ACK'&&t.seq<=previous.ackTelemetrySeq)return;
  const commandId=randomUUID();
  if(state.submitFlight({commandId,value:'SAFE_STOP'}).http===202)stopCommandId=commandId;
 }
 function confirmationProblem(d){
  const t=d.telemetry;
  if(!d.brokerReady)return 'BROKER_OFFLINE';
  if(d.status!=='ONLINE')return d.status==='STALE'?'TELEMETRY_STALE':'TELEMETRY_MISSING';
  if(t?.schemaVersion!==2)return 'TELEMETRY_SCHEMA_MISMATCH';
  if(t.bootId!==boot)return 'DEVICE_REBOOTED';
  if(!t.imuReady)return 'IMU_NOT_READY';
  if(t.batterySimPct<=30)return 'BATTERY_LOW';
  return null;
 }
 function guard(id){const d=view(),t=d.telemetry;if(failed)fault(failed,failedDetail);const problem=confirmationProblem(d);if(owner!==id||problem||!valid(t,mode))fault('DEVICE_NOT_SYNCHRONIZED',owner!==id?'DEVICE_OWNER_MISMATCH':problem??'DEVICE_MODE_OR_PWM_MISMATCH');if(mode!=='WAITING_FOR_HANDOVER'&&t.cargoLock!=='LOCKED')fault('CARGO_NOT_LOCKED');lastProgress=now();return t;}
 function prepare(id,config){const d=view(),t=d.telemetry;if(failed||owner||!online(d)||!t.imuReady||t.batterySimPct<=30||!valid(t,'IDLE')||t.cargoLock!=='LOCKED'||d.lastCommand?.status==='PENDING')return null;return {...config,batteryPct:Math.min(config.batteryPct,t.batterySimPct)};}
 async function confirm(kind,value){const id=randomUUID(),d=view();if(!online(d)||d.telemetry.bootId!==boot)fault('DEVICE_OFFLINE_OR_REBOOT');busy=true;lastProgress=now();try{
   traceStart('confirmation.begin',{missionId:owner,commandId:id,kind,value,...deviceEvidence(d)});
   const result=(kind==='mode'?state.submitFlight:state.submit)({commandId:id,value});if(result.http!==202)fault('DEVICE_COMMAND_REJECTED');
   const deadline=now()+timeoutMs;let ackObserved=false;
   while(now()<deadline){const x=view(),t=x.telemetry;if(failed)fault(failed,failedDetail);const problem=confirmationProblem(x);if(problem)fault('DEVICE_OFFLINE_REBOOT_OR_LOW_BATTERY',problem);const rec=x.lastCommand;
    if(rec?.commandId===id&&rec.status!=='PENDING'){
     if(rec.status!=='ACK')fault('DEVICE_'+rec.status);
     const ackSeq=rec.ackTelemetrySeq;
     if(!ackObserved){ackObserved=true;traceStart('confirmation.ack_observed',{missionId:owner,commandId:id,seq:ackSeq,pollSeq:t.seq});}
     if(Number.isSafeInteger(ackSeq)&&t.seq>ackSeq&&(kind==='mode'?valid(t,value)&&(value!=='IDLE'||t.cargoLock==='LOCKED'):t.cargoLock===(value==='LOCK'?'LOCKED':'UNLOCKED')&&valid(t,mode))){
      traceStart('confirmation.success',{missionId:owner,commandId:id,...deviceEvidence(x)});return;
     }
    }
    await sleep(100);
   }fault('DEVICE_CONFIRM_TIMEOUT');
 }catch(e){traceStart('confirmation.failed',{missionId:owner,commandId:id,code:e.code,reason:e.detail,...deviceEvidence(view())});throw e;}finally{busy=false;lastProgress=now();}}
 async function sync(id,snapshot,first=false){if(first){const d=view();if(!online(d)||!valid(d.telemetry,'IDLE')||d.telemetry.cargoLock!=='LOCKED'||!d.telemetry.imuReady||d.telemetry.batterySimPct<=30||(Number.isFinite(snapshot.batteryPct)&&d.telemetry.batterySimPct<snapshot.batteryPct)||failed||owner)fault('DEVICE_NOT_READY');owner=id;boot=d.telemetry.bootId;mode='IDLE';opened=false;traceStart('hardware.owner',{missionId:id,...deviceEvidence(d)});}else guard(id);
  const target=desired(snapshot.flightState);if(!target||target==='SAFE_STOP')fault('CORE_FAILED');if(target!==mode){await confirm('mode',target);mode=target;waitingSince=mode==='WAITING_FOR_HANDOVER'?now():null;}lastProgress=now();}
 async function cargo(id,command){guard(id);if(mode!=='WAITING_FOR_HANDOVER')fault('CARGO_INVALID_STATE');await confirm('cargo',command);if(command==='UNLOCK')opened=true;}
 function handoverAllowed(id,success){const t=guard(id);return t.cargoLock==='LOCKED'&&(!success||opened);}
 function hold(id){guard(id);if(mode==='WAITING_FOR_HANDOVER'){if(now()-waitingSince>=180000)fault('HANDOVER_TIMEOUT');return true;}return false;}
 function finish(id){if(owner===id&&mode==='IDLE'){owner=null;boot=null;mode=null;opened=false;waitingSince=null;}}
 function pump(){const d=view(),t=d.telemetry;if(failed){stop(failed);return;}if(!online(d)){if(owner)stop('DEVICE_OFFLINE',confirmationProblem(d));return;}if(!owner){if(!valid(t,'IDLE')||t.cargoLock!=='LOCKED'){stop('UNTRACKED_DEVICE');return;}if(t.imuReady&&t.batterySimPct>30)heartbeat();return;}const problem=confirmationProblem(d);if(problem||now()-lastProgress>(busy?timeoutMs+500:10000)||(!busy&&(!valid(t,mode)||(mode!=='WAITING_FOR_HANDOVER'&&t.cargoLock!=='LOCKED')))){stop('DEVICE_LEASE_LOST',problem);return;}heartbeat();}
 return {prepare,sync,cargo,guard,handoverAllowed,hold,finish,pump,stop,status:()=>({...view(),hardwareFault:failed,hardwareFaultDetail:failedDetail,missionId:owner,confirmedMode:mode,openedForHandover:opened})};
}
module.exports={createHardwareDevice,HardwareFault,desired};
