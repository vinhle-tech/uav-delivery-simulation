import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { cpus, freemem, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const mobile = resolve(import.meta.dirname, "..");
const repo = resolve(mobile, "../..");
const client = join(repo, "apps/client");
const desktop = join(repo, "apps/desktop");
const req = createRequire(join(repo, "apps/server/package.json"));
const clientReq = createRequire(join(client, "package.json"));
const desktopReq = createRequire(join(desktop, "package.json"));
const { chromium, expect, _electron } = clientReq("@playwright/test");
const { preview, createServer } = await import(pathToFileURL(clientReq.resolve("vite")).href);
const { Client } = req("pg");
const { hashPassword } = req("./src/services/password");
const { io } = req("socket.io-client");
const pg = req("./src/config/env");
const pgConfig = { host: pg.host, user: pg.user, password: pg.password, port: pg.pgPort };
const backend = "http://127.0.0.1:3000";
const frontend = "http://127.0.0.1:5173";
const existing = process.env.UAV_MOBILE_AUTH_TEST_DATABASE;
if (existing && !/^uav_delivery_charging_isolated_mobile_\d+$/.test(existing)) {
  throw Error("Use an existing Mobile viewport database for the auth-only test.");
}
const database = existing ?? ("uav_delivery_charging_isolated_mobile_" + Date.now());
const fixture = "./apps/server/tests/fixtures/charging-db.cjs";
const env = { ...process.env, PORT: "3000", MQTT_ENABLED: "false",
  STATION_CHARGE_PCT_PER_MINUTE: "100", STATION_CHARGING_TEST_DATABASE: database };
const loginBody = { email: "mobile-fixture@example.invalid", password: randomBytes(24).toString("base64url") };
let server, db, web, browser, electron, stage = "fixture";
const report = (check, data = {}) => console.log(JSON.stringify({ check, ...data }));

async function wait(predicate, timeout = 25000) {
  const end = Date.now() + timeout;
  do {
    const result = await predicate();
    if (result) return result;
    await sleep(300);
  } while (Date.now() < end);
  throw Error("deadline");
}
const health = url => fetch(url, { signal: AbortSignal.timeout(1000) }).catch(() => null);
async function startServer() {
  assert.equal(await health(backend + "/health"), null);
  server = spawn(process.execPath, ["--require", fixture, "apps/server/src/server.js"],
    { cwd: repo, env, windowsHide: true, stdio: "ignore" });
  await wait(async () => {
    assert.equal(server.exitCode, null);
    const r = await health(backend + "/health");
    return r && (await r.json()).databaseName === database;
  });
}
async function stopServer() {
  if (server && server.exitCode === null && server.signalCode === null) {
    const closed = new Promise(done => server.once("close", done));
    server.kill();
    await closed;
  }
  server = undefined;
}
async function seed() {
  assert.equal(await health(frontend), null);
  assert.equal(await health(backend + "/health"), null);
  const expected = JSON.parse(await readFile(join(mobile, "www", "mobile-build.json"), "utf8"));
  assert.equal(expected.backendOrigin, backend);
  if (!existing) {
    const admin = new Client({ ...pgConfig, database: "postgres" });
    await admin.connect();
    try {
      await admin.query("CREATE DATABASE " + database);
    } finally {
      await admin.end();
    }
    const migrated = spawnSync(process.execPath, ["--require", fixture, "apps/server/scripts/migrate.cjs"],
      { cwd: repo, env, windowsHide: true, stdio: "ignore" });
    assert.equal(migrated.status, 0);
  }
  db = new Client({ ...pgConfig, database });
  await db.connect();
  if (existing) {
    const matched = await db.query("SELECT 1 FROM users WHERE id='user-01' AND email=$1 AND role='ADMIN'", [loginBody.email]);
    assert.equal(matched.rowCount, 1);
  }
  await db.query("UPDATE users SET email=$1,password_hash=$2,role='ADMIN' WHERE id='user-01'",
    [loginBody.email, await hashPassword(loginBody.password)]);
  await startServer();
  report("isolated database", { database, mqtt: false });
}
async function checkOrigin() {
  const origin = "https://uav-mobile.localhost";
  const json = { "content-type": "application/json", origin };
  const login = await fetch(backend + "/api/auth/login", { method: "POST", headers: json, body: JSON.stringify(loginBody) });
  assert.equal(login.status, 200);
  assert.equal(login.headers.get("access-control-allow-origin"), origin);
  const auth = await login.json();
  assert.equal(auth.user.role, "ADMIN");
  const socket = io(backend, { autoConnect: false, reconnection: false, extraHeaders: { origin }, auth: { token: auth.accessToken } });
  try {
    const ready = new Promise((ok, fail) => {
      socket.once("server:hello", ok);
      socket.once("connect_error", fail);
    });
    socket.connect();
    await Promise.race([ready, sleep(8000).then(() => { throw Error("socket deadline"); })]);
    const r = await fetch(backend + "/api/drones/uav-03/charging/commission", {
      method: "POST", headers: { ...json, authorization: "Bearer " + auth.accessToken },
      body: JSON.stringify({ stationId: "station-01", confirmSimulatedPlacement: true }),
    });
    assert.equal(r.status, 201);
    const denied = await fetch(backend + "/api/drones", { method: "OPTIONS", headers: { origin: "https://other.localhost" } });
    assert.equal(denied.status, 403);
    report("Android origin REST and Socket.IO PASS");
  } finally {
    socket.disconnect();
    await fetch(backend + "/api/auth/logout", { method: "POST", headers: json, body: JSON.stringify({ refreshToken: auth.refreshToken }) });
  }
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
const click = (page, name, timeout = 14000) => button(page, name).click({ timeout });
const canvas = page => page.locator(".cesium-container canvas").first();
async function login(page) {
  await page.locator("#auth-email").fill(loginBody.email);
  await page.locator("#auth-password").fill(loginBody.password);
  await click(page, "Đăng nhập");
  await expect(page.getByText("Socket.IO · Đã kết nối", { exact: true })).toBeAttached({ timeout: 15000 });
  await expect(page.locator(".drone-list button")).toHaveCount(3);
  await expect(canvas(page)).toBeVisible({ timeout: 18000 });
  assert(await canvas(page).evaluate(el => !!el.getContext("webgl2")));
}
const widthOK = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
async function missionState(id) {
  return (await db.query(`SELECT m.status, o.status AS result, e.snapshot,
    (SELECT count(*)::int FROM delivery_confirmations c WHERE c.mission_id=m.id AND c.successful) AS confirmations
    FROM orders o JOIN missions m ON m.order_id=o.id LEFT JOIN mission_executions e ON e.mission_id=m.id WHERE o.id=$1`, [id])).rows[0];
}
async function expireSession(page) {
  const result = await db.query(`UPDATE auth_sessions SET created_at=now()-interval '1 day', expires_at=now()-interval '1 second'
    WHERE id=(SELECT id FROM auth_sessions WHERE user_id='user-01' AND revoked_at IS NULL AND expires_at>now()
      ORDER BY created_at DESC LIMIT 1)`);
  assert.equal(result.rowCount, 1);
  await expect(button(page, "Đăng nhập")).toBeVisible({ timeout: 12000 });
  await expect(page.getByText(/Phiên đã hết hạn/)).toBeVisible();
  report("Browser session expiry PASS");
}
async function viewportTests(page) {
  stage = "portrait and landscape";
  assert(await widthOK(page));
  await expect(button(page, "Mở điều phối")).toBeVisible();
  await click(page, "Mở điều phối");
  await expect(page.locator(".drone-list button").first()).toBeVisible();
  const menu = page.getByRole("button", { name: "Đóng điều phối" });
  assert((await menu.boundingBox()).height >= 44);
  assert(await widthOK(page));
  await page.goBack();
  await expect(button(page, "Mở điều phối")).toBeVisible();
  await expect(page.locator(".drone-list button").first()).toBeHidden();
  await page.setViewportSize({ width: 844, height: 390 });
  assert(await widthOK(page));
  await click(page, "Mở điều phối");
  await expect(page.locator(".drone-list button").last()).toBeVisible();
  assert(await widthOK(page));
  await page.setViewportSize({ width: 390, height: 844 });
  report("Responsive portrait and landscape PASS", { viewports: ["390x844", "844x390"], runtime: "Chromium" });

  stage = "lifecycle and reconnect";
  let polls = 0;
  const countPoll = r => { if (r.url() === backend + "/api/drones" && r.method() === "GET") polls++; };
  page.on("request", countPoll);
  const lifecycle = active => page.evaluate(value => window.dispatchEvent(new CustomEvent("uav:app-active", { detail: value })), active);
  await lifecycle(false);
  await expect(page.getByText(/Điều khiển bị khóa khi dữ liệu cũ/)).toBeVisible();
  await expect(page.getByText("Socket.IO · Mất kết nối", { exact: true })).toBeVisible();
  const previous = polls;
  await sleep(1350);
  assert.equal(polls, previous);
  await lifecycle(true);
  await expect(page.getByText("Socket.IO · Đã kết nối", { exact: true })).toBeVisible();
  await expect(page.getByText(/Đồng bộ Backend/)).toBeVisible();
  await stopServer();
  await expect(page.getByText(/Điều khiển bị khóa khi dữ liệu cũ/)).toBeVisible();
  await startServer();
  await expect(page.getByText("Socket.IO · Đã kết nối", { exact: true })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Đồng bộ Backend/)).toBeVisible();
  page.off("request", countPoll);
  report("Browser lifecycle and reconnect PASS");

  stage = "Charging";
  await page.locator(".drone-list").getByRole("button", { name: /UAV-03/ }).click();
  await click(page, "Sạc pin");
  await expect(page.getByRole("progressbar")).toBeVisible();
  await wait(async () => (await db.query("SELECT 1 FROM charging_sessions WHERE drone_id='uav-03' AND status='CHARGING' AND current_battery_pct>initial_battery_pct")).rowCount);
  await click(page, "Dừng sạc");
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  report("Charging PASS");

  stage = "Software Mission";
  const [created] = await Promise.all([
    page.waitForResponse(r => r.url() === backend + "/api/orders" && r.request().method() === "POST"),
    click(page, "Tạo đơn hàng"),
  ]);
  assert.equal(created.status(), 201);
  const order = await created.json();
  await page.getByLabel("Đơn đang chờ").selectOption(order.id);
  await click(page, "Phân công UAV-03");
  await click(page, "START");
  await wait(async () => (await missionState(order.id))?.snapshot?.flightState === "EN_ROUTE");
  await click(page, "PAUSE");
  await wait(async () => (await missionState(order.id))?.snapshot?.flightState === "PAUSED");
  await click(page, "RESUME");
  await click(page, "Đã bàn giao", 90000);
  await wait(async () => {
    const m = await missionState(order.id);
    return m?.status === "COMPLETED" && m.result === "DELIVERED" && m.confirmations === 1;
  }, 90000);
  report("Software Mission PASS");

  stage = "session reload and logout";
  await page.reload();
  await expect(button(page, "Đăng nhập")).toBeVisible();
  await login(page);
  if (!await button(page, "Đóng điều phối").isVisible()) await click(page, "Mở điều phối");
  await click(page, "Đăng xuất");
  await expect(button(page, "Đăng nhập")).toBeVisible();
  report("Browser reload and logout PASS");
  await login(page);
  await expireSession(page);
}

async function resourceSample(label) {
  const ticks = () => cpus().reduce(([total, idle], cpu) => [
    total + Object.values(cpu.times).reduce((a, b) => a + b, 0), idle + cpu.times.idle,
  ], [0, 0]);
  const [ta, ia] = ticks();
  await sleep(1000);
  const [tb, ib] = ticks();
  report("host sample", { label, usedMiB: Math.round((totalmem() - freemem()) / 1048576),
    cpuPct: Math.round((1 - (ib - ia) / (tb - ta)) * 100) });
}

try {
  await seed();
  stage = "Android origin";
  if (!existing) await checkOrigin();
  process.chdir(client);
  web = await preview({ root: client, envDir: false, build: { outDir: "../mobile/www" },
    preview: { host: "127.0.0.1", port: 5173, strictPort: true } });
  stage = "Mobile viewport login";
  await resourceSample("before Chromium");
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.goto(frontend);
  await login(page);
  await resourceSample("Mobile viewport with Cesium");
  if (existing) await expireSession(page);
  else await viewportTests(page);
  await browser.close();
  browser = undefined;
  await new Promise((done, fail) => web.httpServer.close(error => error ? fail(error) : done()));
  web = undefined;

  if (!existing) {
    stage = "Web regression";
    web = await createServer({ root: client, envDir: false, server: { host: "127.0.0.1" } });
    await web.listen();
    browser = await chromium.launch();
    const webPage = await browser.newPage();
    await webPage.goto(frontend);
    await login(webPage);
    await browser.close();
    browser = undefined;
    await web.close();
    web = undefined;
    report("Web regression PASS");
  }

  if (process.argv.includes("--desktop")) {
    stage = "Desktop regression";
    const electronEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
      /^(path|systemroot|systemdrive|windir|temp|tmp|appdata|localappdata|userprofile|programdata)$/i.test(key)));
    electron = await _electron.launch({ executablePath: desktopReq("electron"), args: [desktop],
      env: { ...electronEnv, UAV_DESKTOP_BACKEND_URL: backend } });
    const desktopPage = await electron.firstWindow();
    assert.equal(new URL(desktopPage.url()).protocol, "uav-desktop:");
    await login(desktopPage);
    await electron.close();
    electron = undefined;
    report("Desktop regression PASS");
  }
  await resourceSample("after closing browsers");
} catch (e) {
  // Browser diagnostics can include filled values. Only print the stage and error class.
  console.error(JSON.stringify({ stage, error: e.name, code: e.code }));
  process.exitCode = 1;
} finally {
  await electron?.close();
  await browser?.close();
  if (web?.close) await web.close();
  else web?.httpServer.close();
  await stopServer();
  await db?.end();
}
