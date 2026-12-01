const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {pool, assertTestDb} = require('../src/db');
after(() => pool.end());

async function fixture(run) {
  const db = await pool.connect();
  let began = false;
  try {
    await assertTestDb(db);
    await db.query('BEGIN'); began = true;
    const s = randomUUID();
    const ids = {mission: `reg-m-${s}`, order: `reg-o-${s}`, drone: `reg-d-${s}`};
    await db.query("INSERT INTO drones(id,model_id,station_id,battery_pct) VALUES($1,'model-q1','station-01',90)",[ids.drone]);
    await db.query("INSERT INTO orders(id,delivery_point_id,created_by,weight_kg) VALUES($1,'point-a','user-01',0.8)",[ids.order]);
    await db.query("INSERT INTO missions(id,order_id,drone_id,station_id) VALUES($1,$2,$3,'station-01')",[ids.mission,ids.order,ids.drone]);
    const config = {missionId:ids.mission,orderId:ids.order,droneId:ids.drone,home:{lat:21.0285,lon:105.8542,altitudeM:0},delivery:{lat:21.03,lon:105.86,altitudeM:0},waypoints:[],payloadKg:0.8,batteryPct:90};
    const snapshot = {missionId:ids.mission,orderId:ids.order,droneId:ids.drone,flightState:'IDLE',position:config.home,batteryPct:90,simTimeSec:0};
    await run(db,ids,config,snapshot);
  } finally {
    try {if(began) await db.query('ROLLBACK');} finally {db.release();}
  }
}
async function denied(db,sql,args,code) {
  await db.query('SAVEPOINT execution_check');
  try {await assert.rejects(db.query(sql,args),e=>e.code===code);}
  finally {await db.query('ROLLBACK TO SAVEPOINT execution_check');await db.query('RELEASE SAVEPOINT execution_check');}
}
const insertExecution = 'INSERT INTO mission_executions(mission_id,config,snapshot) VALUES($1,$2,$3)';
const insertCommand = 'INSERT INTO mission_commands(mission_id,command_id,actor_user_id,command,expected_revision,request,result) VALUES($1,$2,$3,$4,$5,$6,$7)';

test('migration ledger and execution tables',async()=>{
  await assertTestDb();
  const r=await pool.query("SELECT name FROM schema_migrations WHERE name='migrations/003_mission_execution.sql'");
  assert.equal(r.rowCount,1);
  const t=await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('mission_executions','mission_commands') ORDER BY table_name");
  assert.deepEqual(t.rows.map(x=>x.table_name),['mission_commands','mission_executions']);
});
test('execution insert, readback and revision update',()=>fixture(async(db,ids,config,snapshot)=>{
  await db.query(insertExecution,[ids.mission,config,snapshot]);
  const r=await db.query('SELECT * FROM mission_executions WHERE mission_id=$1',[ids.mission]);
  assert.equal(r.rows[0].revision,0);assert.equal(r.rows[0].execution_status,'ACTIVE');
  assert.deepEqual(r.rows[0].config,config);assert.deepEqual(r.rows[0].snapshot,snapshot);
  const next={...snapshot,flightState:'TAKEOFF',simTimeSec:1};
  const u=await db.query('UPDATE mission_executions SET snapshot=$2,revision=revision+1,updated_at=now() WHERE mission_id=$1 AND revision=0 RETURNING revision,snapshot',[ids.mission,next]);
  assert.equal(u.rows[0].revision,1);assert.deepEqual(u.rows[0].snapshot,next);
  const stale=await db.query('UPDATE mission_executions SET revision=revision+1 WHERE mission_id=$1 AND revision=0',[ids.mission]);assert.equal(stale.rowCount,0);
}));
test('execution constraints reject duplicate, orphan and invalid state',()=>fixture(async(db,ids,config,snapshot)=>{
  await db.query(insertExecution,[ids.mission,config,snapshot]);
  await denied(db,insertExecution,[ids.mission,config,snapshot],'23505');
  const missing='missing-'+randomUUID();
  await denied(db,insertExecution,[missing,{...config,missionId:missing},{...snapshot,missionId:missing}],'23503');
  await denied(db,'UPDATE mission_executions SET snapshot=$2 WHERE mission_id=$1',[ids.mission,{...snapshot,missionId:missing}],'23514');
  await denied(db,'UPDATE mission_executions SET config=$2 WHERE mission_id=$1',[ids.mission,{}],'23514');
  await denied(db,'UPDATE mission_executions SET revision=-1 WHERE mission_id=$1',[ids.mission],'23514');
  await denied(db,"UPDATE mission_executions SET execution_status='UNKNOWN' WHERE mission_id=$1",[ids.mission],'23514');
}));
test('command receipt, duplicate key, actor FK and valid request',()=>fixture(async(db,ids,config,snapshot)=>{
  await db.query(insertExecution,[ids.mission,config,snapshot]);
  const args=[ids.mission,'cmd-1','user-01','START',0,{}, {ok:true,revision:1}];
  await db.query(insertCommand,args);
  const r=await db.query('SELECT result,actor_user_id FROM mission_commands WHERE mission_id=$1 AND command_id=$2',[ids.mission,'cmd-1']);
  assert.deepEqual(r.rows[0].result,args[6]);assert.equal(r.rows[0].actor_user_id,'user-01');
  await denied(db,insertCommand,args,'23505');
  await denied(db,insertCommand,[ids.mission,'cmd-2','missing-'+randomUUID(),'START',0,{},{}],'23503');
  await denied(db,insertCommand,[ids.mission,'cmd-2','user-01','UNKNOWN',0,{},{}],'23514');
  await denied(db,insertCommand,[ids.mission,'cmd-2','user-01','START',-1,{},{}],'23514');
  await denied(db,insertCommand,[ids.mission,'cmd-2','user-01','START',0,JSON.stringify([]),{}],'23514');
}));
