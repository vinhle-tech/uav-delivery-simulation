"use strict";

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { pool, assertTestDb } = require("../src/db");
const { createChargingStore } = require("../src/repositories/charging.repository");
const { createChargingService } = require("../src/services/charging.service");

const isolated = /^uav_delivery_charging_isolated_/.test(process.env.STATION_CHARGING_TEST_DATABASE || "");
after(() => pool.end());
test("hardware charging advances only on safe newer ADC, with independent software progress", { skip: !isolated }, async () => {
  await assertTestDb();
  assert.match((await pool.query("SELECT current_database() AS n")).rows[0].n, /^uav_delivery_charging_isolated_/);
  const store = createChargingStore(pool);
  const hardwareId = "uav-01", softwareId = "uav-02", actor = "user-01";
  let time = Date.now();
  let t = { schemaVersion: 2, deviceId: hardwareId, deviceMode: "IDLE", cargoLock: "LOCKED",
    motorPwm: [0, 0, 0, 0], imuReady: true, bootId: "test-boot-1", seq: 1, batterySimPct: 55 };
  let online = "ONLINE";
  const make = (uptime = 30) => createChargingService({ store, clock: () => new Date(time), uptime: () => uptime,
    hardware: { status: () => ({ brokerReady: true, status: online, telemetry: t }) } });
  let service = make();
  const begin = async (drone, targetBatteryPct) => (await service.start(drone, { sessionId: randomUUID(), targetBatteryPct }, actor)).session;
  const tick = (s, drone_id) => service.tick({ id: s.id, drone_id });
  await assert.rejects(begin(hardwareId, 100), e => e.code === "DOCK_NOT_VERIFIED");
  const pad = await service.initializeHardwareDock(hardwareId, { confirmInitialSimPad: true }, actor);
  assert.equal(pad.replayed, false);
  assert.equal((await service.initializeHardwareDock(hardwareId, { confirmInitialSimPad: true }, actor)).replayed, true);
  const h1 = await begin(hardwareId, 100), sw = await begin(softwareId, 65);
  assert.equal(h1.current_battery_pct, 55);
  assert.equal(h1.estimated_seconds, null);
  time += 120_000;
  assert.equal((await tick(h1, hardwareId)).current_battery_pct, 55);
  assert.equal((await tick(sw, softwareId)).current_battery_pct, 55);
  // A duplicate seq cannot move hardware progress, even if the mocked source changes ADC.
  t = { ...t, batterySimPct: 70 };
  assert.equal((await tick(h1, hardwareId)).revision, 0);
  t = { ...t, seq: 2 };
  assert.equal((await tick(h1, hardwareId)).current_battery_pct, 70);
  const prior = t;
  t = null;
  service = make(2);
  assert.equal((await tick(h1, hardwareId)).status, "CHARGING");
  t = { ...prior, seq: 3, batterySimPct: 78 };
  assert.equal((await tick(h1, hardwareId)).current_battery_pct, 78);
  assert.equal((await service.stop(hardwareId, h1.id, actor)).status, "STOPPED");
  const h2 = await begin(hardwareId, 85);
  t = { ...t, seq: 4, batterySimPct: 90 };
  assert.equal((await tick(h2, hardwareId)).current_battery_pct, 85);
  assert.equal((await service.status(hardwareId)).battery_pct, 90);
  const h3 = await begin(hardwareId, 100);
  online = "STALE";
  assert.equal((await tick(h3, hardwareId)).status, "INTERRUPTED");
  assert.equal((await service.status(hardwareId)).last_fault, "TELEMETRY_STALE");
  assert.equal((await service.status(hardwareId)).status, "EMERGENCY");

  await assert.rejects(service.recoverCharge(hardwareId,h3.id,actor), e => e.code === "CHARGING_RECOVERY_NOT_ALLOWED");
  online = "ONLINE";
  await service.recoverCharge(hardwareId, h3.id, actor);
  const noise = await begin(hardwareId,100);
  const observe = async pct => {
    t = {...t, seq:t.seq+1, batterySimPct:pct};
    return tick(noise,hardwareId);
  };
  for (const pct of [88,85,84,89,90,86]) {
    assert.equal((await observe(pct)).current_battery_pct,90);
    assert.equal((await service.status(hardwareId)).active_session.id,noise.id);
  }
  service = make();
  assert.equal((await tick(noise,hardwareId)).status,"CHARGING");
  assert.equal((await observe(85)).status,"CHARGING");
  assert.equal((await observe(84)).status,"INTERRUPTED");
  const event = (await pool.query("SELECT details FROM drone_events WHERE event_type='CHARGING_INTERRUPTED' AND details->>'sessionId'=$1",[noise.id])).rows[0].details;
  assert.deepEqual([event.reason,event.previousBatteryPct,event.adcBatteryPct,event.seq,event.bootId,event.dropCount],
    ["ADC_DECREASED",90,84,t.seq,t.bootId,3]);
  await service.recoverCharge(hardwareId,noise.id,actor);
  assert.equal((await service.get(hardwareId,noise.id)).status,"INTERRUPTED");
  const full = await begin(hardwareId,100);
  t = {...t, seq:t.seq+1, batterySimPct:100};
  assert.equal((await tick(full,hardwareId)).status,"COMPLETED");
  t = {...t, seq:t.seq+1, batterySimPct:90};
  const disconnected = await begin(hardwareId,100);
  online = "OFFLINE";
  assert.equal((await tick(disconnected,hardwareId)).status,"INTERRUPTED");
  online = "ONLINE";
  await service.recoverCharge(hardwareId,disconnected.id,actor);
  const h4 = await begin(hardwareId, 100);
  t = { ...t, bootId: "test-boot-2", seq: 1, batterySimPct: 100 };
  assert.equal((await tick(h4, hardwareId)).status, "INTERRUPTED");
  const latest = await service.status(hardwareId);
  assert.equal(latest.last_fault, "DEVICE_REBOOTED");
  assert.equal(latest.battery_pct, 90);
  const mission = "recovery-" + randomUUID();
  const order = "order-" + randomUUID();
  const home = { lat: 21.0285, lon: 105.8542, altitudeM: 12 };
  const snapshot = { missionId: mission, droneId: hardwareId, flightState: "EN_ROUTE",
    position: { ...home, altitudeM: 45 } };
  await pool.query("INSERT INTO orders(id,delivery_point_id,weight_kg,status) VALUES($1,'point-a',0.8,'DELIVERY_FAILED')", [order]);
  await pool.query(`INSERT INTO missions(id,order_id,drone_id,station_id,status,started_at,finished_at)
    VALUES($1,$2,'uav-01','station-01','FAILED',now(),now())`, [mission,order]);
  await pool.query(`INSERT INTO mission_executions(mission_id,config,snapshot,revision,execution_status)
    VALUES($1,$2,$3,1,'FAILED')`, [mission,{missionId: mission,home},snapshot]);
  await pool.query("INSERT INTO drone_events(drone_id,mission_id,event_type) VALUES('uav-01',$1,'MANUAL_TEST_RECOVERY')", [mission]);
  await pool.query("UPDATE drones SET status='AVAILABLE' WHERE id=$1", [hardwareId]);
  const recover = { missionId: mission, confirmSimulationRecovery: true };
  t = { ...t, batterySimPct: 65 };
  online = "STALE";
  await assert.rejects(service.recoverDock(hardwareId, recover, actor), e => e.code === "TELEMETRY_STALE");
  online = "ONLINE";
  assert.equal((await service.recoverDock(hardwareId, recover, actor)).replayed, false);
  assert.equal((await service.recoverDock(hardwareId, recover, actor)).replayed, true);
  assert.equal((await service.status(hardwareId)).battery_pct, 90);
  assert.deepEqual((await pool.query("SELECT snapshot FROM mission_executions WHERE mission_id=$1", [mission])).rows[0].snapshot, snapshot);
  t = { ...t, bootId: "test-boot-3" };
  assert.equal((await service.status(hardwareId)).blocked.code, "DOCK_NOT_VERIFIED");
  time += 180_000;
  assert.equal((await tick(sw, softwareId)).status, "COMPLETED");
  assert.deepEqual(await store.activeIds(), []);
});
