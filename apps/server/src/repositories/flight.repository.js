'use strict';
// Read-only at this stage. Later orchestrator must use the same transaction/locks for START.
async function loadMissionConfigRow(db, missionId) {
  if (!db || typeof db.query !== 'function') throw new TypeError('Database query interface required');
  if (typeof missionId !== 'string' || !missionId.trim()) throw new TypeError('Mission ID required');
  const {rows} = await db.query(`
    SELECT m.id AS mission_id,m.status AS mission_status,m.version AS mission_version,
      m.order_id,m.drone_id,m.station_id,o.status AS order_status,o.weight_kg,
      d.status AS drone_status,d.battery_pct,d.station_id AS drone_station_id,
      dm.max_payload_kg,dm.cruise_speed_mps,
      s.latitude AS home_lat,s.longitude AS home_lon,
      p.latitude AS delivery_lat,p.longitude AS delivery_lon,
      EXISTS(SELECT 1 FROM waypoints w WHERE w.mission_id=m.id) AS has_waypoints,
      EXISTS(SELECT 1 FROM mission_executions e WHERE e.mission_id=m.id) AS has_execution
    FROM missions m JOIN orders o ON o.id=m.order_id
    JOIN drones d ON d.id=m.drone_id JOIN drone_models dm ON dm.id=d.model_id
    JOIN stations s ON s.id=m.station_id JOIN delivery_points p ON p.id=o.delivery_point_id
    WHERE m.id=$1`, [missionId]);
  return rows[0] || null;
}
module.exports={loadMissionConfigRow};
