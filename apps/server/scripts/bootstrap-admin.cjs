"use strict";
const { randomUUID } = require("node:crypto");
const { production } = require("../src/config/env");
const { pool, assertDatabase } = require("../src/db");
const { hashPassword } = require("../src/services/password");

async function bootstrap() {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!production || !email || email.endsWith(".invalid") || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 20)
    throw new Error("Production bootstrap needs an email and a password of at least 20 characters");
  const hash = await hashPassword(password);
  const db = await pool.connect();
  try {
    await assertDatabase(db);
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(730032)");
    const ledger = await db.query("SELECT 1 FROM schema_migrations WHERE name='seeds/production/001_catalog.sql'");
    if (!ledger.rowCount) throw new Error("Run the production migrations first");
    const existing = await db.query("SELECT email FROM users WHERE role='ADMIN'");
    if (existing.rowCount) {
      if (existing.rowCount !== 1 || existing.rows[0].email !== email) throw new Error("An ADMIN already exists");
    } else {
      await db.query("INSERT INTO users(id,email,full_name,role,password_hash) VALUES($1,$2,'Administrator','ADMIN',$3)",
        [randomUUID(), email, hash]);
    }
    await db.query("COMMIT");
    console.log(existing.rowCount ? "ADMIN already provisioned" : "ADMIN provisioned");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

bootstrap().catch(error => {
  console.error("ADMIN bootstrap failed:", error.code || error.name);
  process.exitCode = 1;
}).finally(() => pool.end());
