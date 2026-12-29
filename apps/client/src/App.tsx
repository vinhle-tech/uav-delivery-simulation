import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { io } from "socket.io-client";
import AuthGate, { AccountBar } from "./auth/AuthGate";
import { authClient, authFetch, BASE } from "./auth/session";
import { useAuth } from "./auth/useAuth";
import MissionMap from "./mission/MissionMap";
import { distanceM } from "@uav/simulation-core";
import {
  active,
  chooseMission,
  commands,
  canConfirmSuccess,
  envelope,
  json,
  readyDevice,
  type Command,
  type Drone,
  type Order,
  type Mission,
  type Execution,
  type Device,
  type Incident,
  type DeliveryPoint,
} from "./mission/mission-client";
import "./mission/mission.css";
type ChargingSession = {
  id: string;
  initial_battery_pct: number;
  current_battery_pct: number;
  target_battery_pct: number;
  estimated_seconds: number | null;
  status: "CHARGING" | "COMPLETED" | "STOPPED" | "INTERRUPTED";
};
type ChargingState = {
  can_start: boolean;
  blocked: { message: string } | null;
  active_session: ChargingSession | null;
  dock_recovery_mission_id: string | null;
  hardware_dock_initializable: boolean;
  recoverable_charge_id?: string | null;
  dock_verified: boolean;
  connection: string | null;
  last_session: ChargingSession | null;
  last_fault: string | null;
};
const chargingPath = (id: string) => "/api/drones/" + id + "/charging";
type Fleet = {
  drones: Drone[];
  orders: Order[];
  missions: Mission[];
  executions: Execution[];
  incidents: Incident[];
  device: Device | null;
  charging: Record<string, { state: ChargingState | null; error: string }>;
  readAt: number;
};
const empty: Fleet = {
  drones: [],
  orders: [],
  missions: [],
  executions: [],
  incidents: [],
  device: null,
  charging: {},
  readAt: 0,
};
const post = <T,>(path: string, body: object) =>
  json<T>(authFetch, path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
const describe = (e: unknown) => (e instanceof Error ? e.message : String(e));
function statusTone(value: unknown) {
  switch (value) {
    case "AVAILABLE": case "ONLINE": case "COMPLETED": case "DELIVERED": case "ACK": return "success";
    case "BUSY": case "RESERVED": case "ASSIGNED": case "IN_PROGRESS": case "IN_DELIVERY":
    case "ACTIVE": case "EN_ROUTE": case "RETURNING": case "TAKEOFF": case "LANDING": case "CHARGING": return "active";
    case "PAUSED": case "WARNING": case "STALE": case "LOW_BATTERY":
    case "MAINTENANCE": case "WAITING_FOR_HANDOVER": return "warning";
    case "EMERGENCY": case "FAILED": case "DELIVERY_FAILED": case "INTERRUPTED":
    case "CRITICAL": case "SAFE_STOP": case "NACK": return "error";
    case "OFFLINE": return "offline";
  }
}
function StatusValue({ value, tone }: { value: ReactNode; tone?: string }) {
  const color = tone ?? statusTone(value);
  return <b className={color ? "status-chip" : undefined} data-tone={color}>{value ?? "—"}</b>;
}
export default function App() {
  return (
    <AuthGate>
      <Dashboard />
    </AuthGate>
  );
}
function Dashboard() {
  const isAdmin = useAuth().session?.user.role === "ADMIN";
  const [menuOpen, setMenuOpen] = useState(() => history.state?.uavMenu === true);
  const [foreground, setForeground] = useState(() => !document.hidden);
  const [catalog, setCatalog] = useState<{
    status: "loading" | "ready" | "error";
    points: DeliveryPoint[];
    error?: string;
  }>({ status: "loading", points: [] });
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [pointId, setPointId] = useState("");
  const [fleet, setFleet] = useState<Fleet>(empty),
    [selected, setSelected] = useState("uav-01"),
    [orderId, setOrderId] = useState(""),
    [weight, setWeight] = useState("0.8"),
    [notice, setNotice] = useState(""),
    [pollError, setPollError] = useState(""),
    [mapError, setMapError] = useState(""),
    [busy, setBusy] = useState(false),
    [socketUp, setSocketUp] = useState(false),
    [clock, setClock] = useState(Date.now());
  const inAction = useRef(false),
    alive = useRef(false),
    generation = useRef(0);
  useEffect(() => {
    alive.current = true;
    let nativeActive = true;
    const syncVisibility = () => setForeground(nativeActive && !document.hidden);
    const syncNative = (event: Event) => {
      nativeActive = (event as CustomEvent<boolean>).detail === true;
      syncVisibility();
    };
    const syncMenu = () => setMenuOpen(history.state?.uavMenu === true);
    document.addEventListener("visibilitychange", syncVisibility);
    window.addEventListener("uav:app-active", syncNative);
    window.addEventListener("popstate", syncMenu);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", syncVisibility);
      window.removeEventListener("uav:app-active", syncNative);
      window.removeEventListener("popstate", syncMenu);
    };
  }, []);
  useEffect(() => {
    if (!foreground) return;
    const request = new AbortController();
    setCatalog(current => ({ status: "loading", points: current.points }));
    void json<DeliveryPoint[]>(authFetch, "/api/delivery-points", {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
    }).then(points => {
      if (!request.signal.aborted) setCatalog({ status: "ready", points });
    }).catch(error => {
      if (!request.signal.aborted)
        setCatalog(current => ({ status: "error", points: current.points, error: describe(error) }));
    });
    return () => request.abort();
  }, [foreground, catalogAttempt]);
  useEffect(() => {
    if (!foreground) {
      setFleet(f => ({ ...f, readAt: 0 }));
      setSocketUp(false);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const requests = new AbortController();
    const get = <T,>(path: string) => json<T>(authFetch, path, {
      signal: AbortSignal.any([requests.signal, AbortSignal.timeout(12000)]),
    });
    const clockTimer = setInterval(() => setClock(Date.now()), 500);
    async function poll() {
      timer = undefined;
      const gen = generation.current;
      try {
        const [drones, orders, missions, incidents] = await Promise.all([
          get<Drone[]>("/api/drones"),
          get<Order[]>("/api/orders"),
          get<Mission[]>("/api/missions"),
          get<Incident[]>("/api/incidents"),
        ]);
        const ids = drones
          .filter(d => d.runtime_kind)
          .map(d => chooseMission(missions, d.id))
          .filter((m): m is Mission => !!m);
        const [charging, executions, device] = await Promise.all([
          Promise.all(drones.filter(d => d.runtime_enabled).map(async ({id}) => [id, await get<ChargingState>(chargingPath(id)).then(
            (state) => ({ state, error: "" }),
            (e: unknown) => ({ state: null, error: describe(e) }),
          )] as const)),
          Promise.all(ids.map(m => get<Execution>("/api/missions/" + encodeURIComponent(m.id) + "/execution"))),
          drones.some(d => d.runtime_kind === "HARDWARE" && d.runtime_enabled)
            ? get<Device>("/api/devices/uav-01").catch(() => null)
            : Promise.resolve(null),
        ]);
        if (!cancelled && gen === generation.current) {
          setFleet({
            drones,
            orders,
            missions,
            incidents,
            device,
            charging: Object.fromEntries(charging),
            executions,
            readAt: Date.now(),
          });
          setPollError("");
        }
      } catch (e) {
        if (!cancelled && gen === generation.current) setPollError(describe(e));
      } finally {
        if (!cancelled) timer = setTimeout(poll, 1000);
      }
    }
    const socket = io(BASE, {
      autoConnect: false,
      auth: cb => cb({ token: authClient.getSnapshot().session?.accessToken }),
    });
    socket.on("connect", () => {
      setSocketUp(true);
      // Reuse the polling loop, including after a reconnect.
      if (timer !== undefined) {
        clearTimeout(timer);
        void poll();
      }
    });
    socket.on("disconnect", () => setSocketUp(false));
    let token = authClient.getSnapshot().session?.accessToken;
    const unsubscribe = authClient.subscribe(() => {
      const next = authClient.getSnapshot().session?.accessToken;
      if (next === token) return;
      token = next;
      socket.disconnect();
      if (next) socket.connect();
    });
    socket.connect();
    void poll();
    return () => {
      cancelled = true;
      requests.abort();
      clearTimeout(timer);
      clearInterval(clockTimer);
      unsubscribe();
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [foreground]);
  const drone = fleet.drones.find((d) => d.id === selected),
    mission = chooseMission(fleet.missions, selected),
    execution = fleet.executions.find((e) => e.mission_id === mission?.id),
    device = fleet.device,
    snapshot = execution?.snapshot;
  const fresh = foreground && !!fleet.readAt && clock - fleet.readAt < 5000 && !pollError;
  const pending = fleet.orders.filter((o) => o.status === "PENDING");
  const pointsById = useMemo(() => new Map(catalog.points.map(point => [point.id, point])), [catalog.points]);
  const orderDestination = (id: string) => pointsById.get(id)?.name ?? id;
  const chosenPoint = pointsById.get(pointId);
  const station = fleet.drones.find(d => d.station_id === "station-01");
  const missionPointId = execution?.delivery_point_id
    ?? fleet.orders.find(o => o.id === mission?.order_id)?.delivery_point_id;
  const missionPoint = execution?.config?.delivery
    ?? (missionPointId ? pointsById.get(missionPointId) : undefined);
  const previewDistance = chosenPoint && station ? distanceM(
    { lat: Number(station.latitude), lon: Number(station.longitude), altitudeM: 0 },
    { lat: chosenPoint.latitude, lon: chosenPoint.longitude, altitudeM: 0 },
  ) : null;
  const effectiveOrder = pending.some((o) => o.id === orderId)
    ? orderId
    : (pending[0]?.id ?? "");
  const charging = fleet.charging[selected]?.state;
  const dockedIds = useMemo(() => fleet.drones.filter(d => fleet.charging[d.id]?.state?.dock_verified).map(d => d.id), [fleet.drones, fleet.charging]);
  const runtime = drone?.runtime_enabled ? drone.runtime_kind : null;
  const selectedHardware = drone?.runtime_kind === "HARDWARE";
  const chargeSession = charging?.active_session;
  const recoveryMission = charging?.dock_recovery_mission_id;
  const enabled = drone?.status === "CHARGING" || chargeSession ? [] : commands(execution, device, runtime);
  const locked = busy || !fresh;
  async function action(fn: () => Promise<void>) {
    if (inAction.current || !fresh) return;
    inAction.current = true;
    generation.current++;
    setBusy(true);
    setNotice("Đang xử lý…");
    try {
      await fn();
    } catch (e) {
      if (alive.current)
        setNotice(
          describe(e) +
            " — kiểm tra trạng thái mới trước khi thao tác lại; không tự gửi lại lệnh.",
        );
    } finally {
      generation.current++;
      inAction.current = false;
      if (alive.current) {
        setBusy(false);
        setFleet((f) => ({ ...f, readAt: 0 }));
      }
    }
  }
  function create(e: FormEvent) {
    e.preventDefault();
    if (catalog.status !== "ready" || !chosenPoint) return;
    void action(async () => {
      const o = await post<Order>("/api/orders", {
        deliveryPointId: chosenPoint.id,
        weightKg: Number(weight),
      });
      if (alive.current) {
        setOrderId(o.id);
        setNotice("Đã tạo Order " + o.id + " · " + orderDestination(o.delivery_point_id));
      }
    });
  }
  function assign() {
    const id = selected,
      order = effectiveOrder;
    void action(async () => {
      const m = await post<Mission>("/api/missions", {
        orderId: order,
        droneId: id,
      });
      if (alive.current) setNotice("Đã tạo Mission " + m.id);
    });
  }
  function startCharging() {
    const sessionId = crypto.randomUUID();
    void action(async () => {
      await post(chargingPath(selected) + "/sessions", { sessionId });
      if (alive.current) setNotice("Đã bắt đầu sạc " + selected.toUpperCase() + ".");
    });
  }
  function recoverDock(missionId: string) {
    if (!window.confirm("Thu hồi " + selected.toUpperCase() + " mô phỏng về trạm sau Mission " + missionId + "?")) return;
    void action(async () => {
      await post(chargingPath(selected) + "/dock-recovery", { missionId, confirmSimulationRecovery: true });
      if (alive.current) setNotice("Đã ghi nhận " + selected.toUpperCase() + " được thu hồi về trạm.");
    });
  }
  function recoverCharge(sessionId: string) {
    if (!window.confirm("Xác nhận khôi phục UAV tại trạm sau phiên sạc gián đoạn?")) return;
    void action(async () => {
      await post(chargingPath(selected) + "/sessions/" + sessionId + "/recovery", {});
      if (alive.current) setNotice("Đã khôi phục UAV tại trạm.");
    });
  }
  function confirmHardwarePad() {
    if (!window.confirm("Xác nhận UAV-01 mô phỏng đang ở bãi trạm khởi tạo?")) return;
    void action(async () => {
      await post(chargingPath(selected) + "/dock-initialization", { confirmInitialSimPad: true });
      if (alive.current) setNotice("Đã xác nhận bãi trạm khởi tạo của UAV-01.");
    });
  }
  function stopCharging(session: ChargingSession) {
    void action(async () => {
      const result = await post<ChargingSession>(chargingPath(selected) + "/sessions/" + session.id + "/stop", {});
      if (alive.current) setNotice(result.status === "COMPLETED" ? "Phiên sạc đã đạt mục tiêu." :
        result.status === "INTERRUPTED" ? "Phiên sạc đã gián đoạn do điều kiện an toàn." : "Đã dừng sạc.");
    });
  }
  function send(command: Command, success?: boolean) {
    if (
      !execution ||
      !enabled.includes(command) ||
      (success === true && !canConfirmSuccess(execution, device, runtime))
    )
      return;
    const id = execution.mission_id,
      body = envelope(
        command,
        execution.revision,
        crypto.randomUUID(),
        success,
      );
    void action(async () => {
      try {
        await post(
          "/api/missions/" + encodeURIComponent(id) + "/execution/commands",
          body,
        );
        if (alive.current) setNotice(command + " thành công · " + id);
      } catch (e) {
        throw Error(describe(e) + " · Command ID " + body.commandId);
      }
    });
  }
  const canAssign =
    !!drone &&
    !!runtime &&
    drone.status === "AVAILABLE" &&
    !chargeSession &&
    !(mission && active(mission)) &&
    !!effectiveOrder &&
    (!selectedHardware || readyDevice(device));
  function toggleMenu() {
    if (menuOpen) {
      history.back();
    } else {
      history.pushState({ ...history.state, uavMenu: true }, "");
      setMenuOpen(true);
    }
  }
  return (
    <div className="shell mission-shell">
      <div className="mobile-nav">
        <button type="button" aria-controls="mission-sidebar" aria-expanded={menuOpen} onClick={toggleMenu}>
          {menuOpen ? "Đóng điều phối" : "Mở điều phối"}
        </button>
      </div>
      <aside id="mission-sidebar" className={"side" + (menuOpen ? " mobile-open" : "")}>
        <div className="brand">
          <div className="brandmark">✈</div>
          <div>
            <b>UAV DELIVERY</b>
            <span>Mission Runtime</span>
          </div>
        </div>
        <div className="side-scroll mission-side">
          <AccountBar />
          <h1>Điều phối giao hàng</h1>
          <p className="muted">PostgreSQL · Server Core · Mô phỏng</p>
          <p className="muted">Socket.IO · <span className="status-chip" data-tone={socketUp ? "success" : "offline"}>{socketUp ? "Đã kết nối" : "Mất kết nối"}</span></p>
          <div className="section-title">ĐỘI UAV</div>
          <div className="drone-list">
            {fleet.drones.map((d) => {
              const id = d.id;
              return (
                <button
                  key={id}
                  className={"drone-card " + (selected === id ? "active" : "")}
                  aria-pressed={selected === id}
                  onClick={() => setSelected(id)}
                >
                  <div className="drone-top">
                    <b>{id.toUpperCase()}</b>
                    <span className="status-chip" data-tone={statusTone(d.status)}>
                      {d.status}
                    </span>
                  </div>
                  <div className="drone-foot">
                    {d.runtime_kind === "HARDWARE" ? "Hardware Runtime" : d.runtime_kind === "SOFTWARE" ? "Software Runtime" : "Chưa hỗ trợ"} · Pin DB: {d.battery_pct}%
                  </div>
                </button>
              );
            })}
          </div>
          <section className="charging-panel" aria-label="Sạc tại trạm">
            <div className="section-title">SẠC TẠI TRẠM</div>
            {selectedHardware && <p className="muted">ESP32 · <span className="status-chip" data-tone={statusTone(charging?.connection ?? "OFFLINE")}>{charging?.connection ?? "OFFLINE"}</span> · Pin từ ADC</p>}
            {!runtime ? (
              <p className="muted">{drone?.runtime_kind === "SOFTWARE" ? "Chờ kích hoạt UAV tại trạm." : "Runtime chưa sẵn sàng để sạc."}</p>
            ) : chargeSession ? (
              <>
                <p><span className="status-chip" data-tone="active">CHARGING</span> · {chargeSession.current_battery_pct}% / {chargeSession.target_battery_pct}%</p>
                <progress aria-label="Tiến độ sạc" max={chargeSession.target_battery_pct - chargeSession.initial_battery_pct}
                  value={chargeSession.current_battery_pct - chargeSession.initial_battery_pct} />
                {chargeSession.estimated_seconds !== null && <p className="muted">Còn khoảng {chargeSession.estimated_seconds} giây</p>}
                {selectedHardware && <p className="muted">Tăng dần biến trở pin trong mô phỏng. Backend chỉ ghi nhận mẫu ESP32 mới.</p>}
                <button className="button-danger" disabled={locked} onClick={() => stopCharging(chargeSession)}>Dừng sạc</button>
              </>
            ) : (
              <>
                <button disabled={locked || !charging?.can_start} onClick={startCharging}>Sạc pin</button>
                <p className="muted">{fleet.charging[selected]?.error || charging?.blocked?.message || (charging?.can_start ? "Mục tiêu 100%" : "Đang kiểm tra điều kiện sạc…")}</p>
                {charging?.last_session?.status === "INTERRUPTED" && <p className="state-note" data-tone="warning" role="status">Phiên sạc gián đoạn · {charging.last_fault ?? "SAFETY_INTERLOCK"}</p>}
                {isAdmin && recoveryMission && <button disabled={locked} onClick={() => recoverDock(recoveryMission)}>Thu hồi mô phỏng về trạm</button>}
                {isAdmin && charging?.hardware_dock_initializable && <button disabled={locked} onClick={confirmHardwarePad}>Xác nhận bãi trạm khởi tạo</button>}
                {isAdmin && charging?.recoverable_charge_id && <button disabled={locked} onClick={() => recoverCharge(charging.recoverable_charge_id!)}>Khôi phục sau gián đoạn sạc</button>}
              </>
            )}
          </section>
          <div className="section-title">1 · TẠO ORDER</div>
          <form onSubmit={create}>
            <label>
              Điểm giao
              <select required value={chosenPoint?.id ?? ""}
                disabled={catalog.status !== "ready" || !catalog.points.length}
                onChange={e => setPointId(e.target.value)}>
                <option value="">Chọn điểm giao</option>
                {catalog.points.map(point => <option key={point.id} value={point.id}>{point.name}</option>)}
              </select>
            </label>
            {catalog.status === "loading" && <p className="muted" role="status">Đang tải điểm giao…</p>}
            {catalog.status === "error" && <>
              <p className="muted" role="alert">Không tải được điểm giao. {catalog.error}</p>
              <button type="button" onClick={() => setCatalogAttempt(attempt => attempt + 1)}>Tải lại điểm giao</button>
            </>}
            {catalog.status === "ready" && !catalog.points.length && <p className="muted">Chưa có điểm giao.</p>}
            {chosenPoint && <p className="muted">
              {chosenPoint.latitude.toFixed(4)}, {chosenPoint.longitude.toFixed(4)}
              {previewDistance !== null && <> · {Math.round(previewDistance)} m từ Station-01</>}
            </p>}
            <label>
              Khối lượng (kg)
              <input
                type="number"
                min="0.01"
                max="1.5"
                step="0.01"
                required
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
              />
            </label>
            <button className="button-primary" disabled={locked || catalog.status !== "ready" || !chosenPoint} type="submit">
              Tạo đơn hàng
            </button>
          </form>
          <details className="order-list">
            <summary>Danh sách Order ({fleet.orders.length})</summary>
            {fleet.orders.length > 0 ? <ul>
              {fleet.orders.map(order => <li key={order.id}>
                {order.id} · {orderDestination(order.delivery_point_id)} · {order.weight_kg} kg · <StatusValue value={order.status} />
              </li>)}
            </ul> : <p className="muted">Chưa có Order.</p>}
          </details>
          <div className="section-title">2 · PHÂN CÔNG</div>
          <label>
            Đơn đang chờ
            <select
              value={effectiveOrder}
              onChange={(e) => setOrderId(e.target.value)}
              disabled={busy || !pending.length}
            >
              {!pending.length && (
                <option value="">Không có Order PENDING</option>
              )}
              {pending.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} · {orderDestination(o.delivery_point_id)} · {o.weight_kg} kg
                </option>
              ))}
            </select>
          </label>
          <button className="button-primary" disabled={locked || !canAssign} onClick={assign}>
            Phân công {selected.toUpperCase()}
          </button>
          <div className="section-title">3 · ĐIỀU KHIỂN MISSION</div>
          <div className="mission-id">{mission?.id ?? "Chưa có Mission"}</div>
          {missionPointId && <p className="muted">Điểm giao Mission · {orderDestination(missionPointId)}</p>}
          <div className="mission-actions">
            {(
              [
                "START",
                "PAUSE",
                "RESUME",
                "RETURN_HOME",
                "UNLOCK",
                "LOCK",
              ] as Command[]
            ).map((c) => (
              <button
                key={c}
                className={c === "START" || c === "RESUME" ? "button-primary" : undefined}
                disabled={locked || !enabled.includes(c)}
                onClick={() => send(c)}
              >
                {c}
              </button>
            ))}
            <button
              className="button-primary"
              disabled={locked || !enabled.includes("CONFIRM_HANDOVER") || !canConfirmSuccess(execution, device, runtime)}
              onClick={() => send("CONFIRM_HANDOVER", true)}
            >
              Đã bàn giao
            </button>
            <button
              className="button-danger"
              disabled={locked || !enabled.includes("CONFIRM_HANDOVER")}
              onClick={() => send("CONFIRM_HANDOVER", false)}
            >
              Giao thất bại
            </button>
          </div>
          <p className="muted">
            Không RESET demo. Chuyến bay lỗi cần quy trình khôi phục riêng.
          </p>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div>
            <strong>Giám sát Mission · CesiumJS</strong>
            <span>Hybrid Simulation · Vị trí và lệnh đồng bộ qua Backend</span>
          </div>
          <span className={"app-indicator " + (fresh ? "ready" : "error")} data-tone={fresh ? "success" : "warning"}>
            {fresh ? "● Đồng bộ Backend" : "● Đang chờ dữ liệu mới"}
          </span>
        </header>
        <div className="mission-notice" role="status" data-tone={fresh ? undefined : "warning"}>
          {pollError || notice || "Chọn UAV và tạo hoặc tiếp tục Mission."}
          {!fresh && " · Điều khiển bị khóa khi dữ liệu cũ."}
        </div>
        <div className="map-layout">
          <section className="map-card">
            <MissionMap
              drones={fleet.drones}
              executions={fleet.executions}
              dockedIds={dockedIds}
              selected={selected}
              deliveryPoints={catalog.points}
              station={station}
              selectedDestination={missionPointId ?? chosenPoint?.id}
              onError={setMapError}
            />
            {mapError && <div className="error-overlay">{mapError}</div>}
            <div className="map-caption">
              UAV đã xác minh đỗ hiển thị tại trạm. Vị trí bay và vị trí cuối được đọc từ snapshot Backend.
            </div>
          </section>
          <aside className="telemetry">
            <div className="panel-heading">POSTGRESQL / SERVER CORE</div>
            <h2>{selected.toUpperCase()}</h2>
            {Object.entries({
              Mission: execution?.mission_id,
              Order: execution?.order_id,
              "Điểm giao": missionPointId ? orderDestination(missionPointId) : undefined,
              "Tọa độ giao": missionPoint && (
                "lat" in missionPoint
                  ? [missionPoint.lat, missionPoint.lon]
                  : [missionPoint.latitude, missionPoint.longitude]
              ).map(value => value.toFixed(4)).join(", "),
              "Mission status": execution?.mission_status,
              "Order status": execution?.order_status,
              "Drone status": drone?.status,
              "Pin DB": drone ? `${drone.battery_pct}%` : undefined,
              "Khoang mô phỏng": !selectedHardware && snapshot ? (snapshot.cargoOnBoard ? "Còn hàng" : "Đã bàn giao") : undefined,
              Execution: execution?.execution_status,
              Revision: execution?.revision,
              "Flight state (snapshot)": snapshot?.flightState,
              "Pin mô phỏng": snapshot
                ? `${snapshot.batteryPct.toFixed(1)}%`
                : undefined,
              "Vận tốc": snapshot
                ? `${snapshot.speedMps.toFixed(1)} m/s`
                : undefined,
              "Cao độ": snapshot
                ? `${snapshot.position.altitudeM.toFixed(1)} m`
                : undefined,
              "Thời gian mô phỏng": snapshot
                ? `${snapshot.simTimeSec.toFixed(1)} s`
                : undefined,
              Fault: execution?.fault_code,
            }).map(([k, v]) => (
              <div className="metric" key={k}>
                <span>{k}</span>
                <StatusValue value={v} tone={k === "Fault" && v ? "error" : undefined} />
              </div>
            ))}
            {selectedHardware && <><div className="section-title">ESP32 · UAV-01</div>
            {Object.entries({
              "Kết nối": device?.status,
              Mode: device?.telemetry?.deviceMode,
              "Pin ADC": device?.telemetry?.batterySimPct,
              IMU: device?.telemetry?.imuReady ? "READY" : undefined,
              Servo: device?.telemetry?.cargoLock,
              PWM: device?.telemetry?.motorPwm.join(" / "),
              Seq: device?.telemetry?.seq,
              "Hardware fault": device?.hardwareFault,
            }).map(([k, v]) => (
              <div className="metric" key={k}>
                <span>{k}</span>
                <StatusValue value={v} tone={k === "Hardware fault" && v ? "error"
                  : k === "Pin ADC" && typeof v === "number" && v <= 30 ? "warning" : undefined} />
              </div>
            ))}</>}
            <div className="section-title">INCIDENT ĐANG MỞ</div>
            {fleet.incidents.filter(i => i.drone_id === selected).map(i =>
              <div className="metric" key={i.id}><span>{i.incident_type}</span><StatusValue value={i.severity} /></div>
            )}
            {execution?.execution_status === "INTERRUPTED" && <p className="state-note" data-tone="error">Mission cần xác minh và recovery; Backend không tự tiếp tục.</p>}
            <div className="section-title">MISSION GẦN ĐÂY</div>
            {fleet.missions.filter(m => m.drone_id === selected).slice(0, 5).map(m =>
              <div className="metric" key={m.id}><span>{m.id}</span><StatusValue value={m.status} /></div>
            )}
            <div className="section-title">NHẬT KÝ SNAPSHOT</div>
            <div className="event-log">
              {snapshot?.events
                .slice(-6)
                .reverse()
                .map((e, i) => (
                  <div key={i}>{e}</div>
                ))}
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
