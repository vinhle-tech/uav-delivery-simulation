"use strict";

const { reject } = require("../middlewares/http");

const { HARDWARE_DRONE, isSoftwareDrone, requiresCommissioning, runtimeKind } = require("../simulation/runtime-fleet");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reason = (code, message) => ({ code, message });

function docked(drone, sample) {
  if (!drone.last_mission_id) return drone.initially_docked;
  const { home, snapshot } = drone;
  const saved = drone.recovery_dock;
  if (saved?.source === "SIMULATED_GROUND_RECOVERY" && recoveryHome(drone) &&
      (drone.id !== HARDWARE_DRONE ||
        (sample && saved.bootId === sample.bootId && sample.seq >= saved.seq)) &&
      saved.stationId === drone.station_id && saved.missionVersion === drone.mission_version &&
      saved.executionRevision === drone.execution_revision &&
      saved.position?.lat === home.lat && saved.position?.lon === home.lon &&
      saved.position?.altitudeM === home.altitudeM) return true;
  return drone.last_station_id === drone.station_id &&
    drone.last_mission_status === "COMPLETED" && drone.execution_status === "COMPLETED" &&
    home?.lat === Number(drone.latitude) && home?.lon === Number(drone.longitude) &&
    Number.isFinite(home.altitudeM) && snapshot?.droneId === drone.id &&
    snapshot?.missionId === drone.last_mission_id && snapshot?.flightState === "COMPLETED" &&
    snapshot?.speedMps === 0 && snapshot.position?.lat === home.lat &&
    snapshot.position?.lon === home.lon && snapshot.position?.altitudeM === home.altitudeM;
}

function recoveryHome(drone) {
  const {home, snapshot} = drone;
  return runtimeKind(drone.id) && drone.manually_recovered &&
    drone.last_station_id === drone.station_id && drone.last_mission_status === "FAILED" &&
    drone.execution_status === "FAILED" && snapshot?.missionId === drone.last_mission_id &&
    snapshot.droneId === drone.id && ["lat", "lon", "altitudeM"].every(k => Number.isFinite(snapshot.position?.[k])) &&
    home?.lat === Number(drone.latitude) && home?.lon === Number(drone.longitude) &&
    Number.isFinite(home.altitudeM) ? home : null;
}

function safetyBlock(drone) {
  if (drone.reserved || drone.flying) return reason("DRONE_HAS_MISSION", "UAV đang giữ chỗ hoặc thực hiện Mission.");
  if (drone.incident) return reason("DRONE_HAS_INCIDENT", "UAV có Incident chưa xử lý.");
  return null;
}

function hardwareSample(view) {
  const t = view?.telemetry;
  if (view?.status === "STALE") return { fault: "TELEMETRY_STALE" };
  if (!view?.brokerReady || view.status !== "ONLINE") return { fault: "DEVICE_OFFLINE" };
  if (view.hardwareFault || view.missionId || !t || t.schemaVersion !== 2 || t.deviceId !== HARDWARE_DRONE ||
      t.deviceMode !== "IDLE" || !t.imuReady || t.cargoLock !== "LOCKED" || t.motorPwm?.length !== 4 ||
      !t.motorPwm.every(x => x === 0) || !Number.isInteger(t.seq) || t.seq < 0 || !t.bootId ||
      !Number.isInteger(t.batterySimPct) || t.batterySimPct < 0 || t.batterySimPct > 100) {
    return { fault: "DEVICE_NOT_SAFE_AT_PAD" };
  }
  return { sample: t };
}

function hardwareAtPad(drone, sample) {
  if (drone.last_mission_id) return docked(drone, sample);
  const pad = drone.hardware_dock;
  return pad?.source === "SIMULATED_INITIAL_PAD" && pad.stationId === drone.station_id &&
    pad.lat === Number(drone.latitude) && pad.lon === Number(drone.longitude) && pad.bootId === sample.bootId;
}

function recoverableCharge(drone, session, active, view) {
  const { sample } = hardwareSample(view);
  return drone.id === HARDWARE_DRONE && drone.status === "EMERGENCY" && !active &&
    !safetyBlock(drone) && session?.status === "INTERRUPTED" && session.stop_reason === "SAFETY_INTERLOCK" &&
    session.station_id === drone.station_id && session.matches_drone_update &&
    !!sample && hardwareAtPad(drone, sample);
}

