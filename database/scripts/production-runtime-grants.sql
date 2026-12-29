\set ON_ERROR_STOP on
\if :{?expected_railway_system_id}
\else
\set expected_railway_system_id ''
\endif
BEGIN;
SELECT set_config('uav.railway_system_id', :'expected_railway_system_id', true) AS railway_system_id \gset
DO $$
BEGIN
  IF NOT (
    current_database() ~ '^uav_delivery_(prod|staging)(_[a-z0-9]+)*$'
    OR (current_database()='railway'
      AND EXISTS(SELECT 1 FROM pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
      AND (SELECT system_identifier::text FROM pg_control_system()) =
          current_setting('uav.railway_system_id'))
  )
    OR NOT EXISTS (
      SELECT 1 FROM public.schema_migrations WHERE name='seeds/production/001_catalog.sql'
    ) THEN
    RAISE EXCEPTION 'Expected a migrated cloud database';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='uav_cloud_runtime') THEN
    CREATE ROLE uav_cloud_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
      NOREPLICATION NOBYPASSRLS NOINHERIT;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='uav_cloud_runtime'
    AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit))
    OR EXISTS (SELECT 1 FROM pg_auth_members
      WHERE member=(SELECT oid FROM pg_roles WHERE rolname='uav_cloud_runtime'))
    OR EXISTS (SELECT 1 FROM pg_database WHERE datname=current_database()
      AND datdba=(SELECT oid FROM pg_roles WHERE rolname='uav_cloud_runtime')) THEN
    RAISE EXCEPTION 'Unexpected runtime role privileges';
  END IF;
  EXECUTE format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO uav_cloud_runtime', current_database());
END $$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO uav_cloud_runtime;
GRANT SELECT (id,email,full_name,role,password_hash) ON public.users TO uav_cloud_runtime;
GRANT SELECT (id,user_id,refresh_token_hash,expires_at,revoked_at) ON public.auth_sessions TO uav_cloud_runtime;
GRANT INSERT (id,user_id,refresh_token_hash,expires_at) ON public.auth_sessions TO uav_cloud_runtime;
GRANT UPDATE (refresh_token_hash,rotated_at,revoked_at) ON public.auth_sessions TO uav_cloud_runtime;
GRANT SELECT (id,latitude,longitude) ON public.stations TO uav_cloud_runtime;
GRANT SELECT (id,max_payload_kg,cruise_speed_mps) ON public.drone_models TO uav_cloud_runtime;
GRANT SELECT (id,name,latitude,longitude) ON public.delivery_points TO uav_cloud_runtime;
GRANT SELECT (mission_id) ON public.waypoints TO uav_cloud_runtime;
GRANT SELECT ON public.drones,public.orders,public.missions,public.mission_executions,public.charging_sessions TO uav_cloud_runtime;
GRANT UPDATE (status,battery_pct,updated_at) ON public.drones TO uav_cloud_runtime;
GRANT INSERT (id,delivery_point_id,weight_kg,status) ON public.orders TO uav_cloud_runtime;
GRANT UPDATE (status) ON public.orders TO uav_cloud_runtime;
GRANT INSERT (id,order_id,drone_id,station_id) ON public.missions TO uav_cloud_runtime;
GRANT UPDATE (status,version,started_at,finished_at) ON public.missions TO uav_cloud_runtime;
GRANT INSERT (mission_id,config,snapshot,revision,execution_status,fault_code) ON public.mission_executions TO uav_cloud_runtime;
GRANT UPDATE (snapshot,revision,execution_status,fault_code,updated_at) ON public.mission_executions TO uav_cloud_runtime;
GRANT SELECT (mission_id,command_id,actor_user_id,request,result) ON public.mission_commands TO uav_cloud_runtime;
GRANT INSERT (mission_id,command_id,actor_user_id,command,expected_revision,request,result) ON public.mission_commands TO uav_cloud_runtime;
GRANT INSERT (id,drone_id,station_id,status,initial_battery_pct,current_battery_pct,target_battery_pct,rate_pct_per_minute,started_at,updated_at,initiated_by)
  ON public.charging_sessions TO uav_cloud_runtime;
GRANT UPDATE (current_battery_pct,status,stop_reason,stopped_by,updated_at,finished_at,revision)
  ON public.charging_sessions TO uav_cloud_runtime;
GRANT SELECT (id,drone_id,mission_id,event_type,details) ON public.drone_events TO uav_cloud_runtime;
GRANT INSERT (drone_id,mission_id,event_type,details,created_at) ON public.drone_events TO uav_cloud_runtime;
GRANT SELECT (id,drone_id,mission_id,incident_type,severity,status,created_at) ON public.incidents TO uav_cloud_runtime;
GRANT INSERT (id,drone_id,mission_id,incident_type,severity,details) ON public.incidents TO uav_cloud_runtime;
GRANT INSERT (id,order_id,mission_id,successful,method,failure_reason) ON public.delivery_confirmations TO uav_cloud_runtime;
COMMIT;
