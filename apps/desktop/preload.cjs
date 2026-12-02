"use strict";

const { contextBridge } = require("electron");

const prefix = "--uav-backend-origin=";
const argument = process.argv.find(value => value.startsWith(prefix));
contextBridge.exposeInMainWorld("uavDesktop", Object.freeze({
  backendOrigin: argument?.slice(prefix.length),
}));
