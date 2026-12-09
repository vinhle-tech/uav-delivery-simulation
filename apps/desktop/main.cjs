"use strict";

const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { app, BrowserWindow, dialog, nativeTheme, net, protocol, session } = require("electron");
const { backendOrigin, contentPolicy } = require("./config.cjs");

const scheme = "uav-desktop";
const appUrl = scheme + "://app/";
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

let window;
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
    const backend = backendOrigin();
    const dev = !app.isPackaged && process.env.UAV_DESKTOP_DEV === "1";
    const desktopSession = session.defaultSession;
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
        additionalArguments: ["--uav-backend-origin=" + backend],
        nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true,
      },
    });
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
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
