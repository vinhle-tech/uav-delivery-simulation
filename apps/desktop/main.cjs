"use strict";

const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, protocol, safeStorage, session, shell } = require("electron");
const { backendOrigin, contentPolicy } = require("./config.cjs");

const scheme = "uav-desktop";
const appUrl = scheme + "://app/";
const osmCopyright = "https://www.openstreetmap.org/copyright";
protocol.registerSchemesAsPrivileged([{
  scheme,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}]);

function serveRenderer(backend) {
  const renderer = path.join(__dirname, "renderer");
  protocol.handle(scheme, async request => {
    try {
      const url = new URL(request.url);
      if (url.host !== "app" || url.username || url.password || request.method !== "GET") {
        return new Response(null, { status: 403 });
      }
      const pathname = decodeURIComponent(url.pathname);
      const entry = pathname === "/" ? "index.html" : pathname.slice(1);
      if (!entry.split("/").every(part => /^[A-Za-z0-9_.@-]+$/.test(part) && !part.endsWith("."))) {
        return new Response(null, { status: 404 });
      }
      const response = await net.fetch(pathToFileURL(path.join(renderer, entry)).href);
      const headers = new Headers(response.headers);
      headers.set("Content-Security-Policy", contentPolicy(backend));
      headers.set("X-Content-Type-Options", "nosniff");
      return new Response(response.body, { status: response.status, headers });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

function identifyMapTileRequests(desktopSession) {
  const userAgent = `UAVDeliverySystem/${app.getVersion()} (+https://uav-delivery-system.vercel.app/)`;
  const filter = { urls: ["https://tile.openstreetmap.org/*"] };
  const isTile = ({ method, url }) => method === "GET" && /^\/\d+\/\d+\/\d+\.png$/.test(new URL(url).pathname);
  desktopSession.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
    const headers = details.requestHeaders;
    if (isTile(details)) {
      for (const name of Object.keys(headers)) {
        if (["user-agent", "referer"].includes(name.toLowerCase())) delete headers[name];
      }
      headers["User-Agent"] = userAgent;
    }
    callback({ requestHeaders: headers });
  });
  desktopSession.webRequest.onHeadersReceived(filter, (details, callback) => {
    // OSM can return an error image with HTTP 200 and an x-blocked header.
    const blocked = isTile(details) &&
      Object.keys(details.responseHeaders ?? {}).some(name => name.toLowerCase() === "x-blocked");
    callback({ cancel: blocked });
  });
}

let window;
function registerSessionVault() {
  const file = path.join(app.getPath("userData"), "remembered-session.bin");
  async function store(value) {
    const bytes = await safeStorage.encryptStringAsync(value);
    const temp = file + ".tmp";
    try {
      fs.writeFileSync(temp, bytes, { mode: 0o600 });
      fs.renameSync(temp, file);
    } finally { fs.rmSync(temp, { force: true }); }
  }
  ipcMain.handle("uav:session-vault", async (event, action, value) => {
    if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame ||
        event.senderFrame.url !== appUrl) throw new Error("Session vault origin denied");
    if (action === "clear") {
      fs.rmSync(file, { force: true });
      return null;
    }
    if (action === "read" && !fs.existsSync(file)) return null;
    if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error("Session vault encryption unavailable");
    if (action === "read") {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(fs.readFileSync(file));
      if (shouldReEncrypt) await store(result);
      return result;
    }
    if (action === "write" && typeof value === "string" && Buffer.byteLength(value) <= 1024) {
      await store(value);
      return null;
    }
    throw new Error("Invalid session vault request");
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setName("UAV Delivery System");
  app.setAppUserModelId("uav.delivery.desktop");
  app.on("second-instance", () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(async () => {
    nativeTheme.themeSource = "light";
    const cloudSettings = path.join(__dirname, "deployment-origin.json");
    const backend = app.isPackaged && fs.existsSync(cloudSettings)
      ? backendOrigin(JSON.parse(fs.readFileSync(cloudSettings,"utf8")).origin || "", {cloud:true})
      : backendOrigin();
    const dev = !app.isPackaged && process.env.UAV_DESKTOP_DEV === "1";
    const desktopSession = session.defaultSession;
    identifyMapTileRequests(desktopSession);
    if (!dev) registerSessionVault();
    desktopSession.setPermissionCheckHandler(() => false);
    desktopSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    desktopSession.on("will-download", event => event.preventDefault());
    if (!dev) serveRenderer(backend);
    window = new BrowserWindow({
      title: "UAV Delivery System", width: 1440, height: 900, minWidth: 900, minHeight: 600,
      backgroundColor: "#ffffff",
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        additionalArguments: ["--uav-backend-origin=" + backend, ...(!dev ? ["--uav-session-vault"] : [])],
        nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true,
      },
    });
    window.webContents.setWindowOpenHandler(({ url }) => {
      if (url === osmCopyright) void shell.openExternal(osmCopyright).catch(() => {});
      return { action: "deny" };
    });
    for (const event of ["will-navigate", "will-frame-navigate", "will-redirect", "will-attach-webview"]) {
      window.webContents.on(event, e => e.preventDefault());
    }
    window.on("closed", () => { window = undefined; });
    await window.loadURL(dev ? "http://127.0.0.1:5173/" : appUrl);
  }).catch(() => {
    dialog.showErrorBox("UAV Delivery System", "Không thể mở ứng dụng. Kiểm tra Backend URL và bản build Renderer.");
    app.quit();
  });
}
