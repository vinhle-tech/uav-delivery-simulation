"use strict";
const { randomUUID } = require("node:crypto");
const { loadMissionConfig } = require("../simulation/mission-config");
function createExecutionStore(pool) {
  return {
    async transaction(work) {
      const db = await pool.connect();
      try {
        await db.query("BEGIN");
        const r = await work(db);
        await db.query("COMMIT");
        return r;
      } catch (e) {
        try {
          await db.query("ROLLBACK");
        } catch {}
        throw e;
      } finally {
        db.release();
      }
    },
    async lock(db, id) {
      const m = (
        await db.query("SELECT * FROM missions WHERE id=$1 FOR UPDATE", [id])
      ).rows[0];
      if (!m) return null;
      const o = (
        await db.query("SELECT status FROM orders WHERE id=$1 FOR UPDATE", [
          m.order_id,
        ])
      ).rows[0];
      const d = (
        await db.query("SELECT status FROM drones WHERE id=$1 FOR UPDATE", [
          m.drone_id,
        ])
      ).rows[0];
      const e =
        (
          await db.query(
            "SELECT * FROM mission_executions WHERE mission_id=$1 FOR UPDATE",
            [id],
          )
        ).rows[0] || null;
      return { mission: m, order: o.status, drone: d.status, execution: e };
    },
    config: loadMissionConfig,
    async receipt(db, id, commandId) {
      return (
        (
          await db.query(
            "SELECT actor_user_id,request,result FROM mission_commands WHERE mission_id=$1 AND command_id=$2",
            [id, commandId],
          )
        ).rows[0] || null
      );
    },
    async record(db, id, r, result) {
      await db.query(
        "INSERT INTO mission_commands(mission_id,command_id,actor_user_id,command,expected_revision,request,result) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          id,
          r.commandId,
          r.actorUserId,
          r.command,
          r.expectedRevision,
          r,
          result,
        ],
      );
    },
    async activeIds() {
      return (
        await pool.query(
          "SELECT mission_id FROM mission_executions WHERE execution_status='ACTIVE' ORDER BY mission_id",
        )
      ).rows.map((r) => r.mission_id);
    },
    async save(db, ctx, e, mapped, { event = null, confirmation = null } = {}) {
      const m = ctx.mission,
        id = m.id;
      if (ctx.execution) {
        const r = await db.query(
          "UPDATE mission_executions SET snapshot=$2,revision=$3,execution_status=$4,fault_code=$5,updated_at=now() WHERE mission_id=$1 AND revision=$6",
          [
            id,
            e.snapshot,
            e.revision,
            e.execution_status,
            e.fault_code,
            ctx.execution.revision,
          ],
        );
        if (r.rowCount !== 1) throw new Error("Execution revision changed");
      } else
        await db.query(
          "INSERT INTO mission_executions(mission_id,config,snapshot,revision,execution_status,fault_code) VALUES($1,$2,$3,$4,$5,$6)",
          [
            id,
            e.config,
            e.snapshot,
            e.revision,
            e.execution_status,
            e.fault_code,
          ],
        );
      const changed = m.status !== mapped.mission;
      await db.query(
        `UPDATE missions SET status=$2,version=version+CASE WHEN status<>$2 THEN 1 ELSE 0 END,
        started_at=CASE WHEN $2='IN_PROGRESS' THEN COALESCE(started_at,now()) ELSE started_at END,
        finished_at=CASE WHEN $2 IN ('COMPLETED','FAILED') THEN COALESCE(finished_at,now()) ELSE finished_at END WHERE id=$1`,
        [id, mapped.mission],
      );
      await db.query("UPDATE orders SET status=$2 WHERE id=$1", [
        m.order_id,
        mapped.order,
      ]);
      await db.query(
        "UPDATE drones SET status=$2,battery_pct=$3,updated_at=now() WHERE id=$1",
        [m.drone_id, mapped.drone, e.snapshot.batteryPct],
      );
      if (event || changed)
        await db.query(
          "INSERT INTO drone_events(drone_id,mission_id,event_type,details) VALUES($1,$2,$3,$4)",
          [
            m.drone_id,
            id,
            event || "FLIGHT_STATE_CHANGED",
            {
              from: m.status,
              to: mapped.mission,
              flightState: e.snapshot.flightState,
              revision: e.revision,
              fault: e.fault_code,
            },
          ],
        );
      if (confirmation)
        await db.query(
          "INSERT INTO delivery_confirmations(id,order_id,mission_id,successful,method,failure_reason) VALUES($1,$2,$3,$4,$5,$6)",
          [
            randomUUID(),
            m.order_id,
            id,
            confirmation.success,
            "MANUAL",
            confirmation.success ? null : "OPERATOR_REPORTED_FAILURE",
          ],
        );
      if (["FAILED", "INTERRUPTED"].includes(mapped.execution))
        await db.query(
          "INSERT INTO incidents(id,drone_id,mission_id,incident_type,severity,details) VALUES($1,$2,$3,$4,$5,$6)",
          [
            randomUUID(),
            m.drone_id,
            id,
            e.fault_code || "FLIGHT_FAILED",
            "CRITICAL",
            { revision: e.revision, lastKnownSnapshot: e.snapshot },
          ],
        );
    },
  };
}
module.exports = { createExecutionStore };
