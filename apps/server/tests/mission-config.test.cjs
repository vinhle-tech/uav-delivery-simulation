'use strict';
const {test,before}=require('node:test');
const assert=require('node:assert/strict');
const {buildMissionConfig,loadCore,loadMissionConfig}=require('../src/simulation/mission-config');
let core;before(async()=>{core=await loadCore();});
const row=()=>({mission_id:'mis-test',mission_status:'READY',mission_version:0,order_id:'ord-test',drone_id:'uav-01',station_id:'station-01',drone_station_id:'station-01',order_status:'ASSIGNED',drone_status:'RESERVED',weight_kg:'0.80',battery_pct:'90.00',max_payload_kg:'1.50',cruise_speed_mps:'6.00',home_lat:21.0285,home_lon:105.8542,delivery_lat:21.03,delivery_lon:105.86,has_waypoints:false,has_execution:false});
const build=(patch={})=>buildMissionConfig({...row(),...patch},core);
test('IDs, coordinates and PG numeric mapping; generated midpoint',()=>{
 const r=build(), c=r.config;
 assert.equal(c.missionId,'mis-test');assert.equal(c.orderId,'ord-test');assert.equal(c.droneId,'uav-01');assert.equal(c.payloadKg,0.8);assert.equal(c.batteryPct,90);assert.equal(c.params.speedMps,6);assert.equal(c.droneStatus,'AVAILABLE');assert.equal(c.home.lat,21.0285);assert.equal(c.delivery.lon,105.86);assert.equal(c.waypoints.length,1);assert.ok(Math.abs(c.waypoints[0].position.lat-21.02925)<1e-10);assert.equal(r.preflight.ok,true);assert.ok(r.route.requiredBatteryPct>30);
 const e=new core.SimulationEngine(c);assert.equal(e.snapshot().flightState,'IDLE');assert.equal(e.command('START').ok,true);
});
test('model speed and payload cap from database; core cap retained',()=>{assert.equal(build({cruise_speed_mps:'7',max_payload_kg:'1.2'}).config.params.speedMps,7);assert.equal(build({max_payload_kg:'1.2'}).config.params.maxPayloadKg,1.2);assert.equal(build({max_payload_kg:'9'}).config.params.maxPayloadKg,1.5);});
test('low battery rejected by actual core',()=>{assert.equal(build({battery_pct:'35'}).preflight.ok,false);});
test('overweight rejected by actual core',()=>{assert.equal(build({weight_kg:'1.6'}).preflight.ok,false);assert.equal(build({max_payload_kg:'0.5'}).preflight.ok,false);});
test('out of radius rejected by actual core',()=>{assert.equal(build({delivery_lat:22}).preflight.ok,false);});
test('invalid inputs fail closed',()=>{for(const patch of [{battery_pct:null},{weight_kg:'NaN'},{home_lat:91},{cruise_speed_mps:0},{delivery_lon:''},{max_payload_kg:-1}])assert.throws(()=>build(patch),e=>e.code==='INVALID_CONFIG');});
test('invalid business state, station, existing execution and custom route rejected',()=>{for(const [patch,code] of [[{mission_status:'COMPLETED'},'INVALID_STATE'],[{order_status:'DELIVERED'},'INVALID_STATE'],[{drone_status:'BUSY'},'INVALID_STATE'],[{drone_station_id:'other'},'STATION_MISMATCH'],[{has_execution:true},'EXECUTION_EXISTS'],[{has_waypoints:true},'CUSTOM_ROUTE_UNSUPPORTED']])assert.throws(()=>build(patch),e=>e.code===code);});
test('repository uses parameterized read and handles missing mission',async()=>{let calls=0;const db={query:async(sql,args)=>{calls++;assert.match(sql,/WHERE m.id=\$1/);assert.deepEqual(args,['mis-test']);return {rows:calls===1?[row()]:[]};}};assert.equal((await loadMissionConfig(db,'mis-test',core)).config.missionId,'mis-test');await assert.rejects(loadMissionConfig(db,'mis-test',core),e=>e.code==='MISSION_NOT_FOUND');});
