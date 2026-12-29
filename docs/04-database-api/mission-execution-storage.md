# Mission execution storage

Status: implementation prepared; live tests pending.

- `mission_executions`: one row per managed mission, JSONB mission config and snapshot (matching missionId), revision for execution concurrency, execution status and optional fault code. Existing missions are not backfilled.
- `mission_commands`: one receipt per `(mission_id, command_id)`, actor, command, expected revision, normalized request and result. RESET is not a mission command: recovery is a separate explicit operation to be designed.
- `missions.version` remains the business lifecycle version, distinct from `mission_executions.revision`. The orchestrator will use transactions and revision checks; compare actor and request for duplicate IDs before returning the recorded result. Unique keys alone do not ensure idempotent external MQTT actions.
- `ACTIVE` is the execution lifecycle, not a flight state. `INTERRUPTED` reserves a mission pending explicit recovery; do not auto-resume after restart. The orchestrator will enforce this later.
- Snapshot/config JSONB is intentionally flexible; only object type and missionId equality are database-enforced. Validate full config/snapshot including drone/order identity and numeric fields in application code.
- Store no credentials or tokens in request/result. Legacy tables and migrations unchanged. No legacy data rewrite or automatic flight recovery at this step.

## Verification

- Migration 003: NOT RUN
- Execution DB tests (4): NOT RUN
- Legacy DB tests (2): NOT RUN
- Auth DB tests (2): NOT RUN
- Migration repeat: NOT RUN
