"use strict";
const { pool, assertTestDb } = require("../src/db");
const { loadMissionConfig } = require("../src/simulation/mission-config");
(async () => {
  try {
    const id = process.argv[2];
    if (!id)
      throw new Error(
        "Usage: node scripts/preview-mission-config.cjs <mission-id>",
      );
    await assertTestDb();
    const result = await loadMissionConfig(pool, id);
    console.log(JSON.stringify(result, null, 2));
    console.log(
      result.preflight.ok
        ? "MISSION CONFIG PASS (preview only)"
        : "PREFLIGHT REJECTED (preview only)",
    );
    if (!result.preflight.ok) process.exitCode = 1;
  } catch (e) {
    console.error("MISSION CONFIG ERROR:", e.code || e.name, e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
