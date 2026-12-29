"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { batteryAt, createChargingService } = require("../src/services/charging.service");
const { attachChargingRoutes } = require("../src/routes/charging.routes");

test("charging uses elapsed time from a fixed origin and clamps to target", () => {
  const started = new Date("2026-12-01T00:00:00Z");
  const session = { started_at: started, initial_battery_pct: "52.68", current_battery_pct: "52.68",
    target_battery_pct: "100.00", rate_pct_per_minute: "10.00" };
  assert.equal(batteryAt(session, new Date(+started + 600)), 52.78);
  assert.equal(batteryAt({ ...session, current_battery_pct: "62.68" }, new Date(+started + 120_000)), 72.68);
  assert.equal(batteryAt({ ...session, current_battery_pct: "62.68" }, new Date(+started - 1)), 62.68);
  assert.equal(batteryAt(session, new Date(+started + 24 * 3600_000)), 100);
  assert.equal(batteryAt({ ...session, target_battery_pct: "53.00" }, new Date(+started + 600_000)), 53);
});

test("charging POST wraps the created session and returns the same nested ID on replay", async () => {
  const sessionId = "00000000-0000-4000-a000-000000000001";
  const actor = "test-operator";
  let saved, startAudits = 0;
  const store = {
    transaction: work => work({}),
    lockDrone: async () => true,
    context: async () => ({ id: "uav-02", status: "AVAILABLE", battery_pct: 85, initially_docked: true }),
    session: async () => saved,
    active: async () => null,
    insert: async (db, id, drone, target, rate) => {
      assert.equal(saved, undefined);
      saved = { id, drone_id: drone.id, status: "CHARGING", initial_battery_pct: drone.battery_pct,
        current_battery_pct: drone.battery_pct, target_battery_pct: target, rate_pct_per_minute: rate, initiated_by: actor };
      return saved;
    },
    updateDrone: async () => {},
    audit: async () => { startAudits++; },
  };
  const routes = new Map();
  attachChargingRoutes({ get() {}, post: (path, handler) => routes.set(path, handler) },
    createChargingService({ store, clock: () => new Date("2026-12-09T00:00:00Z") }));
  const handler = routes.get("/api/drones/:droneId/charging/sessions");
  async function post() {
    const capture = {};
    const response = {
      status(code) { capture.status = code; return this; },
      json(body) { capture.body = JSON.parse(JSON.stringify(body)); },
    };
    await handler({ params: { droneId: "uav-02" }, body: { sessionId }, auth: { user: { id: actor } },
      is: type => type === "application/json" }, response, error => { throw error; });
    return capture;
  }
  const created = await post();
  assert.equal(created.status, 201);
  assert.deepEqual(Object.keys(created.body).sort(), ["replayed", "session"]);
  assert.equal(created.body.session.id, sessionId);
  assert.equal(created.body.session.status, "CHARGING");
  assert.equal(created.body.replayed, false);
  assert.deepEqual(await post(), { status: 200, body: { session: created.body.session, replayed: true } });
  assert.equal(startAudits, 1);
  const recover = routes.get("/api/drones/:droneId/charging/sessions/:sessionId/recovery");
  await assert.rejects(recover({ auth:{user:{role:"OPERATOR"}} }, {}, error => {throw error;}),
    error => error.status === 403);
});
