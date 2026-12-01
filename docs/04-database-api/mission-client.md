# Mission Client – Phase 3

Patch for the authenticated React/Cesium client and the unified hardware/software runtime (step 5B). Copy `apps` and `docs` into the repository root. Only `apps/client/src/App.tsx` is replaced; back it up outside the repository if customized. No backend or firmware changes. Keep the existing AuthGate, session module, styles, Vite settings and dependencies.

From apps/client:

```powershell
node --test tests/mission-client.test.cjs tests/auth-client.test.cjs
npm run build
npm run dev
```

Expected 16 tests, then successful build. Start exactly one apps/server Backend, MQTT enabled, and one Wokwi session. Check device ONLINE, IDLE, pin and no fault. Check DB drones AVAILABLE and sufficient battery, no active mission before assignment. Create Order (point-a, 0.8 kg), select Order and assign UAV-02 first, then START, PAUSE, RESUME, handover success, wait COMPLETED. Repeat for UAV-01, opening and re-locking cargo before confirming. Check the database for COMPLETED / DELIVERED / AVAILABLE. Test re-login during a software mission from a second tab: same mission ID and snapshot, no local engine. Keep Wokwi visible and monitor MQTT logs when using hardware. If timeout, stop testing and inspect device and mission state; do not bypass safety or repeatedly reset data.

Design: polling every ~1 second after previous round, no socket client required here. Uses authFetch for all requests, server revision and new UUID per user command; no automatic retry on network error or 409. Existing authFetch may replay a 401 after authentication refresh. UI disables actions when polling fails or is stale; backend remains authoritative. No reset/speed commands; no incident recovery UI; point-a only; historical mission list API capped at 100. Routes and 3D markers are shown only when persisted config/snapshot exists. Interrupted mission snapshot is last known position, not live. Existing old missions without execution do not show positions. No telemetry history migration. Full React/Cesium build and live integration must be run on user's machine.
