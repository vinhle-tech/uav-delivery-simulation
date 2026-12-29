"use strict";

const HARDWARE_DRONE = "uav-01";
const SOFTWARE_DRONES = Object.freeze(["uav-02", "uav-03"]);
const requiresCommissioning = id => id === "uav-03";
const isSoftwareDrone = id => SOFTWARE_DRONES.includes(id);
const runtimeKind = id => id === HARDWARE_DRONE ? "HARDWARE" : isSoftwareDrone(id) ? "SOFTWARE" : null;

module.exports = { HARDWARE_DRONE, SOFTWARE_DRONES, isSoftwareDrone, requiresCommissioning, runtimeKind };
