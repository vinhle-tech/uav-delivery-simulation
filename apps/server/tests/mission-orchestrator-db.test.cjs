'use strict';
const {test,after}=require('node:test');const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');
const {pool,assertTestDb}=require('../src/db');const {loadCore}=require('../src/simulation/mission-config');
const {createExecutionStore}=require('../src/repositories/mission-execution.repository');const {MissionOrchestrator}=require('../src/simulation/mission-orchestrator');
after(()=>pool.end());
// All real SQL runs on one connection inside an outer rollback-only transaction.
// Savepoints simulate the transaction boundary, not a multi-connection concurrency test.
async function fixture(fn){const db=await pool.connect();let began=false;try{await assertTestDb(db);await db.query('BEGIN');began=true;
 const key=randomUUID(),m='orch-m-'+key,o='orch-o-'+key,d='orch-d-'+key,s='orch-s-'+key,p='orch-p-'+key,model='orch-model-'+key,u='orch-u-'+key;
 await db.query('INSERT INTO users(id,email,full_name,role,password_hash) VALUES($1,$2,$3,$4,$5)',[u,u+'@example.invalid','Test actor','OPERATOR','fixture-only']);
 await db.query('INSERT INTO stations(id,name,latitude,longitude) VALUES($1,$2,21.0285,105.8542)',[s,'Test station']);
 await db.query('INSERT INTO delivery_points(id,name,latitude,longitude) VALUES($1,$2,21.029,105.855)',[p,'Test delivery']);
 await db.query('INSERT INTO drone_models(id,name,max_payload_kg,cruise_speed_mps) VALUES($1,$2,1.5,6)',[model,'Test model']);
 await db.query("INSERT INTO drones(id,model_id,station_id,battery_pct,status) VALUES($1,$2,$3,100,'RESERVED')",[d,model,s]);
 await db.query("INSERT INTO orders(id,delivery_point_id,weight_kg,status) VALUES($1,$2,0.8,'ASSIGNED')",[o,p]);
 await db.query('INSERT INTO missions(id,order_id,drone_id,station_id) VALUES($1,$2,$3,$4)',[m,o,d,s]);
 const store=createExecutionStore({query:db.query.bind(db)});
 store.transaction=async work=>{await db.query('SAVEPOINT orch_step');try{const r=await work(db);await db.query('RELEASE SAVEPOINT orch_step');return r;}catch(e){await db.query('ROLLBACK TO SAVEPOINT orch_step');await db.query('RELEASE SAVEPOINT orch_step');throw e;}};
 const core=await loadCore();const make=()=>new MissionOrchestrator({store,core,allowSimulation:id=>id===d});const orch=make();let seq=0;
 const cmd=(command,expectedRevision,extra={})=>orch.command(m,{commandId:'c'+(++seq),actorUserId:u,command,expectedRevision,...extra});
 const until=async state=>{for(let i=0;i<100;i++){const e=await orch.tick(m,3);if(e.snapshot.flightState===state)return e;if(e.execution_status!=='ACTIVE')throw Error('Unexpected terminal');}throw Error('State not reached');};
 const read=async()=> (await db.query('SELECT m.status AS mission,o.status AS orders,d.status AS drone,e.revision,e.execution_status FROM missions m JOIN orders o ON o.id=m.order_id JOIN drones d ON d.id=m.drone_id JOIN mission_executions e ON e.mission_id=m.id WHERE m.id=$1',[m])).rows[0];
 await fn({db,m,d,orch,make,cmd,until,read});
 }finally{try{if(began)await db.query('ROLLBACK');}finally{db.release();}}}
test('real SQL: start, receipt replay, handover, completion and history',()=>fixture(async f=>{
 const a=await f.cmd('START',0,{commandId:'once'});assert.equal(a.ok,true);assert.equal((await f.cmd('START',0,{commandId:'once'})).replayed,true);
 assert.equal((await f.read()).orders,'IN_DELIVERY');let e=await f.until('WAITING_FOR_HANDOVER');await f.cmd('CONFIRM_HANDOVER',e.revision,{success:true});assert.equal((await f.read()).orders,'DELIVERED');
 e=await f.until('COMPLETED');assert.equal(e.execution_status,'COMPLETED');const r=await f.read();assert.equal(r.mission,'COMPLETED');assert.equal(r.drone,'AVAILABLE');assert.equal(r.orders,'DELIVERED');
 assert.equal((await f.db.query('SELECT successful FROM delivery_confirmations WHERE mission_id=$1',[f.m])).rows[0].successful,true);
 assert.equal((await f.db.query('SELECT count(*)::int AS n FROM mission_commands WHERE mission_id=$1',[f.m])).rows[0].n,2);
 assert.ok((await f.db.query('SELECT count(*)::int AS n FROM drone_events WHERE mission_id=$1',[f.m])).rows[0].n>0);
}));
test('real SQL: recovery preserves confirmed delivery, creates incident, denies new command',()=>fixture(async f=>{
 await f.cmd('START',0);const e=await f.until('WAITING_FOR_HANDOVER');await f.cmd('CONFIRM_HANDOVER',e.revision,{success:true});const restart=f.make();assert.equal(await restart.recover(),1);assert.equal(await restart.recover(),0);
 const r=await f.read();assert.equal(r.mission,'INTERRUPTED');assert.equal(r.orders,'DELIVERED');assert.equal(r.drone,'EMERGENCY');assert.equal(r.execution_status,'INTERRUPTED');
 assert.equal((await f.db.query('SELECT incident_type FROM incidents WHERE mission_id=$1',[f.m])).rows[0].incident_type,'BACKEND_RESTART');
 await assert.rejects(restart.command(f.m,{commandId:'new',actorUserId:'not-used',command:'START',expectedRevision:r.revision}),err=>err.code==='EXECUTION_TERMINAL');
}));
