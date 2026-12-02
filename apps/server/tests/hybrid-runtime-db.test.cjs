"use strict";

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { setTimeout: sleep } = require("node:timers/promises");
const { pool, assertTestDb } = require("../src/db");
const { createUnifiedRuntime } = require("../src/simulation/unified-runtime");
const { loadCore } = require("../src/simulation/mission-config");
const { createChargingStore } = require("../src/repositories/charging.repository");
const { createChargingService } = require("../src/services/charging.service");
const { createMission } = require("../src/services/business.service");

const isolated = /^uav_delivery_charging_isolated_/.test(process.env.STATION_CHARGING_TEST_DATABASE || "");
after(() => pool.end());
test("two software UAVs preserve independent engines and both interrupt safely on restart", { skip: !isolated }, async () => {
  await assertTestDb();
  assert.match((await pool.query("SELECT current_database() AS name")).rows[0].name, /^uav_delivery_charging_isolated_/);
  const actor = "user-01";
  const core = await loadCore();
  const make = () => createUnifiedRuntime({ pool, core, realtime: { emit() {} } });
  let runtime = make();
  let now = Date.now();
  const charging = createChargingService({ store: createChargingStore(pool), clock: () => new Date(now) });
  const provision = { stationId: "station-01", confirmSimulatedPlacement: true };
  assert.equal((await charging.status("uav-03")).can_start, false);
  await assert.rejects(charging.commissionSoftware("uav-03", {...provision, stationId: "wrong"}, actor),
    e => e.code === "COMMISSIONING_NOT_ALLOWED");
  assert.equal((await charging.commissionSoftware("uav-03", provision, actor)).replayed, false);
  assert.equal((await charging.commissionSoftware("uav-03", provision, actor)).replayed, true);
  await pool.query(`INSERT INTO drone_events(drone_id,event_type) VALUES('uav-03','SOFTWARE_COMMISSIONING_REVERTED')`);
  await assert.rejects(createMission({ droneId: "uav-03", orderId: "ord-001" }),
    e => e.code === "DRONE_NOT_COMMISSIONED");
  await pool.query("UPDATE drones SET status='MAINTENANCE' WHERE id='uav-03'");
  assert.equal((await charging.status("uav-03")).dock_verified, false);
  assert.equal((await charging.commissionSoftware("uav-03", provision, actor)).replayed, false);
  const fleet = ["uav-02", "uav-03"];
  const sessions = await Promise.all(fleet.map(id => charging.start(id, { sessionId: randomUUID() }, actor)));
  now += 10 * 60_000;
  await Promise.all(sessions.map(({ session }) => charging.tick(session)));
  assert.equal((await charging.status("uav-03")).battery_pct, 100);
  async function assign(droneId) {
    const orderId = "hybrid-" + randomUUID();
    await pool.query("INSERT INTO orders(id,delivery_point_id,weight_kg) VALUES($1,'point-a',0.8)", [orderId]);
    return createMission({ droneId, orderId });
  }
  const [a, b] = await Promise.all(fleet.map(assign));
  const command = async (m, command) => runtime.command(m.id, {
    commandId: randomUUID(), expectedRevision: (await runtime.read(m.id)).revision, command,
  }, actor);
  async function until(check) {
    for (let i = 0; i < 80; i++) {
      if (await check()) return;
      await sleep(100);
    }
    throw new Error("Expected scheduler progress");
  }
  try {
    await Promise.all([command(a, "START"), command(b, "START")]);
    runtime.start();
    await until(async () => (await runtime.read(a.id)).snapshot.flightState === "EN_ROUTE" &&
      (await runtime.read(b.id)).snapshot.flightState === "EN_ROUTE");
    await command(a, "PAUSE");
    const position = (await runtime.read(a.id)).snapshot.position;
    const otherTime = (await runtime.read(b.id)).snapshot.simTimeSec;
    await until(async () => (await runtime.read(b.id)).snapshot.simTimeSec > otherTime + 2);
    assert.deepEqual((await runtime.read(a.id)).snapshot.position, position);
    await assert.rejects(command(b, "UNLOCK"), e => e.code === "INVALID_COMMAND");
    await command(a, "RESUME");
    await runtime.stop();
    runtime = make();
    assert.equal(await runtime.recover(), 2);
    assert.equal(await runtime.recover(), 0);
    for (const m of [a, b]) {
      const state = await runtime.read(m.id);
      assert.equal(state.execution_status, "INTERRUPTED");
      assert.equal(state.fault_code, "BACKEND_RESTART");
      assert.equal(state.snapshot.droneId, m.drone_id);
    }
  } finally {
    await runtime.stop();
  }
});
