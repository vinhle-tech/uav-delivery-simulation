const fs=require('node:fs');const path=require('node:path');const {createHash}=require('node:crypto');
const {pool,assertTestDb,assertDatabase}=require('../src/db');
const {production}=require('../src/config/env');
const root=path.resolve(__dirname,'../../..','database');
const files=['migrations/001_baseline.sql','seeds/001_demo.sql','migrations/002_auth.sql','migrations/003_mission_execution.sql'];
const localSteps=[
 ...files.map(name=>({name})),
 {name:'seeds/002_runtime_demo.sql',freshOnly:true},
 {name:'migrations/004_station_charging.sql'},
 {name:'seeds/003_charging_demo.sql',freshOnly:true},
 {name:'seeds/004_delivery_points.sql'},
];
const steps=production?[
 ...['001_baseline','002_auth','003_mission_execution','004_station_charging'].map(name=>({name:'migrations/'+name+'.sql'})),
 {name:'seeds/production/001_catalog.sql'},
 {name:'seeds/004_delivery_points.sql'},
]:localSteps;
(async()=>{const db=await pool.connect();try{
 await (production?assertDatabase:assertTestDb)(db);
 await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(730031)');
 const exists=await db.query("SELECT to_regclass('public.schema_migrations') AS ledger");
 if(!exists.rows[0].ledger){const r=await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public'");if(r.rowCount)throw Error('New empty test database required for baseline; existing tables left untouched');}
 await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, sha256 TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
 const fresh=!exists.rows[0].ledger;
 if(production){
  const entries=await db.query('SELECT name FROM schema_migrations');
  if(entries.rows.some(row=>!steps.some(step=>step.name===row.name)))
   throw Error('Unexpected migration in cloud ledger');
  if(!fresh&&!entries.rows.some(row=>row.name==='seeds/production/001_catalog.sql'))
   throw Error('Existing database has no production bootstrap marker');
 }
 for(const {name,freshOnly} of steps){
  const r=await db.query('SELECT sha256 FROM schema_migrations WHERE name=$1',[name]);
  if(freshOnly&&!fresh&&!r.rowCount)continue;
  const sql=fs.readFileSync(path.join(root,name),'utf8').replace(/\r\n/g,'\n');
  const sha=createHash('sha256').update(sql).digest('hex');
  if(r.rowCount){if(r.rows[0].sha256!==sha)throw Error('Checksum mismatch: '+name);console.log('SKIP '+name);continue;}
  await db.query(sql);await db.query('INSERT INTO schema_migrations(name,sha256) VALUES($1,$2)',[name,sha]);console.log('APPLY '+name);
 }
 await db.query('COMMIT');console.log('MIGRATION PASS');
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}})().catch(e=>{console.error('MIGRATION FAIL:',e.message);process.exitCode=1;}).finally(()=>pool.end());
