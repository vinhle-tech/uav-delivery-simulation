-- Additive migration: existing missions remain untouched.
-- An execution is created only when a mission is attached to the new orchestrator.
CREATE TABLE mission_executions (
  mission_id TEXT PRIMARY KEY REFERENCES missions(id),
  config JSONB NOT NULL,
  snapshot JSONB NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  execution_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (execution_status IN ('ACTIVE','COMPLETED','FAILED','INTERRUPTED')),
  fault_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(config) = 'object' AND config ? 'missionId'
    AND jsonb_typeof(config->'missionId') = 'string' AND config->>'missionId' = mission_id),
  CHECK (jsonb_typeof(snapshot) = 'object' AND snapshot ? 'missionId'
    AND jsonb_typeof(snapshot->'missionId') = 'string' AND snapshot->>'missionId' = mission_id),
  CHECK (updated_at >= created_at)
);
CREATE INDEX idx_mission_executions_status ON mission_executions(execution_status);

-- Each receipt is written with the execution/business update in a single transaction.
-- The caller must compare the stored request and actor on a repeated command_id.
CREATE TABLE mission_commands (
  mission_id TEXT NOT NULL REFERENCES mission_executions(mission_id),
  command_id TEXT NOT NULL CHECK (length(command_id) BETWEEN 1 AND 128),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  command TEXT NOT NULL CHECK (command IN
    ('START','PAUSE','RESUME','CONFIRM_HANDOVER','RETURN_HOME','LOCK','UNLOCK')),
  expected_revision INTEGER NOT NULL CHECK (expected_revision >= 0),
  request JSONB NOT NULL CHECK (jsonb_typeof(request) = 'object'),
  result JSONB NOT NULL CHECK (jsonb_typeof(result) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (mission_id, command_id)
);
CREATE INDEX idx_mission_commands_actor_time ON mission_commands(actor_user_id, created_at DESC);
