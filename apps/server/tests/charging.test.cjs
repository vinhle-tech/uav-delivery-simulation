"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { batteryAt } = require("../src/services/charging.service");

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
