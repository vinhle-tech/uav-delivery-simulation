\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'uav_delivery_phase3_test' THEN
    RAISE EXCEPTION 'This grant only targets uav_delivery_phase3_test';
  END IF;
END
$$;
GRANT SELECT (name) ON TABLE public.delivery_points TO uav_app;
COMMIT;
