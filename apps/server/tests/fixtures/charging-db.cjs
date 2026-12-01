"use strict";

// Explicit test-only preload. It leaves the production database guard and config file intact.
const database = process.env.STATION_CHARGING_TEST_DATABASE;
if (!/^uav_delivery_charging_isolated_[a-z0-9_]+$/.test(database || "")) {
  throw new Error("Set STATION_CHARGING_TEST_DATABASE to an isolated charging test database");
}
const { Pool } = require("pg");
const config = require("../../src/config/env");
const pool = new Pool({
  host: config.host, port: config.pgPort, database, user: config.user, password: config.password,
});
const databaseModule = require.resolve("../../src/db");
require(databaseModule);
async function assertTestDb(client = pool) {
  const { rows } = await client.query("SELECT current_database() AS name");
  if (rows[0].name !== database) throw new Error("Unexpected isolated database");
}
require.cache[databaseModule].exports = { pool, assertTestDb };
config.database = database;
