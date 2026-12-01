"use strict";

const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createChargingStore } = require("../src/repositories/charging.repository");
const { createChargingService } = require("../src/services/charging.service");
const { createExecutionStore } = require("../src/repositories/mission-execution.repository");
const { MissionOrchestrator } = require("../src/simulation/mission-orchestrator");
const { loadCore } = require("../src/simulation/mission-config");
const { createMission } = require("../src/services/business.service");
const { pool, assertTestDb } = require("../src/db");

const isolated = /^uav_delivery_charging_isolated_/.test(process.env.STATION_CHARGING_TEST_DATABASE || "");
after(() => pool.end());
test("station charging and assignment share PostgreSQL locks and survive restart", { skip: !isolated }, async () => {
  await assertTestDb();
  const dbName = (await pool.query("SELECT current_database() AS name")).rows[0].name;
  assert.match(dbName, /^uav_delivery_charging_isolated_/);
  const db = (sql, args) => pool.query(sql, args);
  const one = async (sql, args) => (await db(sql, args)).rows[0];
  const store = createChargingStore(pool);
  const id = "uav-02";
  const actor = "user-01";
  const mkOrder = async () => {
    const order = "ord-charge-" + randomUUID();
    await db("INSERT INTO orders(id,delivery_point_id,weight_kg) VALUES($1,'point-a',0.8)", [order]);
    return order;
  };
  const fleet = () => one("SELECT status,battery_pct FROM drones WHERE id=$1", [id]);
  const countEvent = async (session, event) => (await one(
    "SELECT count(*)::int AS n FROM drone_events WHERE event_type=$1 AND details->>'sessionId'=$2", [event, session])).n;
  const rejects = (promise, code) => assert.rejects(promise, e => e.code === code);
  let time = Date.now();
  let service = createChargingService({ store, clock: () => new Date(time) });
  assert.equal(await store.available(), true);
  assert.equal((await service.status(id)).can_start, true);
  await rejects(service.start("uav-03", { sessionId: randomUUID() }, actor), "CHARGING_NOT_SUPPORTED");
  await rejects(service.start("uav-01", { sessionId: randomUUID() }, actor), "CHARGING_NOT_SUPPORTED");
  await rejects(service.start(id, { sessionId: randomUUID(), targetBatteryPct: 101 }, actor), "INVALID_CHARGING_REQUEST");
  await rejects(service.start(id, { sessionId: randomUUID(), targetBatteryPct: 35 }, actor), "CHARGING_TARGET_REACHED");
  await db("UPDATE drones SET status='MAINTENANCE' WHERE id=$1", [id]);
  await rejects(service.start(id, { sessionId: randomUUID() }, actor), "DRONE_NOT_AVAILABLE");
  await db("UPDATE drones SET status='AVAILABLE' WHERE id=$1", [id]);

  const otherOrder = await mkOrder();
  const otherMission = await createMission({ orderId: otherOrder, droneId: "uav-01" });
  const otherState = () => one("SELECT to_jsonb(m) AS mission,to_jsonb(d) AS drone FROM missions m JOIN drones d ON d.id=m.drone_id WHERE m.id=$1", [otherMission.id]);
  const otherBefore = await otherState();
  const order = await mkOrder();
  const ids = [randomUUID(), randomUUID()];
  const doubled = await Promise.allSettled(ids.map(sessionId => service.start(id, { sessionId }, actor)));
  const [winner] = doubled.filter(x => x.status === "fulfilled");
  assert.equal(doubled.filter(x => x.status === "fulfilled").length, 1);
  assert.equal(doubled.find(x => x.status === "rejected").reason.code, "CHARGING_ACTIVE");
  const key = winner.value.session.id;
  const replay = await service.start(id, { sessionId: key }, actor);
  assert.equal(replay.replayed, true);
  assert.equal(await countEvent(key, "CHARGING_STARTED"), 1);
  await rejects(service.start(id, { sessionId: key, targetBatteryPct: 90 }, actor), "CHARGING_SESSION_ID_CONFLICT");
  await rejects(createMission({ orderId: order, droneId: id }), "DRONE_BUSY");
  await assert.rejects(db(`INSERT INTO charging_sessions(id,drone_id,station_id,status,initial_battery_pct,current_battery_pct,
    target_battery_pct,rate_pct_per_minute,started_at,updated_at,initiated_by)
    VALUES($1,'uav-02','station-01','CHARGING',35,35,100,10,now(),now(),$2)`, [randomUUID(), actor]), e => e.code === "23505");

  time += 60_000;
  let active = { id: key, drone_id: id };
  assert.equal((await service.tick(active)).current_battery_pct, 45);
  // Reconstruct the service with a different rate to confirm the persisted rate and origin win.
  service = createChargingService({ store: createChargingStore(pool), rate: 99, clock: () => new Date(time) });
  const checkpoint = await service.tick(active);
  assert.equal(checkpoint.current_battery_pct, 45);
  assert.equal(checkpoint.revision, 1);
  time += 120_000;
  const stopped = await service.stop(id, key, actor);
  assert.equal(stopped.status, "STOPPED");
  assert.equal(stopped.current_battery_pct, 65);
  assert.deepEqual(await service.stop(id, key, actor), stopped);
  assert.equal(await countEvent(key, "CHARGING_STOPPED"), 1);
  assert.deepEqual(await fleet(), { status: "AVAILABLE", battery_pct: "65.00" });
  assert.deepEqual(await otherState(), otherBefore);

  const racingId = randomUUID();
  const race = await Promise.allSettled([
    service.start(id, { sessionId: racingId, targetBatteryPct: 80 }, actor),
    createMission({ orderId: order, droneId: id }),
  ]);
  assert.equal(race.filter(x => x.status === "fulfilled").length, 1);
  if (race[0].status === "fulfilled") {
    time += 360_000;
    const completed = await service.tick({ id: racingId, drone_id: id });
    assert.equal(completed.status, "COMPLETED");
    assert.equal(completed.current_battery_pct, 80);
    assert.equal(await countEvent(racingId, "CHARGING_COMPLETED"), 1);
    assert.deepEqual(await service.stop(id, racingId, actor), completed);
  } else {
    assert.equal(race[0].reason.code, "DRONE_HAS_MISSION");
  }
  const mission = race[1].status === "fulfilled" ? race[1].value : await createMission({ orderId: order, droneId: id });
  const heldId = randomUUID();
  await rejects(service.start(id, { sessionId: heldId }, actor), "DRONE_HAS_MISSION");

  // Exercise the independent START guard even for an inconsistent READY + CHARGING fixture.
  await db("UPDATE drones SET status='CHARGING' WHERE id=$1", [id]);
  const orch = new MissionOrchestrator({ store: createExecutionStore(pool), allowSimulation: drone => drone === id, core: await loadCore() });
  await rejects(orch.command(mission.id, { commandId: randomUUID(), actorUserId: actor, expectedRevision: 0, command: "START" }), "DRONE_CHARGING");
  await db("UPDATE drones SET status='BUSY' WHERE id=$1", [id]);
  const home = { lat: 21.0285, lon: 105.8542, altitudeM: 12 };
  const snapshot = { droneId: id, missionId: mission.id, flightState: "EN_ROUTE", speedMps: 6,
    position: { ...home, altitudeM: 45 } };
  await db("UPDATE missions SET status='IN_PROGRESS',started_at=now() WHERE id=$1", [mission.id]);
  await db("INSERT INTO mission_executions(mission_id,config,snapshot,revision,execution_status) VALUES($1,$2,$3,1,'ACTIVE')",
    [mission.id, { home, missionId: mission.id }, snapshot]);
  await rejects(service.start(id, { sessionId: randomUUID() }, actor), "DRONE_HAS_MISSION");
  const recovery = { missionId: mission.id, confirmSimulationRecovery: true };
  await rejects(service.recoverDock(id, recovery, actor), "DRONE_HAS_MISSION");
  await db("UPDATE mission_executions SET execution_status='FAILED',fault_code='FLIGHT_FAILED' WHERE mission_id=$1", [mission.id]);
  await db("UPDATE missions SET status='FAILED',finished_at=now() WHERE id=$1", [mission.id]);
  await db("INSERT INTO incidents(id,drone_id,mission_id,incident_type,severity,status) VALUES($1,$2,$3,'FLIGHT_FAILED','WARNING','RESOLVED')",
    ["inc-" + randomUUID(), id, mission.id]);
  await db("UPDATE orders SET status='DELIVERY_FAILED' WHERE id=$1", [order]);
  await db("UPDATE drones SET status='AVAILABLE' WHERE id=$1", [id]);
  await rejects(service.start(id, { sessionId: randomUUID() }, actor), "DOCK_NOT_VERIFIED");
  await rejects(service.recoverDock(id, recovery, actor), "DOCK_RECOVERY_NOT_ALLOWED");
  await db("INSERT INTO drone_events(drone_id,mission_id,event_type) VALUES($1,$2,'MANUAL_TEST_RECOVERY')", [id, mission.id]);
  const beforeDock = await one("SELECT snapshot FROM mission_executions WHERE mission_id=$1", [mission.id]);
  assert.equal((await service.recoverDock(id, recovery, actor)).replayed, false);
  assert.equal((await service.recoverDock(id, recovery, actor)).replayed, true);
  assert.deepEqual(await one("SELECT snapshot FROM mission_executions WHERE mission_id=$1", [mission.id]), beforeDock);
  assert.equal((await service.status(id)).can_start, true);
  // Fly an actual software Mission to prove the persisted return snapshot unlocks charging.
  const nextOrder = await mkOrder();
  const returned = await createMission({ orderId: nextOrder, droneId: id });
  const command = (type, expectedRevision, extra = {}) => orch.command(returned.id, {
    commandId: randomUUID(), command: type, actorUserId: actor, expectedRevision, ...extra,
  });
  async function flyUntil(state) {
    for (let i = 0; i < 180; i++) {
      const execution = await orch.tick(returned.id, 3);
      if (execution.snapshot.flightState === state) return execution;
      assert.equal(execution.execution_status, "ACTIVE");
    }
    throw Error("Software flight did not reach " + state);
  }
  assert.equal((await command("START", 0)).ok, true);
  const handover = await flyUntil("WAITING_FOR_HANDOVER");
  assert.equal((await command("CONFIRM_HANDOVER", handover.revision, { success: true })).ok, true);
  await flyUntil("COMPLETED");
  await rejects(service.recoverDock(id, recovery, actor), "DOCK_RECOVERY_NOT_ALLOWED");
  assert.equal((await service.status(id)).can_start, true);

  const interruption = randomUUID();
  await service.start(id, { sessionId: interruption }, actor);
  const incident = "inc-" + randomUUID();
  await db("INSERT INTO incidents(id,drone_id,incident_type,severity) VALUES($1,$2,'TEST_INTERLOCK','WARNING')", [incident,id]);
  const beforeInterrupt = await fleet();
  time += 100_000;
  assert.equal((await service.tick({ id: interruption, drone_id: id })).status, "INTERRUPTED");
  assert.deepEqual(await fleet(), { ...beforeInterrupt, status: "EMERGENCY" });
  await rejects(service.start(id, { sessionId: randomUUID() }, actor), "DRONE_HAS_INCIDENT");
  await db("UPDATE incidents SET status='RESOLVED' WHERE id=$1", [incident]);
  await db("UPDATE drones SET status='AVAILABLE' WHERE id=$1", [id]);

  const target = (await service.status(id)).battery_pct + 1;
  const finalId = randomUUID();
  await service.start(id, { sessionId: finalId, targetBatteryPct: target }, actor);
  time += 600_000;
  active = { id: finalId, drone_id: id };
  const after = await service.tick(active);
  assert.equal(after.status, "COMPLETED");
  assert.equal(after.current_battery_pct, target);
  assert.deepEqual(await service.tick(active), after);
  assert.deepEqual(await fleet(), { status: "AVAILABLE", battery_pct: target.toFixed(2) });
  assert.deepEqual(await store.activeIds(), []);
  assert.equal((await service.history(id, 1, 0))[0].id, finalId);
  assert.equal(await countEvent(finalId, "CHARGING_COMPLETED"), 1);
  assert.deepEqual(await otherState(), otherBefore);
});
