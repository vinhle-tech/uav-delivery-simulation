# Mission configuration from PostgreSQL

`loadMissionConfig(db, missionId)` reads a single joined row (missions, orders, drones, drone_models, stations, delivery_points), including flags for waypoints and existing execution. `buildMissionConfig(row, core)` maps it to the existing Simulation Core MissionConfig. Returns `{config, missionVersion, route, preflight}`. `route` contains oneWayDistanceM, estimatedEnergyPct and requiredBatteryPct. `preflight.ok` is false when core START on an isolated probe rejects the configuration. Invalid database state or malformed values throw MissionConfigError with a code. No persistence or external side effects.

Eligible preview: READY mission, ASSIGNED order, RESERVED drone, same station, no existing execution or custom waypoints. Core AVAILABLE is only an internal state adapter, not the DB status. Actual orchestrator must revalidate under transaction/locks, enforce supported UAV IDs, cap battery from fresh device telemetry for UAV-01, enforce one engine per drone, and prevent direct legacy transitions bypassing the engine. It must persist snapshots and receipts atomically before reporting success.

Default demo route: one geographic midpoint, ground altitude 12m, core defaults (45m cruise, 2km radius, 30% reserve). Model cruise speed and lower payload limit come from DB. Existing local meter waypoint rows are not silently interpreted as degrees. Geometry and energy estimates are educational only.

## Acceptance
- [ ] Original Simulation Core tests
- [ ] Mission Config core/repository: 8/8
- [ ] Mission Config PostgreSQL: 2/2
- [ ] Migration 003 regression: 4/4
