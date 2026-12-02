// Authenticated local educational server; do not expose publicly.
const config=require('./config/env');
const express=require('express');
const http=require('node:http');
const {Server}=require('socket.io');
const {pool,assertTestDb}=require('./db');
const {origins,cors,errorHandler,fail}=require('./middlewares/http');
const app=express();
app.use(cors);app.use(express.json({limit:'100kb'}));
const server=http.createServer(app);
const io=new Server(server,{cors:{origin:[...origins]},allowRequest:(req,done)=>done(null,!req.headers.origin||origins.has(req.headers.origin))});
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
let transport;
realtime.on('connection',socket=>socket.emit('server:hello',{message:'Connected to UAV API demo',demoOnly:true}));
async function start(){
 await assertTestDb();
 const core=await loadCore();
 // Start only after the port is acquired. Never connect two bridges to same UAV.
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(config.port,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});
 transport=config.mqttEnabled?connectHardware(realtime):null;
 const runtime=createUnifiedRuntime({pool,core,realtime,hardware:transport?.hardware});
 const recovered=await runtime.recover();
 const chargingStore=createChargingStore(pool);
 const charging=await chargingStore.available()?createChargingService({
  store:chargingStore,hardware:transport?.hardware,
  rate:Number(process.env.STATION_CHARGE_PCT_PER_MINUTE??10),
 }):null;
 const chargingScheduler=charging&&createScheduler({
  activeIds:chargingStore.activeIds,tick:id=>charging.tick(id),intervalMs:1000,
  onError:e=>console.error('[CHARGING TICK]',e.code||e.name),
 });
 attachUnifiedRoutes(app,runtime);
 attachChargingRoutes(app,charging);
 require('./routes/business.routes')(app,realtime,runtime);
 runtime.start();
 chargingScheduler?.start();
 console.log(`[MISSION RUNTIME] hybrid READY | recovered=${recovered} | MQTT=${config.mqttEnabled?'enabled':'disabled'}`);
 app.use((req,res)=>fail(res,404,'NOT_FOUND','Endpoint không tồn tại'));
 app.use(errorHandler);
 console.log(`[PHASE3 SERVER] http://127.0.0.1:${config.port} | DB=${config.database} | MQTT=${config.mqttEnabled?'ENABLED':'DISABLED'}`);
}
start().catch(async e=>{console.error('[START FAILED]',e.code||e.message);transport?.close();server.close();io.close();await pool.end();process.exitCode=1;});
