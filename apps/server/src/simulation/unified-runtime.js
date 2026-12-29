'use strict';
const {createSoftwareRuntime,createScheduler}=require('./software-runtime');
const {MissionOrchestrator,ExecutionError}=require('./mission-orchestrator');
const {MissionConfigError}=require('./mission-config');
const {createExecutionStore}=require('../repositories/mission-execution.repository');
const {asyncRoute,fail}=require('../middlewares/http');
const {traceStart,traceId}=require('./start-diagnostics');
const {HARDWARE_DRONE,isSoftwareDrone}=require('./runtime-fleet');
function createUnifiedRuntime({pool,core,realtime,hardware,log=console}){
 const software=createSoftwareRuntime({pool,core,realtime,log});
 const store=createExecutionStore(pool);
 const activeIds=async()=> (await pool.query("SELECT e.mission_id FROM mission_executions e JOIN missions m ON m.id=e.mission_id WHERE e.execution_status='ACTIVE' AND m.drone_id=$1 ORDER BY e.mission_id",[HARDWARE_DRONE])).rows.map(r=>r.mission_id);
 store.activeIds=activeIds;
 const orch=new MissionOrchestrator({store,core,allowSimulation:d=>d===HARDWARE_DRONE,hardware});
 const scheduler=createScheduler({activeIds,tick:(id,dt)=>orch.tick(id,dt),onUpdate:async(id,e)=>{if(e)await realtime.emit('mission:execution',{missionId:id,revision:e.revision,executionStatus:e.execution_status});},onError:e=>log.error('[HARDWARE TICK]',e.code||e.name)});
 const allowed=d=>isSoftwareDrone(d)||(d===HARDWARE_DRONE&&!!hardware);
 async function read(id){return software.read(id);}
 async function command(id,body,actorUserId){const e=await read(id);if(!e)throw new ExecutionError('MISSION_NOT_FOUND','Mission not found',404);if(!allowed(e.drone_id))throw new ExecutionError('DEVICE_INTEGRATION_REQUIRED','Device not enabled',409);if(isSoftwareDrone(e.drone_id))return software.command(id,body,actorUserId);if(!body||typeof body!=='object'||Array.isArray(body))throw new ExecutionError('INVALID_COMMAND','Invalid command',400);return orch.command(id,{commandId:body.commandId,command:body.command,expectedRevision:body.expectedRevision,success:body.success,actorUserId});}
 return {read,command,allowed,hardware,async recover(){return await software.recover()+await orch.recover();},start(){software.start();if(hardware)scheduler.start();},async stop(){await Promise.all([software.stop(),scheduler.stop()]);}};
}
function attachUnifiedRoutes(app,runtime){
 const route=fn=>asyncRoute(async(req,res)=>{try{await fn(req,res);}catch(e){if(e instanceof ExecutionError)return fail(res,e.status,e.code,e.message);if(e instanceof MissionConfigError)return fail(res,e.code==='MISSION_NOT_FOUND'?404:422,e.code,e.message);throw e;}});
 app.get('/api/missions/:id/execution',route(async(req,res)=>{const e=await runtime.read(req.params.id);if(!e)return fail(res,404,'MISSION_NOT_FOUND','Mission not found');res.json(e);}));
 app.post('/api/missions/:id/execution/commands',route(async(req,res)=>{
  if(!req.is('application/json'))return fail(res,415,'JSON_REQUIRED','JSON required');
  if(req.body?.command==='START'){
   const context={missionId:traceId(req.params.id),requestCommandId:traceId(req.body.commandId)};
   traceStart('http.start.received',context);
   res.once('finish',()=>traceStart('http.start.response',{...context,status:res.statusCode}));
  }
  const r=await runtime.command(req.params.id,req.body,req.auth.user.id);
  res.status(r.ok?200:409).json(r);
 }));
 app.post('/api/missions/:id/:action',(req,res)=>fail(res,409,'USE_EXECUTION_API','Use Mission Execution API'));
 app.post('/api/missions',(req,res,next)=>runtime.allowed(req.body?.droneId)?next():fail(res,409,'DEVICE_INTEGRATION_REQUIRED','Device not enabled'));
 app.get('/api/devices/uav-01',(req,res)=>runtime.hardware?res.json(runtime.hardware.status()):fail(res,503,'MQTT_DISABLED','MQTT disabled'));
 app.use('/api/devices',(req,res)=>fail(res,409,'USE_EXECUTION_API','Legacy flight/cargo paths disabled'));
}
module.exports={createUnifiedRuntime,attachUnifiedRoutes};
