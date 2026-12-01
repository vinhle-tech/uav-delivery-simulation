'use strict';
const {isDeepStrictEqual}=require('node:util');
const {EngineRegistry}=require('./engine-registry');
const {mapFlight}=require('./flight-state-mapper');
const {HardwareFault}=require('./hardware-device');
const {traceStart,traceId}=require('./start-diagnostics');
const allowed=new Set(['START','PAUSE','RESUME','RETURN_HOME','CONFIRM_HANDOVER','LOCK','UNLOCK']);
class ExecutionError extends Error {constructor(code,message,status=409){super(message);this.code=code;this.status=status;}}
function fail(code,message,status){throw new ExecutionError(code,message,status);}
function validate(r){
 if(!r||typeof r.commandId!=='string'||!r.commandId.trim()||r.commandId.length>128||typeof r.actorUserId!=='string'||!r.actorUserId.trim()||!allowed.has(r.command)||!Number.isInteger(r.expectedRevision)||r.expectedRevision<0||r.expectedRevision>2147483646)fail('INVALID_COMMAND','Invalid command envelope',400);
 if(r.command==='CONFIRM_HANDOVER'&&typeof r.success!=='boolean')fail('INVALID_COMMAND','success must be boolean',400);
 if(r.command!=='CONFIRM_HANDOVER'&&r.success!==undefined)fail('INVALID_COMMAND','Unexpected success field',400);
 return {commandId:r.commandId,actorUserId:r.actorUserId,command:r.command,expectedRevision:r.expectedRevision,...(r.command==='CONFIRM_HANDOVER'?{success:r.success}:{})};
}
// Single-owner orchestrator; hardware is optional, with a separate instance per drone.
class MissionOrchestrator {
 constructor({store,core,allowSimulation,hardware=null}){if(typeof allowSimulation!=='function')throw new TypeError('Explicit simulation-only gate required');this.hardware=hardware;this.store=store;this.core=core;this.allowSimulation=allowSimulation;this.registry=new EngineRegistry();this.tail=Promise.resolve();}
 serial(work){const p=this.tail.then(work);this.tail=p.catch(()=>{});return p;}
 async interrupt(db,ctx,code){const old=ctx.execution;const e={...old,revision:old.revision+1,execution_status:'INTERRUPTED',fault_code:code};const mapped=mapFlight(e.snapshot,ctx.order,true);await this.store.save(db,ctx,e,mapped,{event:code});return e;}
 current(ctx){const x=this.registry.get(ctx.mission.id),e=ctx.execution;return x&&x.revision===e.revision&&x.simTimeSec===e.snapshot.simTimeSec?x.engine:null;}
 command(id,input){return this.serial(async()=>{
  const r=validate(input);let touched=false,next=null,engine=null,deviceTouched=false;const hw=this.hardware;
  try{const result=await this.store.transaction(async db=>{
   const ctx=await this.store.lock(db,id);if(!ctx)fail('MISSION_NOT_FOUND','Mission not found',404);
   if(!this.allowSimulation(ctx.mission.drone_id))fail('DEVICE_INTEGRATION_REQUIRED','Only isolated software fixtures allowed',403);
   const old=ctx.execution;
   if(!hw&&['LOCK','UNLOCK'].includes(r.command))fail('INVALID_COMMAND','Cargo only on hardware',400);
   const saved=await this.store.receipt(db,id,r.commandId);
   if(saved){if(saved.actor_user_id!==r.actorUserId||!isDeepStrictEqual(saved.request,r))fail('COMMAND_ID_CONFLICT','Command ID already used');return {...saved.result,replayed:true};}
   if(r.command==='START'&&ctx.drone==='CHARGING')fail('DRONE_CHARGING','UAV is charging');
   if(old&&old.execution_status!=='ACTIVE')fail('EXECUTION_TERMINAL','Execution is not active');
   if(old&&!this.current(ctx)){touched=true;hw?.stop('ENGINE_STATE_LOST');next=await this.interrupt(db,ctx,'ENGINE_STATE_LOST');return {ok:false,code:'ENGINE_STATE_LOST',revision:next.revision,snapshot:next.snapshot,executionStatus:next.execution_status};}
   if(r.expectedRevision!==(old?.revision??0))fail('REVISION_CONFLICT','Refresh current revision');
   let config;
   if(!old){
    if(r.command!=='START')fail('START_REQUIRED','Start mission first');
    const context={missionId:traceId(id),requestCommandId:traceId(r.commandId)};
    if(hw)traceStart('preflight.begin',context);
    const built=await this.store.config(db,id,this.core);
    if(!built.preflight.ok){if(hw)traceStart('preflight.rejected',{...context,reason:'CORE_PREFLIGHT'});fail('PREFLIGHT_REJECTED',built.preflight.reason,422);}
    config=built.config;
    if(hw){
     config=hw.prepare(id,config);
     if(!config){traceStart('preflight.rejected',{...context,reason:'DEVICE_NOT_READY'});fail('DEVICE_NOT_READY','ESP32 must be ONLINE, IDLE, LOCKED and ready',503);}
     traceStart('preflight.accepted',{...context,battery:config.batteryPct});
    }
    engine=new this.core.SimulationEngine(config);
   }
   else {if(r.command==='START')fail('ALREADY_STARTED','Mission already started');config=old.config;engine=this.current(ctx);}
   const before=engine.snapshot();let outcome,snapshot;
   try{
    if(hw&&old){hw.guard(id);if(['LOCK','UNLOCK'].includes(r.command)&&before.flightState!=='WAITING_FOR_HANDOVER')fail('CARGO_INVALID_STATE','Cargo only at delivery point');if(r.command==='CONFIRM_HANDOVER'&&!hw.handoverAllowed(id,r.success))fail('CARGO_LOCK_REQUIRED','Open then re-lock cargo before success');if(r.command==='RETURN_HOME'&&!hw.handoverAllowed(id,false))fail('CARGO_LOCK_REQUIRED','Lock cargo before return');}
    if(hw&&['LOCK','UNLOCK'].includes(r.command)){deviceTouched=true;touched=true;await hw.cargo(id,r.command);outcome={ok:true};snapshot=before;}
    else {touched=true;outcome=engine.command(r.command,{success:r.success});snapshot=engine.snapshot();if(!old&&!outcome.ok)fail('PREFLIGHT_REJECTED',outcome.reason,422);if(hw&&(outcome.ok||!isDeepStrictEqual(before,snapshot))){deviceTouched=true;await hw.sync(id,snapshot,!old);}}
   }catch(e){if(!(e instanceof HardwareFault))throw e;deviceTouched=true;touched=true;hw.stop(e.code,e.detail);if(old)next=await this.interrupt(db,ctx,e.code);else {next={mission_id:id,config,snapshot:engine.snapshot(),revision:1,execution_status:'INTERRUPTED',fault_code:e.code};await this.store.save(db,ctx,next,mapFlight(next.snapshot,ctx.order,true),{event:e.code});}const result={ok:false,code:e.code,...(e.detail?{hardwareFaultDetail:e.detail}:{}),revision:next.revision,snapshot:next.snapshot,executionStatus:next.execution_status};await this.store.record(db,id,r,result);return result;}
   const changed=!isDeepStrictEqual(before,snapshot);
   const mapped=mapFlight(snapshot,ctx.order);
   next={mission_id:id,config,snapshot,revision:(old?.revision??0)+(changed||outcome.ok?1:0),execution_status:mapped.execution,fault_code:mapped.execution==='FAILED'?'FLIGHT_FAILED':null};
   const confirmation=r.command==='CONFIRM_HANDOVER'&&before.flightState==='WAITING_FOR_HANDOVER'&&snapshot.orderStatus===(r.success?'DELIVERED':'DELIVERY_FAILED')&&changed?{success:r.success}:null;
   if(changed||outcome.ok)await this.store.save(db,ctx,next,mapped,{event:'COMMAND_'+r.command,confirmation});
   const result={ok:outcome.ok,reason:outcome.reason??null,revision:next.revision,snapshot,executionStatus:next.execution_status};
   await this.store.record(db,id,r,result);return result;
  });if(touched){if(next?.execution_status==='ACTIVE')this.registry.set(id,engine,next);else {this.registry.delete(id);if(next?.execution_status==='COMPLETED')hw?.finish(id);}}return result;
  }catch(e){if(touched)this.registry.delete(id);if(deviceTouched||hw&&touched&&hw.status().missionId===id)hw?.stop('EXECUTION_TRANSACTION_FAILED');throw e;}
 });}
 tick(id,dtSec){return this.serial(async()=>{
  if(!Number.isFinite(dtSec)||dtSec<=0||dtSec>10)fail('INVALID_TICK','dt must be in (0,10]',400);
  let touched=false,next=null,engine=null;const hw=this.hardware;
  try{const result=await this.store.transaction(async db=>{
   const ctx=await this.store.lock(db,id);if(!ctx?.execution)fail('EXECUTION_NOT_FOUND','Execution not found',404);
   if(!this.allowSimulation(ctx.mission.drone_id))fail('DEVICE_INTEGRATION_REQUIRED','Only isolated software fixtures allowed',403);
   const old=ctx.execution;if(old.execution_status!=='ACTIVE')return old;
   engine=this.current(ctx);touched=true;
   if(!engine){hw?.stop('ENGINE_STATE_LOST');next=await this.interrupt(db,ctx,'ENGINE_STATE_LOST');return next;}
   let snapshot;try{if(hw?.hold(id)){touched=false;return old;}snapshot=engine.tick(dtSec);if(hw)await hw.sync(id,snapshot);}catch(e){if(!(e instanceof HardwareFault))throw e;hw.stop(e.code,e.detail);next=await this.interrupt(db,ctx,e.code);return next;}const mapped=mapFlight(snapshot,ctx.order);
   const changed=snapshot.flightState!==old.snapshot.flightState||mapped.order!==ctx.order||mapped.mission!==ctx.mission.status;
   next={...old,snapshot,revision:old.revision+(changed?1:0),execution_status:mapped.execution,fault_code:mapped.execution==='FAILED'?'FLIGHT_FAILED':null};
   await this.store.save(db,ctx,next,mapped,{event:changed?'FLIGHT_STATE_CHANGED':null});return next;
  });if(touched){if(next.execution_status==='ACTIVE')this.registry.set(id,engine,next);else {this.registry.delete(id);if(next.execution_status==='COMPLETED')hw?.finish(id);}}return result;
  }catch(e){if(touched){this.registry.delete(id);hw?.stop('EXECUTION_TRANSACTION_FAILED');}throw e;}
 });}
 // Call only before starting a new sole-owner scheduler; no running engine may be resumed.
 recover(){return this.serial(async()=>{let count=0;for(const id of await this.store.activeIds()){
  await this.store.transaction(async db=>{const ctx=await this.store.lock(db,id);if(ctx?.execution?.execution_status==='ACTIVE'&&this.allowSimulation(ctx.mission.drone_id)&&!this.current(ctx)){this.hardware?.stop('BACKEND_RESTART');await this.interrupt(db,ctx,'BACKEND_RESTART');count++;}});
 }return count;});}
}
module.exports={MissionOrchestrator,ExecutionError};
