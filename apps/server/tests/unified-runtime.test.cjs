'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {attachUnifiedRoutes,createUnifiedRuntime}=require('../src/simulation/unified-runtime');
function routes(runtime){const rows=[];const app={get:(p,f)=>rows.push(['GET',p,f]),post:(p,f)=>rows.push(['POST',p,f]),use:(p,f)=>rows.push(['USE',p,f])};attachUnifiedRoutes(app,runtime);return (m,p)=>rows.find(x=>x[0]===m&&x[1]===p)[2];}
function res(){return {statusCode:200,status(n){this.statusCode=n;return this;},json(o){this.body=o;return this;}};}
test('legacy flight and cargo paths fail closed',()=>{const r=routes({});let a=res();r('POST','/api/missions/:id/:action')({},a);assert.equal(a.statusCode,409);a=res();r('USE','/api/devices')({},a);assert.equal(a.statusCode,409);});
test('authenticated actor is sourced from req.auth',async()=>{let args;const r=routes({command:async(...x)=>{args=x;return {ok:true};}});const a=res();await r('POST','/api/missions/:id/execution/commands')({params:{id:'m'},body:{actorUserId:'fake'},auth:{user:{id:'real'}},is:()=>true},a,e=>{throw e;});assert.equal(args[2],'real');assert.equal(a.statusCode,200);});
test('runtime gate supports both software UAVs independently of MQTT and rejects unknown UAVs',()=>{
 for(const hardware of [undefined,{}]){
  const runtime=createUnifiedRuntime({hardware});
  const assign=routes(runtime)('POST','/api/missions');
  for(const [id,allowed] of [['uav-01',Boolean(hardware)],['uav-02',true],['uav-03',true],['uav-04',false]]){
   const response=res();
   let reachedBusinessRoute=false;
   assign({body:{droneId:id}},response,()=>{reachedBusinessRoute=true;});
   assert.equal(reachedBusinessRoute,allowed,id);
   if(!allowed){
    assert.equal(response.statusCode,409);
    assert.equal(response.body.error.code,'DEVICE_INTEGRATION_REQUIRED');
   }
  }
 }
});
