"use strict";

const loopback = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const approvedRailway = {
  project: "480ad680-787c-45fa-a2fe-7d635aab77bc",
  environment: "48473b5e-2503-48ee-9db7-a60af845145d",
  host: "postgres.railway.internal",
};
function port(value, fallback) {
  const number = Number(value ?? fallback);
  if (!Number.isInteger(number) || number < 1 || number > 65535) throw new Error("Invalid port");
  return number;
}

function loadProfile(env) {
  const mode = env.NODE_ENV || "development";
  if (!["development", "test", "production"].includes(mode)) throw new Error("Invalid NODE_ENV");
  const production = mode === "production";
  const config = { mode, production, port: port(env.PORT, 3000), bind: production ? "0.0.0.0" : "127.0.0.1",
    mqttEnabled: env.MQTT_ENABLED === "true" };
  if (!production) {
    const host = env.PGHOST || "127.0.0.1";
    if (!loopback.has(host) || host === "[::1]" || env.PGDATABASE !== "uav_delivery_phase3_test")
      throw new Error("Local mode requires loopback and PGDATABASE=uav_delivery_phase3_test");
    if (!env.PGPASSWORD) throw new Error("Set PGPASSWORD in apps/server/.env");
    return { ...config, host, pgPort: port(env.PGPORT, 5432), database: env.PGDATABASE,
      user: env.PGUSER || "postgres", password: env.PGPASSWORD };
  }
  const database = env.EXPECTED_DB_NAME;
  if (database !== "railway" && !/^uav_delivery_(prod|staging)(_[a-z0-9]+)*$/.test(database || ""))
    throw new Error("Set EXPECTED_DB_NAME to a dedicated cloud database");
  let url;
  try { url = new URL(env.DATABASE_URL); }
  catch { throw new Error("DATABASE_URL is invalid"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || loopback.has(url.hostname) ||
      url.pathname !== "/" + database || !url.username || !url.password || url.hash || url.search)
    throw new Error("DATABASE_URL must target the expected cloud database and omit query parameters");
  if (database === "railway" && (
    env.RAILWAY_PROJECT_ID !== approvedRailway.project ||
    env.RAILWAY_ENVIRONMENT_ID !== approvedRailway.environment ||
    url.hostname !== approvedRailway.host || (url.port && url.port !== "5432") ||
    !env.DATABASE_SSL_CA?.includes("-----BEGIN CERTIFICATE-----")
  )) throw new Error("Database railway requires the approved Railway environment, private endpoint and CA");
  return { ...config, database, connectionString: url.href,
    ssl: { rejectUnauthorized: true, ...(env.DATABASE_SSL_CA && { ca: env.DATABASE_SSL_CA }) } };
}

module.exports = { loadProfile };
