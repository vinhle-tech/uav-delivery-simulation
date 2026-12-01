"use strict";
const { loadMissionConfigRow } = require("../repositories/flight.repository");
class MissionConfigError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "MissionConfigError";
    this.code = code;
  }
}
function requireValue(ok, code, message) {
  if (!ok) throw new MissionConfigError(code, message);
}
function number(value, name, min, max, exclusiveMin = false) {
  const n =
    typeof value === "number" ||
    (typeof value === "string" && value.trim() !== "")
      ? Number(value)
      : NaN;
  requireValue(
    Number.isFinite(n) && (exclusiveMin ? n > min : n >= min) && n <= max,
    "INVALID_CONFIG",
    `Invalid ${name}`,
  );
  return n;
}
function buildMissionConfig(row, core) {
  requireValue(row, "MISSION_NOT_FOUND", "Mission not found");
  for (const key of [
    "mission_id",
    "order_id",
    "drone_id",
    "station_id",
    "drone_station_id",
  ]) {
    requireValue(
      typeof row[key] === "string" && row[key].trim(),
      "INVALID_CONFIG",
      `Missing ${key}`,
    );
  }
  requireValue(
    row.mission_status === "READY" &&
      row.order_status === "ASSIGNED" &&
      row.drone_status === "RESERVED",
    "INVALID_STATE",
    "Mission must be READY, order ASSIGNED, drone RESERVED",
  );
  requireValue(
    row.station_id === row.drone_station_id,
    "STATION_MISMATCH",
    "Mission and drone station differ",
  );
  requireValue(
    row.has_execution === false,
    "EXECUTION_EXISTS",
    "Mission already has execution, use persisted config",
  );
  requireValue(
    row.has_waypoints === false,
    "CUSTOM_ROUTE_UNSUPPORTED",
    "Stored x_m/y_m waypoints need a defined coordinate frame; not silently replaced",
  );
  const p = core.DEFAULT_PARAMS;
  const home = {
    lat: number(row.home_lat, "home latitude", -90, 90),
    lon: number(row.home_lon, "home longitude", -180, 180),
    altitudeM: 12,
  };
  const delivery = {
    lat: number(row.delivery_lat, "delivery latitude", -90, 90),
    lon: number(row.delivery_lon, "delivery longitude", -180, 180),
    altitudeM: 12,
  };
  // Short routes only. Wrap across the antimeridian if needed.
  const delta = ((delivery.lon - home.lon + 540) % 360) - 180;
  const midLon = ((home.lon + delta / 2 + 540) % 360) - 180;
  const params = {
    ...p,
    speedMps: number(row.cruise_speed_mps, "cruise speed", 0, Infinity, true),
    maxPayloadKg: Math.min(
      p.maxPayloadKg,
      number(row.max_payload_kg, "model payload limit", 0, Infinity, true),
    ),
  };
  const config = {
    missionId: row.mission_id,
    orderId: row.order_id,
    droneId: row.drone_id,
    home,
    delivery,
    waypoints: [
      {
        id: `${row.mission_id}-mid`,
        position: {
          lat: (home.lat + delivery.lat) / 2,
          lon: midLon,
          altitudeM: params.cruiseAltitudeM,
        },
      },
    ],
    payloadKg: number(row.weight_kg, "payload", 0, Infinity, true),
    batteryPct: number(row.battery_pct, "battery", 0, 100),
    // RESERVED in DB means reserved for THIS mission; core only accepts AVAILABLE for START.
    droneStatus: "AVAILABLE",
    params,
  };
  const oneWayDistanceM = core.routeDistanceM([
    home,
    ...config.waypoints.map((w) => w.position),
    delivery,
  ]);
  const estimatedEnergyPct = core.estimateMissionEnergyPct(config, params);
  // START on disposable engine runs the full core validation; no tick, MQTT or persistence.
  const probe = new core.SimulationEngine(config);
  const result = probe.command("START");
  return {
    config,
    missionVersion: row.mission_version,
    route: {
      oneWayDistanceM,
      estimatedEnergyPct,
      requiredBatteryPct: estimatedEnergyPct + params.batteryReservePct,
    },
    preflight: { ok: result.ok, reason: result.reason ?? null },
  };
}
async function loadCore() {
  return import("../../../../packages/simulation-core/dist/src/index.js");
}
async function loadMissionConfig(db, missionId, core) {
  return buildMissionConfig(
    await loadMissionConfigRow(db, missionId),
    core || (await loadCore()),
  );
}
module.exports = {
  MissionConfigError,
  buildMissionConfig,
  loadMissionConfig,
  loadCore,
};
