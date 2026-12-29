-- On fresh demo installations Software Runtime initializes UAV-02 on the station pad.
INSERT INTO drone_events (drone_id, event_type, details)
SELECT d.id, 'SOFTWARE_DOCK_INITIALIZED', jsonb_build_object('stationId', d.station_id, 'source', 'FRESH_DEMO_SEED')
FROM drones d
WHERE d.id = 'uav-02' AND d.status = 'AVAILABLE'
  AND NOT EXISTS (SELECT 1 FROM missions WHERE drone_id = d.id)
  AND NOT EXISTS (SELECT 1 FROM drone_events WHERE drone_id = d.id);
