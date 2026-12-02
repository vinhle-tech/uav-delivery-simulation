"use strict";

const { pool, assertTestDb } = require("../src/db");
const { runtimeKind } = require("../src/simulation/runtime-fleet");

const unfinished = ["READY", "IN_PROGRESS", "PAUSED", "RETURNING", "INTERRUPTED"];
const allowedOrders = ["ASSIGNED", "IN_DELIVERY", "DELIVERY_FAILED", "DELIVERED"];

async function inspect(db, id, apply) {
  const { rows: [row] } = await db.query(
    `SELECT m.id, m.drone_id, m.order_id, m.status AS mission, m.version,
      m.started_at, m.finished_at, e.execution_status AS execution, e.revision,
      e.fault_code, o.status AS order_status, d.status AS drone, d.battery_pct
      FROM missions m JOIN mission_executions e ON e.mission_id=m.id
      JOIN orders o ON o.id=m.order_id JOIN drones d ON d.id=m.drone_id
      WHERE m.id=$1 ${apply ? "FOR UPDATE OF m, e, o, d" : ""}`, [id],
  );
  if (!row || !runtimeKind(row.drone_id) ||
      row.mission !== "INTERRUPTED" || row.execution !== "INTERRUPTED" ||
      row.drone !== "EMERGENCY" || row.finished_at || !row.fault_code ||
      !allowedOrders.includes(row.order_status)) {
    throw new Error(`Mission ${id} does not match the recovery preconditions`);
  }
  const { rows: [receipts] } = await db.query(
    `SELECT count(*)::int AS count, bool_and(actor_user_id ~ '^user-sit-[a-f0-9]{8}$') AS sit_only
      FROM mission_commands WHERE mission_id=$1`, [id],
  );
  if (!receipts.sit_only || receipts.count === 0) {
    throw new Error(`Mission ${id} lacks a matching SIT command history`);
  }
  const { rowCount: competing } = await db.query(
    "SELECT 1 FROM missions WHERE id<>$1 AND (drone_id=$2 OR order_id=$3) AND status=ANY($4)",
    [id, row.drone_id, row.order_id, unfinished],
  );
  if (competing) throw new Error(`Mission ${id} shares a reserved drone or order`);
  const { rows: incidents } = await db.query(
    `SELECT id, mission_id, incident_type FROM incidents WHERE drone_id=$1 AND status='OPEN'
      ORDER BY id ${apply ? "FOR UPDATE" : ""}`, [row.drone_id],
  );
  if (incidents.length !== 1 || incidents[0].mission_id !== id ||
      incidents[0].incident_type !== row.fault_code) {
    throw new Error(`Mission ${id} does not have exactly one matching open incident`);
  }
  const { rows: confirmations } = await db.query(
    "SELECT mission_id, successful FROM delivery_confirmations WHERE order_id=$1 OR mission_id=$2",
    [row.order_id, id],
  );
  const delivered = row.order_status === "DELIVERED";
  if (confirmations.some(c => c.mission_id !== id || c.successful !== delivered) ||
      (delivered && confirmations.length !== 1)) {
    throw new Error(`Mission ${id} has inconsistent delivery evidence`);
  }
  return { ...row, incident_id: incidents[0].id, command_count: receipts.count,
    confirmation_count: confirmations.length };
}

async function applyRecovery(db, row) {
  const { id, drone_id, order_id, incident_id } = row;
  const order = row.order_status === "DELIVERED" ? "DELIVERED" : "DELIVERY_FAILED";
  const applied = [
    await db.query("UPDATE missions SET status='FAILED', version=version+1, finished_at=now() WHERE id=$1 AND status='INTERRUPTED'", [id]),
    await db.query("UPDATE mission_executions SET execution_status='FAILED', revision=revision+1, updated_at=now() WHERE mission_id=$1 AND execution_status='INTERRUPTED'", [id]),
    await db.query("UPDATE orders SET status=$2 WHERE id=$1 AND status=$3", [order_id, order, row.order_status]),
    await db.query("UPDATE incidents SET status='RESOLVED' WHERE id=$1 AND status='OPEN'", [incident_id]),
    await db.query("UPDATE drones SET status='AVAILABLE', updated_at=now() WHERE id=$1 AND status='EMERGENCY'", [drone_id]),
  ];
  if (applied.some(result => result.rowCount !== 1)) throw new Error(`Unexpected update count for ${id}`);
  const after = { mission: "FAILED", execution: "FAILED", order_status: order, drone: "AVAILABLE",
    incident: "RESOLVED", version: row.version + 1, revision: row.revision + 1, battery_pct: row.battery_pct };
  await db.query(
    "INSERT INTO drone_events(drone_id,mission_id,event_type,details) VALUES($1,$2,'MANUAL_TEST_RECOVERY',$3)",
    [drone_id, id, { before: row, after }],
  );
  return { id, ...after };
}

async function recover(ids, apply) {
  const db = await pool.connect();
  try {
    await db.query(apply ? "BEGIN ISOLATION LEVEL SERIALIZABLE" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await assertTestDb(db);
    const active = await db.query("SELECT 1 FROM mission_executions WHERE execution_status='ACTIVE' LIMIT 1");
    if (active.rowCount) throw new Error("An active execution is present");
    const before = [];
    for (const id of [...ids].sort()) before.push(await inspect(db, id, apply));
    const after = [];
    if (apply) for (const row of before) after.push(await applyRecovery(db, row));
    await db.query(apply ? "COMMIT" : "ROLLBACK");
    return { mode: apply ? "applied" : "dry-run", before, after };
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const confirmed = args.includes("--runtime-verified");
  const ids = args.filter(arg => !["--apply", "--runtime-verified"].includes(arg));
  if (!ids.length || ids.length > 2 || new Set(ids).size !== ids.length ||
      ids.some(id => !/^mis-[a-f0-9]{8}$/.test(id)) || apply !== confirmed) {
    throw new Error("Usage: recover-test-missions.cjs <mission-id> [<mission-id>] [--apply --runtime-verified]");
  }
  console.log(JSON.stringify(await recover(ids, apply), null, 2));
}

main().catch(error => {
  console.error("Manual recovery aborted:", error.code || error.message);
  process.exitCode = 1;
}).finally(() => pool.end());
