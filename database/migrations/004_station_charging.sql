CREATE TABLE charging_sessions (
  id UUID PRIMARY KEY,
  drone_id TEXT NOT NULL REFERENCES drones(id),
  station_id TEXT NOT NULL REFERENCES stations(id),
  status TEXT NOT NULL CHECK (status IN ('CHARGING', 'COMPLETED', 'STOPPED', 'INTERRUPTED')),
  initial_battery_pct NUMERIC(5,2) NOT NULL,
  current_battery_pct NUMERIC(5,2) NOT NULL,
  target_battery_pct NUMERIC(5,2) NOT NULL,
  rate_pct_per_minute NUMERIC(5,2) NOT NULL CHECK (rate_pct_per_minute BETWEEN 0.01 AND 100),
  started_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ,
  initiated_by TEXT NOT NULL REFERENCES users(id),
  stopped_by TEXT REFERENCES users(id),
  stop_reason TEXT,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  CHECK (0 <= initial_battery_pct AND initial_battery_pct <= current_battery_pct
    AND current_battery_pct <= target_battery_pct AND target_battery_pct <= 100
    AND initial_battery_pct < target_battery_pct),
  CHECK (updated_at >= started_at AND (finished_at IS NULL OR finished_at = updated_at)),
  CHECK (
    (status = 'CHARGING' AND finished_at IS NULL AND stop_reason IS NULL AND stopped_by IS NULL
      AND current_battery_pct < target_battery_pct)
    OR (status = 'COMPLETED' AND finished_at IS NOT NULL AND stop_reason IS NOT DISTINCT FROM 'TARGET_REACHED'
      AND stopped_by IS NULL AND current_battery_pct = target_battery_pct)
    OR (status = 'STOPPED' AND finished_at IS NOT NULL AND stop_reason IS NOT DISTINCT FROM 'OPERATOR_STOP'
      AND stopped_by IS NOT NULL AND current_battery_pct < target_battery_pct)
    OR (status = 'INTERRUPTED' AND finished_at IS NOT NULL AND stop_reason IS NOT DISTINCT FROM 'SAFETY_INTERLOCK'
      AND stopped_by IS NULL AND current_battery_pct < target_battery_pct)
  )
);

CREATE UNIQUE INDEX uq_active_charging_drone ON charging_sessions(drone_id) WHERE status = 'CHARGING';
CREATE INDEX idx_charging_drone_history ON charging_sessions(drone_id, started_at DESC, id);
