\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'uav_delivery_phase3_test' THEN
    RAISE EXCEPTION 'This data update only targets uav_delivery_phase3_test';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.stations
    WHERE id = 'station-01' AND latitude = 21.0285 AND longitude = 105.8542
  ) OR NOT EXISTS (
    SELECT 1 FROM public.delivery_points
    WHERE id = 'point-a' AND latitude = 21.0300 AND longitude = 105.8600
  ) THEN
    RAISE EXCEPTION 'Station-01 or Point A differs from the audited baseline';
  END IF;
END
$$;
\ir ../seeds/004_delivery_points.sql
COMMIT;
