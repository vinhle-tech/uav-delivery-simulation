import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { cpus, freemem, totalmem } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { _electron, chromium, expect } from "@playwright/test";
import config from "../config.cjs";

const desktop = resolve(import.meta.dirname, "..");
const repo = resolve(desktop, "../..");
const client = join(repo, "apps/client");
const require = createRequire(join(repo, "apps/server/package.json"));
const clientRequire = createRequire(join(client, "package.json"));
const { Client } = require("pg");
const pg = require("./src/config/env");
const { hashPassword } = require("./src/services/password");
const { createServer } = await import(pathToFileURL(clientRequire.resolve("vite")).href);
const database = "uav_delivery_charging_isolated_desktop_" + Date.now();
const modes = process.argv.slice(2);
const port = modes.includes("web") ? 3000 : 3108;
const backend = "http://127.0.0.1:" + port;
const email = "desktop-admin@example.invalid";
const password = randomBytes(24).toString("base64url");
const pgConfig = { host: pg.host, user: pg.user, password: pg.password, port: pg.pgPort };
const fixture = "./apps/server/tests/fixtures/charging-db.cjs";
const fixtureEnv = {
  ...process.env, PORT: String(port), MQTT_ENABLED: "false", STATION_CHARGE_PCT_PER_MINUTE: "100",
  STATION_CHARGING_TEST_DATABASE: database,
};
let server, vite, app, browser, db, stage = "fixture";

