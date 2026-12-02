"use strict";

const backendOrigin = () => {
  const invalid = () => new Error("UAV_DESKTOP_BACKEND_URL phải là HTTPS origin hoặc HTTP loopback.");
  let url;
  try {
    url = new URL(process.env.UAV_DESKTOP_BACKEND_URL ?? "http://127.0.0.1:3000");
  } catch {
    throw invalid();
  }
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw invalid();
  }
  return url.origin;
};

function contentPolicy(backend, dev = false) {
  const socket = backend.replace(/^http/, "ws");
  const scripts = dev ? "'self' 'unsafe-inline' 'wasm-unsafe-eval'" : "'self' 'wasm-unsafe-eval'";
  const hotReload = dev ? " ws://127.0.0.1:5173" : "";
  return [
    "default-src 'none'",
    "script-src " + scripts,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://tile.openstreetmap.org",
    "font-src 'self' data:",
    "connect-src 'self' " + backend + " " + socket + " https://tile.openstreetmap.org" + hotReload,
    "worker-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

module.exports = { backendOrigin, contentPolicy };
