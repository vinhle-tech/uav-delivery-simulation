"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildMissionConfig, loadCore } = require("../src/simulation/mission-config");

const points = [
  ["point-a", 21.0300, 105.8600, 625],
  ["point-b", 21.0307, 105.8558, 296],
  ["point-c", 21.0260, 105.8550, 290],
  ["point-d", 21.0290, 105.8500, 439],
  ["point-e", 21.0258, 105.8495, 573],
];

for (const [id, latitude, longitude, distance] of points) {
  test(id + " preflight, handover and return use the requested coordinates", async () => {
    const core = await loadCore();
    const row = {
      mission_id: "mission-" + id, order_id: "order-" + id, drone_id: "uav-02",
      station_id: "station-01", drone_station_id: "station-01",
      mission_status: "READY", order_status: "ASSIGNED", drone_status: "RESERVED",
      has_execution: false, has_waypoints: false, home_lat: 21.0285, home_lon: 105.8542,
      delivery_lat: latitude, delivery_lon: longitude,
      cruise_speed_mps: 6, max_payload_kg: 1.5, weight_kg: 0.8, battery_pct: 85,
    };
    const { config, route, preflight } = buildMissionConfig(row, core);
    assert.deepEqual(config.delivery, { lat: latitude, lon: longitude, altitudeM: 12 });
    assert.equal(Math.round(route.oneWayDistanceM), distance);
    assert.ok(route.requiredBatteryPct > route.estimatedEnergyPct);
    assert.equal(preflight.ok, true);
    assert.equal(buildMissionConfig({ ...row, battery_pct: 35 }, core).preflight.ok, false);
    const engine = new core.SimulationEngine(config);
    assert.equal(engine.command("START").ok, true);
    let confirmed = false;
    for (let i = 0; i < 350 && engine.snapshot().flightState !== "COMPLETED"; i++) {
      engine.tick(1);
      const state = engine.snapshot();
      if (state.flightState === "WAITING_FOR_HANDOVER") {
        assert.deepEqual(state.position, config.delivery);
        assert.equal(engine.command("CONFIRM_HANDOVER", { success: true }).ok, true);
        confirmed = true;
      }
    }
    assert.equal(confirmed, true);
    const end = engine.snapshot();
    assert.equal(end.flightState, "COMPLETED");
    assert.equal(end.orderStatus, "DELIVERED");
    assert.deepEqual(end.position, config.home);
  });
}
