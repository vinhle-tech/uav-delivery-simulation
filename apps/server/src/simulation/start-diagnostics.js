"use strict";

function traceStart(event, detail) {
  if (process.env.MISSION_START_DIAGNOSTICS !== "1") return;
  console.log("[START TRACE]", JSON.stringify({ at: Date.now(), event, ...detail }));
}

function traceId(value) {
  return typeof value === "string" && /^[a-z0-9_-]{1,128}$/i.test(value) ? value : undefined;
}

function deviceEvidence(state) {
  const t = state.telemetry;
  return {
    status: state.status,
    brokerReady: state.brokerReady,
    seq: t?.seq,
    uptimeMs: t?.uptimeMs,
    bootId: t?.bootId,
    mode: t?.deviceMode,
    pwm: t?.motorPwm,
    imuReady: t?.imuReady,
    battery: t?.batterySimPct,
    cargo: t?.cargoLock,
    receivedAt: state.receivedAt,
    telemetryAgeMs: state.receivedAt === null ? null : Date.now() - state.receivedAt,
    rejection: state.lastTelemetryRejection,
  };
}

module.exports = { traceStart, deviceEvidence, traceId };