function startBlock(drone, session, target, view) {
  const hw = drone.id === HARDWARE_DRONE;
  if (!isSoftwareDrone(drone.id) && (!hw || !view)) return reason("CHARGING_NOT_SUPPORTED", "UAV chưa hỗ trợ sạc tại trạm.");
  if (session) return reason("CHARGING_ACTIVE", "UAV đang có phiên sạc.");
  const interlock = safetyBlock(drone);
  if (interlock) return interlock;
  if (drone.status !== "AVAILABLE") return reason("DRONE_NOT_AVAILABLE", "UAV chưa sẵn sàng để sạc.");
  const { sample, fault } = hw ? hardwareSample(view) : {};
  if (fault) return reason(fault, "Chờ ESP32 ONLINE và an toàn tại trạm.");
  if (!(hw ? hardwareAtPad(drone, sample) : docked(drone))) return reason("DOCK_NOT_VERIFIED", "Chưa xác minh UAV đã hạ cánh tại trạm.");
  if ((hw ? sample.batterySimPct : Number(drone.battery_pct)) >= target)
    return reason("CHARGING_TARGET_REACHED", "Pin đã đạt mức mục tiêu.");
  return null;
}

const pct = value => typeof value === "number" && Number.isFinite(value) &&
  value > 0 && value <= 100 && Number(value.toFixed(2)) === value;

function batteryAt(session, now) {
  const elapsed = Math.max(0, now - new Date(session.started_at));
  const initial = Math.round(Number(session.initial_battery_pct) * 100);
  const rate = Math.round(Number(session.rate_pct_per_minute) * 100);
  const gained = Math.floor(elapsed * rate / 60_000);
  return Math.max(Number(session.current_battery_pct),
    Math.min(Number(session.target_battery_pct), (initial + gained) / 100));
}

function present(session) {
  if (!session) return null;
  const current = Number(session.current_battery_pct);
  const target = Number(session.target_battery_pct);
  const rate = Number(session.rate_pct_per_minute);
  const hardware = session.drone_id === HARDWARE_DRONE;
  return { ...session, initial_battery_pct: Number(session.initial_battery_pct),
    current_battery_pct: current, target_battery_pct: target, source: hardware ? "ESP32_ADC" : "SOFTWARE",
    rate_pct_per_minute: hardware ? null : rate,
    estimated_seconds: !hardware && session.status === "CHARGING" ? Math.ceil((target - current) * 60 / rate) : null };
}

