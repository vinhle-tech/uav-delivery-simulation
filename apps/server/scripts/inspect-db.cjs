"use strict";

const { HARDWARE_DRONE, SOFTWARE_DRONES } = require("../src/simulation/runtime-fleet");
const chargingDroneIds = [HARDWARE_DRONE, ...SOFTWARE_DRONES].map(id => "'" + id + "'").join(",");

const queries = {
  connection: `SELECT current_database() AS database,
    current_setting('server_version') AS server_version,
    current_setting('transaction_read_only') AS read_only`,
  tables: `SELECT table_schema, table_name FROM information_schema.tables
    WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')
    ORDER BY table_schema, table_name`,
  columns: `SELECT table_schema, table_name, column_name, data_type, is_nullable
    FROM information_schema.columns
    WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
    ORDER BY table_schema, table_name, ordinal_position`,
  constraints: `SELECT n.nspname AS schema, t.relname AS table_name,
    c.conname AS name, pg_get_constraintdef(c.oid) AS definition, c.convalidated AS validated
    FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
    ORDER BY 1, 2, 3`,
  indexes: `SELECT schemaname, tablename, indexname, indexdef FROM pg_indexes
    WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1, 2, 3`,
  drones: `SELECT id, status, battery_pct, station_id, updated_at FROM public.drones ORDER BY id`,
  missions: `SELECT id, status, drone_id, order_id, started_at, finished_at
    FROM public.missions WHERE status NOT IN ('COMPLETED', 'FAILED') ORDER BY id`,
  incidents: `SELECT id, drone_id, mission_id, incident_type, severity, status, created_at
    FROM public.incidents WHERE status = 'OPEN' ORDER BY created_at, id`,
  consistency: `
    WITH unfinished AS (
      SELECT * FROM public.missions WHERE status NOT IN ('COMPLETED', 'FAILED')
    )
    SELECT 'UNEXPECTED_DRONE_OR_ORDER' AS issue, m.id AS entity_id,
      concat_ws(' / ', m.status, d.status, o.status) AS observed
    FROM unfinished m LEFT JOIN public.drones d ON d.id = m.drone_id
    LEFT JOIN public.orders o ON o.id = m.order_id
    WHERE d.status IS DISTINCT FROM CASE
      WHEN m.status = 'READY' THEN 'RESERVED'
      WHEN m.status = 'INTERRUPTED' THEN 'EMERGENCY' ELSE 'BUSY' END
      OR o.status IS NULL OR o.status = 'PENDING'
      OR (m.status = 'READY' AND o.status <> 'ASSIGNED')
    UNION ALL
    SELECT 'DRONE_WITHOUT_UNFINISHED_MISSION', d.id, d.status FROM public.drones d
    WHERE d.status IN ('RESERVED', 'BUSY')
      AND NOT EXISTS (SELECT 1 FROM unfinished m WHERE m.drone_id = d.id)
    UNION ALL
    SELECT 'ORDER_WITHOUT_UNFINISHED_MISSION', o.id, o.status FROM public.orders o
    WHERE o.status IN ('ASSIGNED', 'IN_DELIVERY')
      AND NOT EXISTS (SELECT 1 FROM unfinished m WHERE m.order_id = o.id)
    UNION ALL
    SELECT 'DUPLICATE_UNFINISHED_MISSION_FOR_DRONE', drone_id, count(*)::text
    FROM unfinished GROUP BY drone_id HAVING count(*) > 1
    UNION ALL
    SELECT 'DUPLICATE_UNFINISHED_MISSION_FOR_ORDER', order_id, count(*)::text
    FROM unfinished GROUP BY order_id HAVING count(*) > 1
    UNION ALL
    SELECT 'MISSION_FINISHED_AT_MISMATCH', id, status FROM public.missions
    WHERE (status IN ('COMPLETED', 'FAILED')) <> (finished_at IS NOT NULL)
    UNION ALL
    SELECT 'INCIDENT_MISSION_DRONE_MISMATCH', i.id,
      concat_ws(' / ', i.mission_id, i.drone_id, m.drone_id)
    FROM public.incidents i LEFT JOIN public.missions m ON m.id = i.mission_id
    WHERE i.mission_id IS NOT NULL AND i.drone_id IS DISTINCT FROM m.drone_id
    ORDER BY 1, 2`,
  charging: `
    SELECT 'CHARGING_DRONE_WITHOUT_SESSION' AS issue, d.id AS entity_id, d.status AS observed
    FROM public.drones d WHERE d.status = 'CHARGING' AND NOT EXISTS (
      SELECT 1 FROM public.charging_sessions c WHERE c.drone_id=d.id AND c.status='CHARGING')
    UNION ALL
    SELECT 'CHARGING_SESSION_FLEET_MISMATCH', c.id::text, d.status
    FROM public.charging_sessions c JOIN public.drones d ON d.id=c.drone_id
    WHERE c.status='CHARGING' AND (d.status<>'CHARGING' OR d.station_id<>c.station_id
      OR d.battery_pct<>c.current_battery_pct OR d.id NOT IN (${chargingDroneIds}))
    UNION ALL
    SELECT 'CHARGING_SESSION_MISSION_CONFLICT', c.id::text, m.id
    FROM public.charging_sessions c JOIN public.missions m ON m.drone_id=c.drone_id
    LEFT JOIN public.mission_executions e ON e.mission_id=m.id
    WHERE c.status='CHARGING' AND (m.status IN ('READY','IN_PROGRESS','PAUSED','RETURNING','INTERRUPTED')
      OR e.execution_status='ACTIVE')
    ORDER BY 1, 2`,
  executions: `
    SELECT 'EXECUTION_MISSION_STATUS_MISMATCH' AS issue, e.mission_id AS entity_id,
      concat_ws(' / ', e.execution_status, m.status) AS observed
    FROM public.mission_executions e LEFT JOIN public.missions m ON m.id = e.mission_id
    WHERE NOT COALESCE(CASE WHEN e.execution_status = 'ACTIVE'
      THEN m.status IN ('IN_PROGRESS', 'PAUSED', 'RETURNING')
      ELSE e.execution_status = m.status END, false)
    UNION ALL
    SELECT 'TERMINAL_EXECUTION_WITH_UNSETTLED_ORDER', e.mission_id, o.status
    FROM public.mission_executions e JOIN public.missions m ON m.id = e.mission_id
    LEFT JOIN public.orders o ON o.id = m.order_id
    WHERE e.execution_status IN ('COMPLETED', 'FAILED')
      AND (o.status IS NULL OR o.status NOT IN ('DELIVERED', 'DELIVERY_FAILED'))
    UNION ALL
    SELECT 'FAULT_EXECUTION_WITHOUT_MATCHING_INCIDENT', e.mission_id, e.execution_status
    FROM public.mission_executions e JOIN public.missions m ON m.id = e.mission_id
    WHERE e.execution_status IN ('FAILED', 'INTERRUPTED') AND NOT EXISTS (
      SELECT 1 FROM public.incidents i WHERE i.mission_id = e.mission_id
      AND i.drone_id = m.drone_id AND i.incident_type = COALESCE(e.fault_code, 'FLIGHT_FAILED')
    )
    ORDER BY 1, 2`,
};

