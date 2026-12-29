const {Pool}=require('pg');
const c=require('./config/env');
const pool=new Pool(c.production
 ? {connectionString:c.connectionString,ssl:c.ssl,connectionTimeoutMillis:5000,query_timeout:10000,statement_timeout:9000}
 : {host:c.host,port:c.pgPort,database:c.database,user:c.user,password:c.password});
pool.on('error', e=>console.error('PostgreSQL pool idle error:',e.code||'UNKNOWN'));
async function assertDatabase(client=pool){
 const r=await client.query(c.production
  ? "SELECT current_database() AS name, EXISTS(SELECT 1 FROM pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl) AS tls"
  : 'SELECT current_database() AS name');
 if(r.rows[0].name!==c.database) throw new Error('Unexpected database; aborted');
 if(c.production&&!r.rows[0].tls) throw new Error('Verified PostgreSQL TLS required');
}
async function assertTestDb(client=pool){
 if(c.production) throw new Error('Local-only database operation');
 await assertDatabase(client);
}
module.exports={pool,assertTestDb,assertDatabase};
