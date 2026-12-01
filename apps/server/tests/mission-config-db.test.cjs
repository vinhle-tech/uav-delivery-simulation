'use strict';
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {pool,assertTestDb}=require('../src/db');
const {loadMissionConfig}=require('../src/simulation/mission-config');
after(()=>pool.end());
async function fixture(fn){const db=await pool.connect();let began=false;try{await assertTestDb(db);await db.query('BEGIN');began=true;
 const id=randomUUID(),m='cfg-m-'+id,o='cfg-o-'+id,d='cfg-d-'+id,s='cfg-s-'+id,p='cfg-p-'+id,model='cfg-model-'+id;
 await db.query('INSERT INTO stations(id,name,latitude,longitude) VALUES($1,$2,21.0285,105.8542)',[s,'Config test station']);
 await db.query('INSERT INTO delivery_points(id,name,latitude,longitude) VALUES($1,$2,21.0300,105.8600)',[p,'Config test delivery']);
 await db.query('INSERT INTO drone_models(id,name,max_payload_kg,cruise_speed_mps) VALUES($1,$2,1.5,6)',[model,'Config test model']);
 await db.query("INSERT INTO drones(id,model_id,station_id,battery_pct,status) VALUES($1,$2,$3,90,'RESERVED')",[d,model,s]);
 await db.query("INSERT INTO orders(id,delivery_point_id,weight_kg,status) VALUES($1,$2,0.8,'ASSIGNED')",[o,p]);
 await db.query('INSERT INTO missions(id,order_id,drone_id,station_id) VALUES($1,$2,$3,$4)',[m,o,d,s]);
 await fn(db,{m,o,d,p});
 }finally{try{if(began)await db.query('ROLLBACK');}finally{db.release();}}}
test('real DB joins and read-only preview; config follows delivery point',()=>fixture(async(db,{m,o,d,p})=>{
 const r=await loadMissionConfig(db,m);assert.equal(r.config.missionId,m);assert.equal(r.config.orderId,o);assert.equal(r.config.droneId,d);assert.equal(r.config.delivery.lon,105.86);assert.equal(r.preflight.ok,true);
 await db.query('UPDATE delivery_points SET longitude=105.859 WHERE id=$1',[p]);assert.equal((await loadMissionConfig(db,m)).config.delivery.lon,105.859);
 const check=await db.query('SELECT status,version FROM missions WHERE id=$1',[m]);assert.deepEqual(check.rows[0],{status:'READY',version:0});assert.equal((await db.query('SELECT 1 FROM mission_executions WHERE mission_id=$1',[m])).rowCount,0);
}));
test('DB battery change and missing mission',()=>fixture(async(db,{m,d})=>{await db.query('UPDATE drones SET battery_pct=35 WHERE id=$1',[d]);assert.equal((await loadMissionConfig(db,m)).preflight.ok,false);await assert.rejects(loadMissionConfig(db,'absent-'+randomUUID()),e=>e.code==='MISSION_NOT_FOUND');}));
