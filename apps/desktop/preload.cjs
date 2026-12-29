"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const prefix = "--uav-backend-origin=";
const argument = process.argv.find(value => value.startsWith(prefix));
contextBridge.exposeInMainWorld("uavDesktop", Object.freeze({
  backendOrigin: argument?.slice(prefix.length),
}));
if (process.argv.includes("--uav-session-vault")) {
  contextBridge.exposeInMainWorld("uavNativeSession", Object.freeze({
    read: () => ipcRenderer.invoke("uav:session-vault", "read"),
    write: value => ipcRenderer.invoke("uav:session-vault", "write", value),
    clear: () => ipcRenderer.invoke("uav:session-vault", "clear"),
  }));
}
