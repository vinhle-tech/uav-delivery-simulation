'use strict';
const {MissionOrchestrator,ExecutionError}=require('./mission-orchestrator');
const {MissionConfigError}=require('./mission-config');
const {createExecutionStore}=require('../repositories/mission-execution.repository');
const {asyncRoute,fail}=require('../middlewares/http');
const {SOFTWARE_DRONES,isSoftwareDrone}=require('./runtime-fleet');
const activeSql=`SELECT e.mission_id FROM mission_executions e JOIN missions m ON m.id=e.mission_id WHERE e.execution_status='ACTIVE' AND m.drone_id=ANY($1::text[]) ORDER BY e.mission_id`;
function createScheduler({activeIds,tick,onUpdate=()=>{},onError=()=>{},intervalMs=250,dtSec=1}){
 let running=false, timer=null, inFlight=null;
 async function cycle(){for(const id of await activeIds()){try{const e=await tick(id,dtSec);await onUpdate(id,e);}catch(e){onError(e);}}}
 function schedule(){if(!running)return;timer=setTimeout(()=>{inFlight=cycle().catch(onError).finally(()=>{inFlight=null;schedule();});},intervalMs);timer.unref?.();}
 return {start(){if(!running){running=true;schedule();}},async stop(){running=false;clearTimeout(timer);await inFlight;},cycle};
}
function createSoftwareRuntime({pool,core,realtime,log=console}){
 const store=createExecutionStore(pool);
 const activeIds=async()=> (await pool.query(activeSql,[SOFTWARE_DRONES])).rows.map(r=>r.mission_id);
 // Same single-process owner for command, recovery and scheduler. Filter the DB scan as well.
 store.activeIds=activeIds;
 const orch=new MissionOrchestrator({store,core,allowSimulation:isSoftwareDrone});
 async function read(id){const {rows}=await pool.query(`SELECT m.id AS mission_id,m.order_id,m.drone_id,m.status AS mission_status,m.version,o.delivery_point_id,o.status AS order_status,d.status AS drone_status,e.config,e.snapshot,COALESCE(e.revision,0) AS revision,e.execution_status,e.fault_code,e.updated_at FROM missions m JOIN orders o ON o.id=m.order_id JOIN drones d ON d.id=m.drone_id LEFT JOIN mission_executions e ON e.mission_id=m.id WHERE m.id=$1`,[id]);return rows[0]||null;}
 const notify=async(id,e)=>{if(e)await realtime.emit('mission:execution',{missionId:id,revision:e.revision,executionStatus:e.execution_status});};
 const scheduler=createScheduler({activeIds,tick:(id,dt)=>orch.tick(id,dt),onUpdate:notify,onError:e=>log.error('[EXECUTION TICK]',e.code||e.name)});
 return {read,async command(id,body,actorUserId){if(!body||typeof body!=='object'||Array.isArray(body))throw new ExecutionError('INVALID_COMMAND','Invalid command',400);return orch.command(id,{commandId:body.commandId,command:body.command,expectedRevision:body.expectedRevision,success:body.success,actorUserId});},async recover(){return orch.recover();},start:()=>scheduler.start(),stop:()=>scheduler.stop()};
}
function attachSoftwareRoutes(app,runtime){
 const route=fn=>asyncRoute(async(req,res)=>{try{await fn(req,res);}catch(e){if(e instanceof ExecutionError)return fail(res,e.status,e.code,e.message);if(e instanceof MissionConfigError)return fail(res,e.code==='MISSION_NOT_FOUND'?404:422,e.code,e.message);throw e;}});
 app.get('/api/missions/:id/execution',route(async(req,res)=>{const e=await runtime.read(req.params.id);if(!e)return fail(res,404,'MISSION_NOT_FOUND','Mission not found');if(!isSoftwareDrone(e.drone_id))return fail(res,409,'DEVICE_INTEGRATION_REQUIRED','Software runtime required');res.json(e);}));
 app.post('/api/missions/:id/execution/commands',route(async(req,res)=>{if(!req.is('application/json'))return fail(res,415,'JSON_REQUIRED','JSON required');const r=await runtime.command(req.params.id,req.body,req.auth.user.id);res.status(r.ok?200:409).json(r);}));
 // Temporary integration stage: there must not be a second execution/control path.
 app.post('/api/missions/:id/:action',(req,res)=>fail(res,409,'USE_EXECUTION_API','Use Mission Execution API'));
 app.post('/api/missions',(req,res,next)=>isSoftwareDrone(req.body?.droneId)?next():fail(res,409,'DEVICE_INTEGRATION_REQUIRED','Software runtime required'));
 app.use('/api/devices',(req,res)=>fail(res,503,'MQTT_INTEGRATION_PENDING','UAV-01 is disabled during software integration'));
}
module.exports={createScheduler,createSoftwareRuntime,attachSoftwareRoutes};
