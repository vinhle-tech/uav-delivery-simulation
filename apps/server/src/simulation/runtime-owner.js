"use strict";

// Direct PostgreSQL session. Transaction-mode pooling cannot preserve this lock.
async function acquireRuntimeOwner(pool, onLoss) {
  const connection = await pool.connect();
  let active = true;
  let released = false;
  const lose = () => {
    if (!active) return;
    active = false;
    onLoss();
  };
  connection.on("error", lose);
  connection.once("end", lose);
  try {
    const { rows } = await connection.query("SELECT pg_try_advisory_lock(730047) AS acquired");
    if (!rows[0]?.acquired || !active) throw new Error("Production runtime already owned or unavailable");
  } catch (error) {
    active = false;
    connection.release(true);
    throw error;
  }
  async function verify() {
    if (!active) return false;
    try {
      await connection.query("SELECT 1");
    } catch {
      lose();
    }
    return active;
  }
  // Serialize checks so a stalled database never grows a queue of probes.
  let timer;
  function schedule() {
    if (!active) return;
    timer = setTimeout(async () => {
      await verify();
      schedule();
    }, 1000);
    timer.unref();
  }
  schedule();
  return {
    active: () => active,
    verify,
    release() {
      if (released) return;
      released = true;
      active = false;
      clearTimeout(timer);
      connection.release(true);
    },
  };
}

module.exports = { acquireRuntimeOwner };
