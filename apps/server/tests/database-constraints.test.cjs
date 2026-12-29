const {test,after}=require('node:test');const assert=require('node:assert/strict');const {randomUUID}=require('node:crypto');const {pool,assertTestDb}=require('../src/db');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
after(()=>pool.end());
test('12 business tables and migration ledger',async()=>{await assertTestDb();const r=await pool.query("SELECT tablename FROM pg_tables WHERE schemaname='public'");const names=new Set(r.rows.map(x=>x.tablename));for(const n of ['users','stations','drone_models','delivery_points','drones','orders','missions','waypoints','telemetry','drone_events','incidents','delivery_confirmations','schema_migrations'])assert.ok(names.has(n),n);});
test('seed and constraints: rollback all temporary rows',async()=>{const db=await pool.connect();const suffix=randomUUID();const a='a-'+suffix,b='b-'+suffix,d='d-'+suffix,m='m-'+suffix;try{await assertTestDb(db);await db.query('BEGIN');const seed=await db.query("SELECT id FROM drones WHERE id IN ('uav-01','uav-02','uav-03')");assert.equal(seed.rowCount,3);await db.query("INSERT INTO drones(id,model_id,station_id,battery_pct) VALUES($1,'model-q1','station-01',90)",[d]);for(const id of [a,b])await db.query("INSERT INTO orders(id,delivery_point_id,weight_kg) VALUES($1,'point-a',0.8)",[id]);await db.query("INSERT INTO missions(id,order_id,drone_id,station_id) VALUES($1,$2,$3,'station-01')",[m,a,d]);
 async function denied(sql,args,code){await db.query('SAVEPOINT check_constraint');try{await assert.rejects(db.query(sql,args),e=>e.code===code);}finally{await db.query('ROLLBACK TO SAVEPOINT check_constraint');await db.query('RELEASE SAVEPOINT check_constraint');}}
 await denied("UPDATE drones SET battery_pct=101 WHERE id=$1",[d],'23514');await denied("UPDATE orders SET weight_kg=-1 WHERE id=$1",[a],'23514');await denied("UPDATE orders SET delivery_point_id='missing-point-constraint-test' WHERE id=$1",[a],'23503');await denied("INSERT INTO missions(id,order_id,drone_id,station_id) VALUES($1,$2,$3,'station-01')",['dup-'+suffix,b,d],'23505');await denied("INSERT INTO missions(id,order_id,drone_id,station_id) VALUES($1,$2,'uav-01','station-01')",['orddup-'+suffix,a],'23505');
 }finally{await db.query('ROLLBACK');db.release();}});

test('bootstrap corrects the unsupported demo drone only when it has no Mission',async()=>{
 const sql=readFileSync(resolve(__dirname,'../../../database/seeds/002_runtime_demo.sql'),'utf8');
 const db=await pool.connect();
 try{
  await assertTestDb(db);
  await db.query('BEGIN');
  await db.query(`CREATE TEMP TABLE drones (LIKE public.drones INCLUDING CONSTRAINTS INCLUDING DEFAULTS);
    CREATE TEMP TABLE missions (drone_id text);
    INSERT INTO drones (id,model_id,station_id,battery_pct,status)
    VALUES ('uav-03','model-q1','station-01',85,'BUSY'), ('uav-02','model-q1','station-01',35,'AVAILABLE');
    INSERT INTO missions VALUES ('uav-03')`);
  const fleet=async()=> (await db.query('SELECT id,status,battery_pct FROM pg_temp.drones ORDER BY id')).rows;
  const initial=await fleet();
  assert.equal((await db.query(sql)).rowCount,0);
  assert.deepEqual(await fleet(),initial);
  await db.query('DELETE FROM pg_temp.missions');
  assert.equal((await db.query(sql)).rowCount,1);
  assert.deepEqual(await fleet(),[initial[0],{...initial[1],status:'MAINTENANCE'}]);
  assert.equal((await db.query(sql)).rowCount,0);
 }finally{
  await db.query('ROLLBACK');
  db.release();
 }
});