function createChargingService({ store, rate = 10, clock = db => store.now(db), hardware, uptime = process.uptime }) {
  if (!pct(rate)) throw new Error("STATION_CHARGE_PCT_PER_MINUTE must be 0.01–100 with at most two decimals");

  async function context(db, id) {
    const drone = await store.context(db, id);
    if (!drone) reject(404, "DRONE_NOT_FOUND", "Không tìm thấy UAV.");
    return drone;
  }

  async function lock(db, id) {
    if (!await store.lockDrone(db, id)) reject(404, "DRONE_NOT_FOUND", "Không tìm thấy UAV.");
    return context(db, id);
  }

  async function settle(db, drone, session, actor = null) {
    if (session.status !== "CHARGING") return present(session);
    const now = new Date(Math.max(new Date(session.updated_at).getTime(), (await clock(db)).getTime()));
    const hw = drone.id === HARDWARE_DRONE;
    const current = Number(session.current_battery_pct);
    const target = Number(session.target_battery_pct);
    if (drone.status !== "CHARGING" || drone.station_id !== session.station_id || safetyBlock(drone) ||
        Number(drone.battery_pct) !== current || (!hw && (!isSoftwareDrone(drone.id) || !docked(drone)))) {
      return interrupt(db, drone, session, now, "SAFETY_INTERLOCK", actor);
    }
    let battery, observed;
    if (hw) {
      const view = hardware?.status();
      // The existing device freshness window bounds startup reattachment; no progress is inferred while waiting.
      if (!actor && view && !view.telemetry && uptime() < 8) return present(session);
      const { sample, fault } = hardwareSample(view);
      if (fault) return interrupt(db, drone, session, now, fault, actor);
      const cursor = await store.hardwareCursor(db, session);
      if (!cursor || cursor.boot_id !== sample.bootId) return interrupt(db, drone, session, now, "DEVICE_REBOOTED", actor);
      if (!hardwareAtPad(drone, sample)) return interrupt(db, drone, session, now, "DOCK_NOT_VERIFIED", actor);
      if (sample.seq < Number(cursor.seq)) return interrupt(db, drone, session, now, "TELEMETRY_OUT_OF_ORDER", actor);
      if (sample.seq > Number(cursor.seq)) {
        const belowTolerance = current - sample.batterySimPct > 2;
        const consecutive = sample.seq === Number(cursor.seq) + 1;
        const dropCount = belowTolerance ? (consecutive ? Number(cursor.drop_count || 0) : 0) + 1 : 0;
        const evidence = { bootId:sample.bootId, seq:sample.seq, adcBatteryPct:sample.batterySimPct,
          previousBatteryPct:current, dropCount };
        if (dropCount >= 3) return interrupt(db, drone, session, now, "ADC_DECREASED", actor, evidence);
        if (sample.batterySimPct > current) observed = sample;
        else if (dropCount || cursor.drop_count) await store.audit(db, session, "CHARGING_ADC_CHECK", null, evidence);
      }
      battery = observed ? Math.min(target, observed.batterySimPct) : current;
    } else {
      battery = batteryAt(session, now);
    }
    const complete = battery === target;
    const status = complete ? "COMPLETED" : actor ? "STOPPED" : "CHARGING";
    if (status === "CHARGING" && battery === Number(session.current_battery_pct)) return present(session);
    const stopReason = complete ? "TARGET_REACHED" : actor ? "OPERATOR_STOP" : null;
    const next = await store.update(db, session.id, battery, status, stopReason, status === "STOPPED" ? actor : null, now);
    await store.updateDrone(db, drone.id, status === "CHARGING" ? "CHARGING" : "AVAILABLE", observed?.batterySimPct ?? battery, now);
    const adc = observed && { bootId: observed.bootId, seq: observed.seq, adcBatteryPct: observed.batterySimPct };
    if (adc) await store.audit(db, next, "CHARGING_ADC_ACCEPTED", null, adc);
    if (stopReason) await store.audit(db, next, "CHARGING_" + status, status === "STOPPED" ? actor : null, { reason: stopReason, ...adc });
    return present(next);
  }

  async function interrupt(db, drone, session, now, detail, actor, evidence = {}) {
    const sample = drone.id === HARDWARE_DRONE ? hardware?.status()?.telemetry : null;
    const observation = drone.id === HARDWARE_DRONE ? { bootId:sample?.bootId ?? null,
      seq:sample?.seq ?? null, adcBatteryPct:sample?.batterySimPct ?? null,
      previousBatteryPct:Number(session.current_battery_pct) } : {};
    const next = await store.update(db, session.id, session.current_battery_pct, "INTERRUPTED", "SAFETY_INTERLOCK", null, now);
    if (drone.status === "CHARGING") await store.updateDrone(db, drone.id, "EMERGENCY", drone.battery_pct, now);
    await store.audit(db, next, "CHARGING_INTERRUPTED", actor, { reason: detail, ...observation, ...evidence });
    return present(next);
  }

  async function findSession(db, id, sessionId) {
    if (typeof sessionId !== "string" || !uuid.test(sessionId)) reject(400, "INVALID_CHARGING_SESSION", "ID phiên sạc không hợp lệ.");
    const session = await store.session(db, sessionId);
    if (session?.drone_id !== id) reject(404, "CHARGING_SESSION_NOT_FOUND", "Không tìm thấy phiên sạc của UAV.");
    return session;
  }

  return {
    async status(id) {
      // Keep Fleet, eligibility and session reads consistent without waiting on a flight's row lock.
      return store.transaction(async db => {
        const drone = await context(db, id);
        const active = await store.active(db, id);
        const view = id === HARDWARE_DRONE ? hardware?.status() : undefined;
        const blocked = startBlock(drone, active, 100, view);
        const latest = active || await store.latest(db, id);
        const lastFault = latest?.status === "INTERRUPTED" ? await store.interruption(db, latest) : null;
        return { drone_id: id, status: drone.status, battery_pct: Number(drone.battery_pct),
          station_id: drone.station_id, can_start: !blocked, blocked, active_session: present(active),
          dock_verified: !safetyBlock(drone) && (id === HARDWARE_DRONE
            ? !!hardwareSample(view).sample && hardwareAtPad(drone, view.telemetry) : !!docked(drone)),
          connection: id === HARDWARE_DRONE ? view?.status ?? "OFFLINE" : null,
          last_session: present(latest), last_fault: lastFault?.reason ?? null,
          hardware_dock_initializable: id === HARDWARE_DRONE && !drone.last_mission_id && blocked?.code === "DOCK_NOT_VERIFIED",
          recoverable_charge_id: recoverableCharge(drone, latest, active, view) ? latest.id : null,
          dock_recovery_mission_id: blocked?.code === "DOCK_NOT_VERIFIED" && recoveryHome(drone) ? drone.last_mission_id : null };
      }, { readOnly: true });
    },
    async recoverCharge(id, sessionId, actor) {
      return store.transaction(async db => {
        const drone = await lock(db, id);
        const session = await store.latest(db, id);
        const active = await store.active(db, id);
        const now = await clock(db);
        const view = hardware?.status();
        if (session?.id !== sessionId || !recoverableCharge(drone, session, active, view))
          reject(409, "CHARGING_RECOVERY_NOT_ALLOWED", "UAV chưa đủ điều kiện khôi phục sau sạc.");
        const sample = view.telemetry;
        await store.updateDrone(db, id, "AVAILABLE", sample.batterySimPct, now);
        await store.audit(db, session, "CHARGING_RECOVERED", actor, {
          bootId:sample.bootId, seq:sample.seq, adcBatteryPct:sample.batterySimPct,
          previousBatteryPct:Number(drone.battery_pct), before:"EMERGENCY", after:"AVAILABLE"
        });
        return { status:"AVAILABLE", sessionId };
      });
    },
    async commissionSoftware(id, body, actor) {
      if (body?.confirmSimulatedPlacement !== true || typeof body.stationId !== "string" ||
          Object.keys(body).some(key => !["stationId", "confirmSimulatedPlacement"].includes(key))) {
        reject(400, "INVALID_COMMISSIONING", "Cần xác nhận đặt UAV mô phỏng tại trạm.");
      }
      return store.transaction(async db => {
        const drone = await lock(db, id);
        if (!requiresCommissioning(id) || drone.station_id !== body.stationId ||
            drone.has_mission_history || safetyBlock(drone) || await store.active(db, id)) {
          reject(409, "COMMISSIONING_NOT_ALLOWED", "UAV không đủ điều kiện kích hoạt tại trạm.");
        }
        if (drone.status === "AVAILABLE" && drone.initially_docked) return { replayed: true };
        if (drone.status !== "MAINTENANCE" || drone.initially_docked)
          reject(409, "COMMISSIONING_NOT_ALLOWED", "Cần UAV MAINTENANCE chưa kích hoạt.");
        const now = await clock(db);
        const event = await store.commissionSoftware(db, drone, actor, now);
        await store.updateDrone(db, id, "AVAILABLE", drone.battery_pct, now);
        return { event_id: event.id, replayed: false };
      });
    },
    async initializeHardwareDock(id, body, actor) {
      if (body?.confirmInitialSimPad !== true || Object.keys(body).length !== 1)
        reject(400, "INVALID_DOCK_RECOVERY", "Cần xác nhận UAV mô phỏng được đặt tại bãi trạm ban đầu.");
      return store.transaction(async db => {
        const drone = await lock(db, id);
        const { sample } = hardwareSample(hardware?.status());
        if (id !== HARDWARE_DRONE || !sample || drone.last_mission_id || drone.status !== "AVAILABLE" ||
            safetyBlock(drone) || await store.active(db, id)) {
          reject(409, "DOCK_RECOVERY_NOT_ALLOWED", "Chỉ xác nhận vị trí khởi tạo khi UAV chưa bay và ESP32 an toàn.");
        }
        if (hardwareAtPad(drone, sample)) return { docked: true, replayed: true };
        const event = await store.hardwareDock(db, drone, actor, sample);
        return { docked: true, replayed: false, event_id: event.id };
      });
    },
    async recoverDock(id, body, actor) {
      if (body?.confirmSimulationRecovery !== true || typeof body.missionId !== "string" ||
          Object.keys(body).some(key => !["missionId", "confirmSimulationRecovery"].includes(key))) {
        reject(400, "INVALID_DOCK_RECOVERY", "Cần xác nhận thu hồi mô phỏng và Mission ID.");
      }
      return store.transaction(async db => {
        const drone = await lock(db, id);
        const safety = safetyBlock(drone);
        if (safety) reject(409, safety.code, safety.message);
        const home = recoveryHome(drone);
        if (!home || body.missionId !== drone.last_mission_id ||
            drone.status !== "AVAILABLE" || await store.active(db, id)) {
          reject(409, "DOCK_RECOVERY_NOT_ALLOWED", "Không thể thu hồi UAV này trong trạng thái hiện tại.");
        }
        const now = await clock(db);
        const hardwareRecovery = id === HARDWARE_DRONE;
        const { sample, fault } = hardwareRecovery ? hardwareSample(hardware?.status()) : {};
        if (fault) reject(409, fault, "Cần telemetry ESP32 hợp lệ và an toàn để thu hồi UAV-01.");
        if (docked(drone, sample)) return { docked: true, replayed: true };
        const event = await store.recordDock(db, drone, actor, home, now, sample);
        return { docked: true, replayed: false, event_id: event.id };
      });
    },
    async start(id, body, actor) {
      const sessionId = body?.sessionId;
      const target = body?.targetBatteryPct === undefined ? 100 : body.targetBatteryPct;
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["sessionId", "targetBatteryPct"].includes(key)) ||
          typeof sessionId !== "string" || !uuid.test(sessionId) || !pct(target)) {
        reject(400, "INVALID_CHARGING_REQUEST", "Cần sessionId UUID và mức pin mục tiêu lớn hơn 0, tối đa 100%.");
      }
      return store.transaction(async db => {
        const drone = await lock(db, id);
        const saved = await store.session(db, sessionId);
        if (saved) {
          if (saved.drone_id !== id || saved.initiated_by !== actor || Number(saved.target_battery_pct) !== target) {
            reject(409, "CHARGING_SESSION_ID_CONFLICT", "ID phiên đã được dùng với yêu cầu khác.");
          }
          return { session: present(saved), replayed: true };
        }
        const view = id === HARDWARE_DRONE ? hardware?.status() : undefined;
        const blocked = startBlock(drone, await store.active(db, id), target, view);
        if (blocked) reject(409, blocked.code, blocked.message);
        const now = await clock(db);
        const sample = view?.telemetry;
        const initial = sample?.batterySimPct ?? drone.battery_pct;
        const session = await store.insert(db, sessionId, { ...drone, battery_pct: initial }, target, rate, now, actor);
        await store.updateDrone(db, id, "CHARGING", initial, now);
        await store.audit(db, session, "CHARGING_STARTED", actor, sample
          ? { source: "ESP32_ADC", bootId: sample.bootId, seq: sample.seq, adcBatteryPct: initial }
          : { source: "SOFTWARE" });
        return { session: present(session), replayed: false };
      });
    },
    async get(id, sessionId) {
      return present(await findSession(null, id, sessionId));
    },
    async history(id, limit, offset) {
      await context(null, id);
      return (await store.history(id, limit, offset)).map(present);
    },
    async stop(id, sessionId, actor) {
      return store.transaction(async db => {
        const drone = await lock(db, id);
        return settle(db, drone, await findSession(db, id, sessionId), actor);
      });
    },
    async tick({ id, drone_id }) {
      return store.transaction(async db => {
        const drone = await lock(db, drone_id);
        return settle(db, drone, await findSession(db, drone_id, id));
      });
    },
  };
}

module.exports = { createChargingService, batteryAt };
