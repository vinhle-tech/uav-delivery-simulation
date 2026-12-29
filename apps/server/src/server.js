const config=require('./config/env');
const express=require('express');
const http=require('node:http');
const {Server}=require('socket.io');
const {pool,assertTestDb,assertDatabase}=require('./db');
const {origins,cors,errorHandler,fail}=require('./middlewares/http');
const app=express();
app.disable('x-powered-by');
app.use(cors);app.use(express.json({limit:'100kb'}));
const server=http.createServer(app);
let ready=false, stopping=false, transport, runtime, chargingScheduler, owner;
const isReady=()=>ready&&!stopping&&(!config.production||owner?.active());
app.get('/live',(_req,res)=>res.json({ok:true}));
app.get(['/health','/ready'],async(_req,res)=>{
 if(!isReady())return res.status(503).json({ok:false});
 try {
  await pool.query('SELECT 1');
  const ok=!!isReady();
  res.status(ok?200:503).json({ok,database:true,databaseName:config.database,
   mqtt:{enabled:config.mqttEnabled,ready:transport?.hardware.status().brokerReady??false}});
 } catch {res.status(503).json({ok:false,database:false});}
});
app.use('/api',(_req,res,next)=>isReady()?next():fail(res,503,'BACKEND_NOT_READY','Backend chưa sẵn sàng.'));
const io=new Server(server,{cors:{origin:[...origins]},allowRequest:(req,done)=>done(null,!!isReady()&&(!req.headers.origin||origins.has(req.headers.origin)))});
const authRoutes=require('./routes/auth.routes');
const {createAuthMiddleware}=require('./middlewares/auth');
const {createProtectedSocket}=require('./middlewares/socket-auth');
const {authenticate,authorizeRoles}=createAuthMiddleware(authRoutes.service);
const realtime=createProtectedSocket(io,authRoutes.service);
authRoutes(app);
// Default deny for every /api route registered below, including late MQTT routes.
app.use('/api',authenticate,authorizeRoles('ADMIN','OPERATOR'));
app.use('/api/demo',authorizeRoles('ADMIN'));
const {loadCore}=require('./simulation/mission-config');
const {createUnifiedRuntime,attachUnifiedRoutes}=require('./simulation/unified-runtime');
const {connectHardware}=require('./simulation/hardware-mqtt');
const {createScheduler}=require('./simulation/software-runtime');
const {createChargingStore}=require('./repositories/charging.repository');
const {createChargingService}=require('./services/charging.service');
const {attachChargingRoutes}=require('./routes/charging.routes');
const {acquireRuntimeOwner}=require('./simulation/runtime-owner');
realtime.on('connection',socket=>socket.emit('server:hello',{message:'Connected to UAV API demo',demoOnly:true}));
async function start(){
 await (config.production?assertDatabase:assertTestDb)();
 const core=await loadCore();
 if(stopping)return;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(config.port,config.bind,()=>{server.removeListener('error',reject);resolve();});});
 if(stopping)return;
 if(config.production)owner=await acquireRuntimeOwner(pool,()=>void shutdown(1,true));
 if(stopping){owner?.release();return;}
 const chargingStore=createChargingStore(pool);
 const chargingAvailable=await chargingStore.available();
 if(config.production&&!chargingAvailable)throw new Error('Charging schema is required');
 if(stopping)return;
 transport=config.mqttEnabled?connectHardware(realtime,{owner}):null;
 runtime=createUnifiedRuntime({pool,core,realtime,hardware:transport?.hardware});
 const recovered=await runtime.recover();
 if(stopping)return;
 const charging=chargingAvailable?createChargingService({
  store:chargingStore,hardware:transport?.hardware,
  rate:Number(process.env.STATION_CHARGE_PCT_PER_MINUTE??10),
 }):null;
 chargingScheduler=charging&&createScheduler({
  activeIds:chargingStore.activeIds,tick:id=>charging.tick(id),intervalMs:1000,
  onError:e=>console.error('[CHARGING TICK]',e.code||e.name),
 });
 attachUnifiedRoutes(app,runtime);
 attachChargingRoutes(app,charging);
 require('./routes/business.routes')(app,realtime,runtime,{demo:!config.production});
 runtime.start();
 chargingScheduler?.start();
 app.use((req,res)=>fail(res,404,'NOT_FOUND','Endpoint không tồn tại'));
 app.use(errorHandler);
 ready=true;
 console.log(`[MISSION RUNTIME] hybrid READY | recovered=${recovered} | MQTT=${config.mqttEnabled?'enabled':'disabled'}`);
 console.log(`[PHASE3 SERVER] http://${config.bind}:${config.port} | DB=${config.database} | MQTT=${config.mqttEnabled?'ENABLED':'DISABLED'}`);
}
async function shutdown(code=0,ownerLost=false){
 if(ownerLost)void transport?.close({safeStop:false});
 if(stopping)return;
 stopping=true;
 ready=false;
 process.exitCode=code;
 const deadline=setTimeout(()=>process.exit(code||1),15000);
 deadline.unref();
 try{
  // Close incoming connections and drain work before giving up the runtime lock.
  const httpClosed=new Promise(resolve=>io.close(resolve));
  await Promise.allSettled([runtime?.stop(),chargingScheduler?.stop(),httpClosed]);
  await transport?.close({safeStop:!ownerLost});
 } finally {
  owner?.release();
  await pool.end();
  clearTimeout(deadline);
 }
}
process.once('SIGTERM',()=>void shutdown());
process.once('SIGINT',()=>void shutdown());
start().catch(e=>{console.error('[START FAILED]',e.code||e.name);void shutdown(1);});
