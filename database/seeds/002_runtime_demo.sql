-- Bootstrap only: UAV-03 is out of service until it has a supported runtime.
UPDATE drones
SET status = 'MAINTENANCE', updated_at = now()
WHERE id = 'uav-03' AND status = 'BUSY'
  AND NOT EXISTS (SELECT 1 FROM missions WHERE drone_id = 'uav-03');