function report(check, data = {}) {
  console.log(JSON.stringify({ check, ...data }));
}
async function wait(check, timeout = 25000) {
  const end = Date.now() + timeout;
  do {
    const result = await check();
    if (result) return result;
    await sleep(350);
  } while (Date.now() < end);
  throw new Error("Check timed out");
}
async function health() {
  return fetch(backend + "/health", { signal: AbortSignal.timeout(1500) })
    .then(r => r.json()).catch(() => null);
}
async function startBackend() {
  assert.equal(await health(), null);
  server = spawn(process.execPath, ["--require", fixture, "apps/server/src/server.js"],
    { cwd: repo, env: fixtureEnv, windowsHide: true, stdio: "ignore" });
  await wait(async () => {
    assert.equal(server.exitCode, null);
    return (await health())?.databaseName === database;
  });
}
async function stopBackend() {
  if (!server) return;
  const child = server;
  server = undefined;
  if (child.exitCode === null && child.signalCode === null) {
    const closed = new Promise(ok => child.once("close", ok));
    child.kill();
    await closed;
  }
}
async function setup() {
  const admin = new Client({ ...pgConfig, database: "postgres" });
  await admin.connect();
  try {
    await admin.query("CREATE DATABASE " + database);
  } finally {
    await admin.end();
  }
  const migration = spawnSync(process.execPath, ["--require", fixture, "apps/server/scripts/migrate.cjs"],
    { cwd: repo, env: fixtureEnv, windowsHide: true, stdio: "ignore" });
  assert.equal(migration.status, 0);
  db = new Client({ ...pgConfig, database });
  await db.connect();
  await db.query("UPDATE users SET email=$1, password_hash=$2, role='ADMIN' WHERE id='user-01'", [email, await hashPassword(password)]);
  await startBackend();
  const login = await fetch(backend + "/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const auth = await login.json();
  assert.equal(auth.user.role, "ADMIN");
  try {
    const r = await fetch(backend + "/api/drones/uav-03/charging/commission", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + auth.accessToken },
      body: JSON.stringify({ stationId: "station-01", confirmSimulatedPlacement: true }),
    });
    assert.equal(r.status, 201);
  } finally {
    await fetch(backend + "/api/auth/logout", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: auth.refreshToken }),
    });
  }
}
async function sample(label) {
  function hostCpu() {
    const ticks = cpus().map(cpu => Object.values(cpu.times));
    return [ticks.flat().reduce((a, b) => a + b, 0), cpus().reduce((n, cpu) => n + cpu.times.idle, 0)];
  }
  if (app) await app.evaluate(({ app }) => { app.getAppMetrics(); });
  const a = hostCpu();
  await sleep(1000);
  const b = hostCpu();
  const metrics = app ? await app.evaluate(({ app }) => app.getAppMetrics().map(m => ({
    kib: m.memory.workingSetSize, cpu: m.cpu.percentCPUUsage,
  }))) : [];
  report("resources", {
    label, hostCpuPct: Number((100 * (1 - (b[1] - a[1]) / (b[0] - a[0]))).toFixed(2)),
    hostUsedMiB: Math.round((totalmem() - freemem()) / 1048576),
    electronProcesses: metrics.length,
    electronWorkingSetMiB: Math.round(metrics.reduce((sum, m) => sum + m.kib, 0) / 1024),
    electronCpuPct: Number(metrics.reduce((sum, m) => sum + m.cpu, 0).toFixed(2)),
  });
}
async function open(mode) {
  const executablePath = mode === "packaged"
    ? join(desktop, "out", "UAV Delivery System-win32-" + process.arch, "UAV Delivery System.exe")
    : (await import("electron")).default;
  const osEnv = /^(path|systemroot|systemdrive|windir|temp|tmp|appdata|localappdata|userprofile|programdata)$/i;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => osEnv.test(key)));
  env.UAV_DESKTOP_BACKEND_URL = backend;
  if (mode === "dev") env.UAV_DESKTOP_DEV = "1";
  if (mode === "packaged") env.ELECTRON_RUN_AS_NODE = "1";
  stage = mode + " launch";
  app = await _electron.launch({ executablePath, args: mode === "packaged" ? [] : [desktop], env });
  stage = mode + " window";
  const page = await app.firstWindow();
  stage = mode + " login screen";
  await expect(page.getByRole("heading", { name: "Đăng nhập điều phối" })).toBeVisible({ timeout: 25000 });
  assert.equal(app.windows().length, 1);
  assert.equal(new URL(page.url()).protocol, mode === "dev" ? "http:" : "uav-desktop:");
  stage = mode + " Electron metadata";
  const platform = await app.evaluate(({ app }) => ({ packaged: app.isPackaged, version: process.versions.electron }));
  assert.equal(platform.packaged, mode === "packaged");
  report("Electron executable", { mode, version: platform.version });
  stage = mode + " preload isolation";
  assert.deepEqual(await page.evaluate(() => ({
    backend: window.uavDesktop?.backendOrigin, require: typeof window.require, process: typeof window.process,
  })), { backend, require: "undefined", process: "undefined" });
  if (mode !== "dev") {
    stage = mode + " packaged CSP";
    const csp = await page.evaluate(async () => (await fetch(location.href)).headers.get("content-security-policy"));
    assert.match(csp, /default-src 'none'; script-src 'self'/);
    await page.evaluate(() => { window.open("about:blank"); });
    assert.equal(app.windows().length, 1);
  }
  return page;
}
async function login(page, mode) {
  stage = mode + " fill login";
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(password);
  stage = mode + " API authentication";
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === backend + "/api/auth/login" && r.request().method() === "POST", { timeout: 25000 }),
    page.locator(".auth-submit").click(),
  ]);
  assert.equal(response.status(), 200);
  await expect(page.getByRole("heading", { name: "Điều phối giao hàng" })).toBeVisible({ timeout: 25000 });
  stage = mode + " Fleet";
  await expect(page.locator(".drone-list button")).toHaveCount(3);
  stage = mode + " Socket.IO";
  await expect(page.getByText("Socket.IO · Đã kết nối", { exact: true })).toBeVisible({ timeout: 12000 });
  stage = mode + " Cesium";
  const canvas = page.locator(".cesium-container canvas").first();
  const overlay = page.locator(".map-card .error-overlay");
  await wait(async () => await canvas.isVisible() || await overlay.isVisible());
  if (await overlay.isVisible()) {
    report("Cesium initialization error", { reason: (await overlay.textContent()).slice(0, 180) });
  }
  await expect(canvas).toBeVisible({ timeout: 1800 });
  assert(await canvas.evaluate(canvas =>
    !!(canvas.getContext("webgl2") || canvas.getContext("webgl")),
  ));
}
async function close() {
  if (!app) return;
  const closing = app;
  app = undefined;
  await closing.close();
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
const select = (page, id) => page.locator(".drone-list").getByRole("button", { name: new RegExp(id, "i") }).click();
async function click(page, name, timeout = 15000) {
  await button(page, name).click({ timeout });
}
async function assign(page, drone) {
  stage = drone + " create order";
  await select(page, drone);
  const created = page.waitForResponse(r => r.url() === backend + "/api/orders" && r.request().method() === "POST");
  await click(page, "Tạo đơn hàng");
  const orderResponse = await created;
  assert.equal(orderResponse.status(), 201);
  const order = await orderResponse.json();
  stage = drone + " assign";
  await page.getByLabel("Đơn đang chờ").selectOption(order.id);
  await click(page, "Phân công " + drone.toUpperCase());
  stage = drone + " START";
  await click(page, "START");
  return order.id;
}
async function missionProgress(order) {
  return (await db.query(`SELECT e.snapshot, o.status FROM orders o
    JOIN missions m ON m.order_id=o.id JOIN mission_executions e ON e.mission_id=m.id WHERE o.id=$1`, [order])).rows[0];
}
async function workflow(page) {
  stage = "reconnect";
  await stopBackend();
  await expect(page.getByText("Socket.IO · Mất kết nối", { exact: true })).toBeVisible();
  await expect(page.getByText(/Điều khiển bị khóa khi dữ liệu cũ/)).toBeVisible();
  await startBackend();
  await expect(page.getByText("Socket.IO · Đã kết nối", { exact: true })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText(/Đồng bộ Backend/)).toBeVisible();
  report("Backend reconnect PASS");
  stage = "charging";
  // The isolated seed starts UAV-02 at 35%, below the dispatch threshold.
  await select(page, "uav-02");
  await click(page, "Sạc pin");
  await select(page, "uav-03");
  await click(page, "Sạc pin");
  await expect(page.getByRole("progressbar", { name: "Tiến độ sạc" })).toBeVisible();
  await wait(async () => (await db.query("SELECT 1 FROM charging_sessions WHERE drone_id='uav-03' AND status='CHARGING' AND current_battery_pct>initial_battery_pct")).rowCount === 1);
  await click(page, "Dừng sạc");
  await expect(page.getByRole("progressbar", { name: "Tiến độ sạc" })).toHaveCount(0);
  await wait(async () => (await db.query("SELECT 1 FROM charging_sessions WHERE drone_id='uav-02' AND status='COMPLETED'")).rowCount === 1, 52000);
  report("Charging PASS");
  stage = "software missions";
  const a = await assign(page, "uav-02");
  const b = await assign(page, "uav-03");
  stage = "both software UAVs EN_ROUTE";
  await wait(async () => (await missionProgress(a))?.snapshot.flightState === "EN_ROUTE" &&
    (await missionProgress(b))?.snapshot.flightState === "EN_ROUTE");
  await sample("two software UAVs");
  await select(page, "uav-02");
  stage = "PAUSE and RESUME";
  await click(page, "PAUSE");
  const paused = await wait(async () => {
    const e = await missionProgress(a);
    return e?.snapshot.flightState === "PAUSED" && e.snapshot;
  });
  const before = (await missionProgress(b)).snapshot.simTimeSec;
  await wait(async () => (await missionProgress(b)).snapshot.simTimeSec > before);
  assert.deepEqual((await missionProgress(a)).snapshot.position, paused.position);
  await click(page, "RESUME");
  for (const drone of ["uav-02", "uav-03"]) {
    stage = drone + " handover";
    await select(page, drone);
    await click(page, "Đã bàn giao", 90000);
  }
  stage = "both software UAVs returned";
  await wait(async () => (await Promise.all([a, b].map(missionProgress))).every(m =>
    m?.snapshot.flightState === "COMPLETED" && m.status === "DELIVERED",
  ), 90000);
  const { rows } = await db.query(`SELECT m.id, m.drone_id,
    (SELECT count(*)::int FROM delivery_confirmations c WHERE c.mission_id=m.id AND c.successful) AS confirmations
    FROM missions m WHERE m.order_id=ANY($1) ORDER BY m.drone_id`, [[a, b]]);
  assert.deepEqual(rows.map(r => [r.drone_id, r.confirmations]), [["uav-02", 1], ["uav-03", 1]]);
  report("Software missions PASS", { missions: rows });
}

try {
  await mkdir(join(desktop, "out"), { recursive: true });
  await setup();
  report("isolated database", { database, mqtt: false });
  await sample("before Electron");
  for (const mode of modes.length ? modes : ["dev", "production", "packaged"]) {
    assert(["dev", "production", "packaged", "web"].includes(mode));
    stage = mode;
    if (mode === "dev" || mode === "web") {
      process.chdir(client);
      vite = await createServer({
        root: client, envDir: false, envPrefix: [], mode: mode === "dev" ? "desktop" : "development",
        server: mode === "dev"
          ? { host: "127.0.0.1", headers: { "Content-Security-Policy": config.contentPolicy(backend, true) } }
          : { host: "127.0.0.1" },
      });
      await vite.listen();
    }
    let page;
    if (mode === "web") {
      browser = await chromium.launch();
      page = await browser.newPage();
      await page.goto("http://127.0.0.1:5173/");
      assert.equal(await page.evaluate(() => typeof window.uavDesktop), "undefined");
    } else {
      page = await open(mode);
    }
    page.on("requestfailed", request => {
      const url = new URL(request.url());
      if (url.href.startsWith(backend) || url.protocol === "uav-desktop:") {
        report("request failed", { path: url.pathname, reason: request.failure()?.errorText });
      }
    });
    await login(page, mode);
    report(mode === "web" ? "Web regression PASS" : "Electron " + mode + " PASS", {
      login: true, fleet: 3, socket: true, webgl: true,
    });
    if (mode === "dev") {
      await sample("Cesium");
      await workflow(page);
    }
    await click(page, "Đăng xuất");
    await close();
    await browser?.close();
    browser = undefined;
    await vite?.close();
    vite = undefined;
  }
  await sample("after Electron close");
} catch (error) {
  // Never print Playwright input contents or auth/network responses.
  const detail = / (?:launch|window|login screen|Electron metadata|preload isolation|packaged CSP)$/.test(stage)
    ? error.message.split("\n").slice(0, 12).join("\n")
    : undefined;
  console.error(JSON.stringify({ stage, failure: error.name, code: typeof error.code === "string" ? error.code : undefined, detail }));
  process.exitCode = 1;
} finally {
  await close();
  await browser?.close();
  await vite?.close();
  await stopBackend();
  await db?.end();
}
