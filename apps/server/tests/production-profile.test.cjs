"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { loadProfile } = require("../src/config/profile");
const { acquireRuntimeOwner } = require("../src/simulation/runtime-owner");

const cloud = {
  NODE_ENV: "production", EXPECTED_DB_NAME: "uav_delivery_staging",
  DATABASE_URL: "postgresql://fixture:fixture@db.example.invalid/uav_delivery_staging",
};

test("isolates local and production database settings and enforces verified TLS", () => {
  for (const NODE_ENV of ["development","test"]) {
    const local = loadProfile({ NODE_ENV, PGDATABASE:"uav_delivery_phase3_test", PGPASSWORD:"fixture" });
    assert.equal(local.bind,"127.0.0.1");
    assert.equal(local.pgPort,5432);
  }
  const config = loadProfile({...cloud,PORT:"6789",DATABASE_SSL_CA:"test CA"});
  assert.equal(config.bind,"0.0.0.0");
  assert.equal(config.port,6789);
  assert.deepEqual(config.ssl,{rejectUnauthorized:true,ca:"test CA"});
  for (const replacement of [
    { EXPECTED_DB_NAME:"uav_delivery_phase3_test" },
    { DATABASE_URL:cloud.DATABASE_URL.replace("db.example.invalid","127.0.0.1") },
    { DATABASE_URL:cloud.DATABASE_URL.replace("staging","fixture") },
    { DATABASE_URL:cloud.DATABASE_URL+"?sslmode=disable" },
    { DATABASE_URL:undefined },
  ]) assert.throws(() => loadProfile({...cloud,...replacement}));
  assert.throws(() => loadProfile({PGHOST:"db.example.invalid",PGDATABASE:"uav_delivery_phase3_test",PGPASSWORD:"fixture"}));
});

test("only one dedicated session owns the runtime and loss disables it", async () => {
  let current;
  function connect() {
    const connection = new EventEmitter();
    connection.query = async sql => {
      if (sql.includes("pg_try_advisory_lock")) {
        if (!current) current = connection;
        return {rows:[{acquired:current===connection}]};
      }
      if (current !== connection) throw Error("lost");
    };
    connection.release = destroy => {
      assert.equal(destroy,true);
      if (current === connection) current = null;
    };
    return connection;
  }
  const pool = {connect};
  let losses = 0;
  const owner = await acquireRuntimeOwner(pool,()=>losses++);
  await assert.rejects(acquireRuntimeOwner(pool,()=>assert.fail()),/already owned/);
  current.emit("error",Error("lost"));
  assert.equal(owner.active(),false);
  assert.equal(await owner.verify(),false);
  assert.equal(losses,1);
  owner.release();
  const next = await acquireRuntimeOwner(pool,()=>assert.fail());
  assert.equal(await next.verify(),true);
  next.release();
});

test("Railway default DB is accepted only for the approved environment and private TLS host", () => {
  const railway = {
    ...cloud, EXPECTED_DB_NAME:"railway",
    RAILWAY_PROJECT_ID:"480ad680-787c-45fa-a2fe-7d635aab77bc",
    RAILWAY_ENVIRONMENT_ID:"48473b5e-2503-48ee-9db7-a60af845145d",
    DATABASE_URL:"postgresql://fixture:fixture@postgres.railway.internal:5432/railway",
    DATABASE_SSL_CA:"-----BEGIN CERTIFICATE-----\nfixture",
  };
  assert.equal(loadProfile(railway).database,"railway");
  for (const replacement of [
    { NODE_ENV:"test", PGDATABASE:"railway", PGPASSWORD:"fixture" },
    { RAILWAY_PROJECT_ID:"different" }, { RAILWAY_ENVIRONMENT_ID:undefined }, { DATABASE_SSL_CA:undefined },
    { DATABASE_URL:railway.DATABASE_URL.replace("postgres.railway.internal","127.0.0.1") },
    { DATABASE_URL:railway.DATABASE_URL.replace("postgres.railway.internal","postgres.example.invalid") },
    { DATABASE_URL:railway.DATABASE_URL.replace(":5432",":55432") },
    { DATABASE_URL:railway.DATABASE_URL.replace("/railway","/uav_delivery_phase3_test") },
    { EXPECTED_DB_NAME:"uav_delivery_phase3_test" },
  ]) assert.throws(() => loadProfile({...railway,...replacement}));
});

test("production migrator refuses local targets before opening a database connection", () => {
  const { spawnSync } = require("node:child_process");
  const script = require("node:path").resolve(__dirname,"../scripts/migrate.cjs");
  const result = spawnSync(process.execPath,[script],{ encoding:"utf8",timeout:5000,
    env:{...process.env,NODE_ENV:"production",EXPECTED_DB_NAME:"railway",
      DATABASE_URL:"postgresql://fixture:fixture@127.0.0.1:5432/railway"} });
  assert.equal(result.status,1);
  assert.match(result.stderr,/must target the expected cloud database/);
  assert.doesNotMatch(result.stdout,/APPLY|MIGRATION PASS/);
});
