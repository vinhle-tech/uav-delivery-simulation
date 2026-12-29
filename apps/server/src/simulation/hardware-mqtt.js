"use strict";
const path = require("node:path"),
  fs = require("node:fs");
const { randomUUID, createHash } = require("node:crypto");
const { createDeviceState } = require("../device-state");
const { createHardwareDevice } = require("./hardware-device");
const { traceStart } = require("./start-diagnostics");
function connectHardware(realtime, { owner, env = process.env } = {}) {
  const mqtt = require("mqtt"),
    dotenv = require("dotenv");
  const production = env.NODE_ENV === "production";
  if (production && !owner?.active()) throw new Error("Production MQTT requires runtime ownership");
  const cfg = production || env.MQTT_HOST ? env : dotenv.parse(fs.readFileSync(
    path.resolve(__dirname, "../../../../experiments/mqtt-spike/.env"),
  ));
  const host = cfg.MQTT_HOST,
    port = Number(cfg.MQTT_PORT || 8883),
    ns = env.MISSION_MQTT_NAMESPACE ?? (production ? "" : cfg.MQTT_NAMESPACE || "uav-solo-lab");
  if (
    !host ||
    !/^[A-Za-z0-9.-]+$/.test(host) ||
    !cfg.MQTT_USERNAME ||
    !cfg.MQTT_PASSWORD ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !/^[a-z0-9_-]{3,40}$/.test(ns)
  )
    throw Error("Invalid MQTT config");
  const prefix = `uav-delivery/${ns}/dev/uav-01`;
  const mayPublish = () => !owner || owner.active();
  let client;
  const state = createDeviceState({
    emit: (ev, data) => {
      if (ev === "device:ack" && data.lastCommand) {
        const c = data.lastCommand;

        console.log("[DEVICE COMMAND]", {
          commandId: c.commandId,
          value: c.value,
          status: c.status,
          reason: c.reason,
          bootId: c.bootId,
        });
      }

      if (ev === "device:status") {
        console.log("[DEVICE STATUS]", {
          status: data.status,
          brokerReady: data.brokerReady,
          mode: data.telemetry?.deviceMode,
          seq: data.telemetry?.seq,
        });
      }

      Promise.resolve(realtime.emit(ev, data)).catch(() => {});
    },
    publish: (cmd, done) => {
      if (!client?.connected || !mayPublish()) return done(Error("offline"));
      client.publish(
        `${prefix}/command`,
        JSON.stringify(cmd),
        { qos: 0, retain: false },
        err => {
          traceStart("mqtt.command.sent", { commandId: cmd.commandId, bootId: cmd.bootId, ok: !err });
          done(err);
        },
      );
    },
  });
  const hardware = createHardwareDevice({
    state,
    heartbeat: () => {
      if (client?.connected && state.snapshot().brokerReady && mayPublish())
        client.publish(`${prefix}/heartbeat`, "1", { qos: 0, retain: false });
    },
  });
  client = mqtt.connect(`mqtts://${host}:${port}`, {
    username: cfg.MQTT_USERNAME,
    password: cfg.MQTT_PASSWORD,
    clientId: production ? "uav" + createHash("sha256").update(prefix).digest("hex").slice(0, 20)
      : `uav-mission-${randomUUID().slice(0, 8)}`,
    rejectUnauthorized: true,
    clean: true,
    // The connect handler owns subscriptions so readiness follows its SUBACK on every connection.
    resubscribe: false,
    protocolVersion: 4,
    reconnectPeriod: production ? 0 : 5000,
    connectTimeout: 15000,
    queueQoSZero: false,
  });
  let epoch = 0, closed = false, reconnectTimer;
  client.on("connect", () => {
    const connectionEpoch = ++epoch;
    state.setReady(false);
    client.subscribe(
      [`${prefix}/telemetry`, `${prefix}/ack`],
      { qos: 0 },
      (err, g) => {
        if (closed || connectionEpoch !== epoch || !mayPublish() ||
            err || g?.length !== 2 || g.some((x) => x.qos === 128)) return;
        state.setReady(true);
        console.log("[MISSION MQTT] CONNECTED + SUBSCRIBED");
      },
    );
  });
  for (const e of ["close", "offline", "reconnect"])
    client.on(e, () => { epoch++; state.setReady(false); });
  if (production) client.on("close", () => {
    if (closed || reconnectTimer || !mayPublish()) return;
    reconnectTimer = setTimeout(async () => {
      reconnectTimer = null;
      if (await owner.verify() && !closed) client.reconnect();
    }, 5000);
    reconnectTimer.unref();
  });
  client.on("error", () => console.warn("[MISSION MQTT] Connection error"));
  client.on("message", (topic, payload, packet) => {
    if (closed || !mayPublish() || payload.length > 4096 || packet.retain) return;
    const isTelemetry = topic === prefix + "/telemetry";
    const timing = isTelemetry && process.env.MISSION_START_DIAGNOSTICS === "1";
    const subscriberAt = timing ? Date.now() : 0;
    const arrival = timing ? performance.now() : 0;
    try {
      const data = JSON.parse(payload.toString());
      if (isTelemetry) {
        const parsed = timing ? performance.now() : 0;
        const accepted = state.acceptTelemetry(data);
        if (timing) traceStart("mqtt.telemetry.processed", {
          subscriberAt, seq: Number.isSafeInteger(data?.seq) ? data.seq : undefined,
          parseMs: parsed - arrival, acceptMs: performance.now() - parsed, accepted,
        });
      }
      if (topic === `${prefix}/ack`) {
        traceStart("mqtt.ack.received", { schema: Number.isInteger(data?.schemaVersion) ? data.schemaVersion : undefined });
        state.acceptAck(data);
      }
    } catch {}
  });
  const timer = setInterval(() => {
    state.tick();
    hardware.pump();
  }, 500);
  timer.unref();
  let closing;
  return {
    hardware,
    close({ safeStop = true } = {}) {
      if (closed) return closing;
      closed = true;
      clearTimeout(reconnectTimer);
      clearInterval(timer);
      const device = hardware.status();
      if (safeStop && mayPublish() && (!production || device.missionId ||
          device.telemetry && device.telemetry.deviceMode !== "IDLE")) hardware.stop("SERVER_STOPPING");
      state.setReady(false);
      if (production) closing = new Promise(resolve => client.end(false, {}, resolve));
      else {
        client.end(true);
        closing = Promise.resolve();
      }
      return closing;
    },
  };
}
module.exports = { connectHardware };