async function main() {
  const sections = process.argv.slice(2);
  if (sections.some((section) => !Object.hasOwn(queries, section))) {
    console.error("Usage: node apps/server/scripts/inspect-db.cjs [" +
      Object.keys(queries).join("|") + "] ...");
    process.exitCode = 1;
    return;
  }

  let pool;
  let client;
  let step = "load backend configuration";
  try {
    const db = require("../src/db");
    pool = db.pool;
    step = "connect to PostgreSQL";
    client = await pool.connect();
    step = "start and verify read-only transaction";
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout = '15s'");
    await db.assertTestDb(client);
    const result = { connection: (await client.query(queries.connection)).rows[0] };
    for (const section of sections.length ? new Set(sections) : Object.keys(queries)) {
      if (section === "connection") continue;
      step = "query " + section;
      if (section === "executions" || section === "charging") {
        const tables = section === "executions"
          ? ["public.mission_executions"]
          : ["public.mission_executions", "public.charging_sessions"];
        const { rows } = await client.query("SELECT name FROM unnest($1::text[]) t(name) WHERE to_regclass(name) IS NULL", [tables]);
        if (rows.length) {
          result[section] = { skipped: rows.map(row => row.name).join(", ") + " is missing" };
          continue;
        }
      }
      result[section] = (await client.query(queries[section])).rows;
    }
    step = "close read-only transaction";
    await client.query("ROLLBACK");
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    // Driver messages and connection settings can contain sensitive information.
    console.error("Database inspection failed at " + step + " (" + (error.code || error.name) + ").");
    process.exitCode = 1;
  } finally {
    if (client) client.release(true);
    if (pool) await pool.end();
  }
}

main().catch(() => {
  console.error("Database inspection failed while closing the connection.");
  process.exitCode = 1;
});
