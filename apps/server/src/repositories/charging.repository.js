"use strict";

function createChargingStore(pool) {
  const first = async (db, sql, params) => (await db.query(sql, params)).rows[0] || null;
  return {
    async available() {
      return (await first(pool, "SELECT to_regclass('public.charging_sessions') IS NOT NULL AS present")).present;
    },
    async transaction(work, { readOnly = false } = {}) {
      const db = await pool.connect();
      try {
        await db.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
        const result = await work(db);
        await db.query("COMMIT");
        return result;
      } catch (error) {
        await db.query("ROLLBACK");
        throw error;
      } finally {
        db.release();
      }
    },
    lockDrone: (db, id) => first(db, "SELECT id FROM drones WHERE id=$1 FOR UPDATE", [id]),
    async now(db) {
      return (await first(db, "SELECT clock_timestamp() AS time")).time;
    },
    context: (db, id) => first(db || pool, `
      SELECT d.id,d.status,d.battery_pct,d.station_id,s.latitude,s.longitude,
        EXISTS(SELECT 1 FROM missions m WHERE m.drone_id=d.id
          AND m.status IN ('READY','IN_PROGRESS','PAUSED','RETURNING','INTERRUPTED')) AS reserved,
        EXISTS(SELECT 1 FROM mission_executions e JOIN missions m ON m.id=e.mission_id
          WHERE m.drone_id=d.id AND e.execution_status='ACTIVE') AS flying,
        EXISTS(SELECT 1 FROM incidents WHERE drone_id=d.id AND status='OPEN') AS incident,
        EXISTS(SELECT 1 FROM missions WHERE drone_id=d.id) AS has_mission_history,
        EXISTS(SELECT 1 FROM drone_events v WHERE v.drone_id=d.id AND v.event_type='SOFTWARE_DOCK_INITIALIZED'
          AND v.details->>'stationId'=d.station_id AND (
            v.details->>'source'='FRESH_DEMO_SEED' OR
            (v.details->>'source'='SIMULATED_COMMISSIONING' AND
             v.details->'lat'=to_jsonb(s.latitude) AND v.details->'lon'=to_jsonb(s.longitude) AND NOT EXISTS (
              SELECT 1 FROM drone_events later WHERE later.drone_id=d.id
                AND later.event_type='SOFTWARE_COMMISSIONING_REVERTED' AND later.id>v.id)))) AS initially_docked,
        last.id AS last_mission_id,last.station_id AS last_station_id,last.status AS last_mission_status,
        last.version AS mission_version,last.revision AS execution_revision,
        EXISTS(SELECT 1 FROM drone_events v WHERE v.drone_id=d.id AND v.mission_id=last.id
          AND v.event_type='MANUAL_TEST_RECOVERY') AS manually_recovered,
        (SELECT v.details FROM drone_events v WHERE v.drone_id=d.id AND v.mission_id=last.id
          AND v.event_type IN ('SOFTWARE_DOCK_RECOVERED','HARDWARE_DOCK_RECOVERED') ORDER BY v.id DESC LIMIT 1) AS recovery_dock,
        (SELECT v.details FROM drone_events v WHERE v.drone_id=d.id AND v.event_type='HARDWARE_DOCK_INITIALIZED'
          ORDER BY v.id DESC LIMIT 1) AS hardware_dock,
        last.execution_status,last.config->'home' AS home,last.snapshot
      FROM drones d JOIN stations s ON s.id=d.station_id
      LEFT JOIN LATERAL (
        SELECT m.id,m.station_id,m.status,m.version,e.revision,e.execution_status,e.config,e.snapshot
        FROM missions m LEFT JOIN mission_executions e ON e.mission_id=m.id
        WHERE m.drone_id=d.id AND (m.started_at IS NOT NULL OR e.mission_id IS NOT NULL)
        ORDER BY GREATEST(m.started_at,m.created_at) DESC,m.created_at DESC,m.id DESC LIMIT 1
      ) last ON true
      WHERE d.id=$1`, [id]),
    commissionSoftware: (db, drone, actor, now) => first(db, `
      INSERT INTO drone_events(drone_id,event_type,details,created_at)
      VALUES($1,'SOFTWARE_DOCK_INITIALIZED',$2,$3) RETURNING id`,
      [drone.id,{ source:"SIMULATED_COMMISSIONING",stationId:drone.station_id,
        lat:Number(drone.latitude),lon:Number(drone.longitude),actorUserId:actor,
        before:"MAINTENANCE",after:"AVAILABLE",batteryPct:Number(drone.battery_pct) },now]),
    async recordDock(db, drone, actor, position, now, sample) {
      return first(db, `INSERT INTO drone_events(drone_id,mission_id,event_type,details,created_at)
        VALUES($1,$2,$3,$4,$5) RETURNING id`,
      [drone.id, drone.last_mission_id, sample ? "HARDWARE_DOCK_RECOVERED" : "SOFTWARE_DOCK_RECOVERED", {
        source: "SIMULATED_GROUND_RECOVERY", stationId: drone.station_id,
        missionVersion: drone.mission_version, executionRevision: drone.execution_revision,
        lastKnownPosition: drone.snapshot.position, position, actorUserId: actor,
        ...(sample && { bootId: sample.bootId, seq: sample.seq, adcBatteryPct: sample.batterySimPct }),
      }, now]);
    },
    hardwareDock: (db, drone, actor, sample) => first(db, `
      INSERT INTO drone_events(drone_id,event_type,details)
      VALUES($1,'HARDWARE_DOCK_INITIALIZED',$2) RETURNING id`,
      [drone.id, { actorUserId: actor, stationId: drone.station_id, source: "SIMULATED_INITIAL_PAD",
        lat: Number(drone.latitude), lon: Number(drone.longitude), bootId: sample.bootId, seq: sample.seq }]),
    active: (db, id) => first(db || pool,
      "SELECT * FROM charging_sessions WHERE drone_id=$1 AND status='CHARGING'", [id]),
    session: (db, id) => first(db || pool, "SELECT * FROM charging_sessions WHERE id=$1", [id]),
    latest: (db, id) => first(db, `SELECT c.*, c.finished_at=d.updated_at AS matches_drone_update
      FROM charging_sessions c JOIN drones d ON d.id=c.drone_id
      WHERE c.drone_id=$1
      ORDER BY c.started_at DESC,(SELECT max(v.id) FROM drone_events v
        WHERE v.drone_id=c.drone_id AND v.event_type='CHARGING_STARTED'
          AND v.details->>'sessionId'=c.id::text) DESC NULLS LAST,c.id LIMIT 1`, [id]),
    hardwareCursor: (db, session) => first(db, `
      SELECT details->>'bootId' AS boot_id,(details->>'seq')::bigint AS seq,
        COALESCE((details->>'dropCount')::integer,0) AS drop_count FROM drone_events
      WHERE drone_id=$1 AND details->>'sessionId'=$2 AND event_type IN ('CHARGING_STARTED','CHARGING_ADC_ACCEPTED','CHARGING_ADC_CHECK')
      ORDER BY id DESC LIMIT 1`, [session.drone_id, session.id]),
    interruption: (db, session) => first(db, `
      SELECT details->>'reason' AS reason FROM drone_events
      WHERE drone_id=$1 AND details->>'sessionId'=$2 AND event_type='CHARGING_INTERRUPTED'
      ORDER BY id DESC LIMIT 1`, [session.drone_id, session.id]),
    async history(id, limit, offset) {
      return (await pool.query(`SELECT * FROM charging_sessions WHERE drone_id=$1
        ORDER BY started_at DESC,id LIMIT $2 OFFSET $3`, [id, limit, offset])).rows;
    },
    async activeIds() {
      return (await pool.query("SELECT id,drone_id FROM charging_sessions WHERE status='CHARGING' ORDER BY id")).rows;
    },
    insert: (db, id, drone, target, rate, now, actor) => first(db, `
      INSERT INTO charging_sessions(id,drone_id,station_id,status,initial_battery_pct,current_battery_pct,
        target_battery_pct,rate_pct_per_minute,started_at,updated_at,initiated_by)
      VALUES($1,$2,$3,'CHARGING',$4,$4,$5,$6,$7,$7,$8) RETURNING *`,
      [id, drone.id, drone.station_id, drone.battery_pct, target, rate, now, actor]),
    update: (db, id, battery, status, reason, actor, now) => first(db, `
      UPDATE charging_sessions SET current_battery_pct=$2,status=$3,stop_reason=$4,stopped_by=$5,
        updated_at=$6::timestamptz,finished_at=CASE WHEN $3='CHARGING' THEN NULL ELSE $6::timestamptz END,revision=revision+1
      WHERE id=$1 AND status='CHARGING' RETURNING *`, [id, battery, status, reason, actor, now]),
    updateDrone: (db, id, status, battery, now) => db.query(
      "UPDATE drones SET status=$2,battery_pct=$3,updated_at=$4 WHERE id=$1", [id, status, battery, now]),
    audit: (db, session, event, actor, detail) => db.query(
      "INSERT INTO drone_events(drone_id,event_type,details) VALUES($1,$2,$3)",
      [session.drone_id, event, { sessionId: session.id, stationId: session.station_id,
        batteryPct: Number(session.current_battery_pct), targetBatteryPct: Number(session.target_battery_pct),
        revision: session.revision, actorUserId: actor, ...detail }]),
  };
}

module.exports = { createChargingStore };
