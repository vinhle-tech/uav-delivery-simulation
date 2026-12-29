"use strict";

const { asyncRoute, reject } = require("../middlewares/http");

function attachChargingRoutes(app, service) {
  const root = "/api/drones/:droneId/charging";
  const sessions = root + "/sessions";
  const route = fn => asyncRoute(async (req, res) => {
    if (!service) reject(503, "CHARGING_SCHEMA_REQUIRED", "Chức năng sạc cần migration 004.");
    await fn(req, res);
  });
  app.get(root, route(async (req, res) => res.json(await service.status(req.params.droneId))));
  app.post(sessions + "/:sessionId/recovery", route(async (req, res) => {
    if (req.auth.user.role !== "ADMIN") reject(403, "FORBIDDEN", "Cần quyền ADMIN để khôi phục UAV.");
    res.json(await service.recoverCharge(req.params.droneId, req.params.sessionId, req.auth.user.id));
  }));
  app.post(root + "/commission", route(async (req, res) => {
    if (req.auth.user.role !== "ADMIN") reject(403, "FORBIDDEN", "Cần quyền ADMIN để kích hoạt UAV.");
    if (!req.is("application/json")) reject(415, "JSON_REQUIRED", "Cần application/json.");
    const result = await service.commissionSoftware(req.params.droneId, req.body, req.auth.user.id);
    res.status(result.replayed ? 200 : 201).json(result);
  }));
  app.post(root + "/dock-initialization", route(async (req, res) => {
    if (req.auth.user.role !== "ADMIN") reject(403, "FORBIDDEN", "Cần quyền ADMIN để xác nhận bãi trạm.");
    if (!req.is("application/json")) reject(415, "JSON_REQUIRED", "Cần application/json.");
    const result = await service.initializeHardwareDock(req.params.droneId, req.body, req.auth.user.id);
    res.status(result.replayed ? 200 : 201).json(result);
  }));
  app.post(root + "/dock-recovery", route(async (req, res) => {
    if (req.auth.user.role !== "ADMIN") reject(403, "FORBIDDEN", "Cần quyền ADMIN để thu hồi mô phỏng.");
    if (!req.is("application/json")) reject(415, "JSON_REQUIRED", "Cần application/json.");
    const result = await service.recoverDock(req.params.droneId, req.body, req.auth.user.id);
    res.status(result.replayed ? 200 : 201).json(result);
  }));
  app.get(sessions, route(async (req, res) => {
    const { limit = "20", offset = "0" } = req.query;
    if (typeof limit !== "string" || !/^[1-9]\d?$|^100$/.test(limit) ||
        typeof offset !== "string" || !/^\d{1,6}$/.test(offset)) {
      reject(400, "INVALID_CHARGING_PAGE", "limit phải từ 1–100 và offset từ 0–999999.");
    }
    res.json(await service.history(req.params.droneId, Number(limit), Number(offset)));
  }));
  app.post(sessions, route(async (req, res) => {
    if (!req.is("application/json")) reject(415, "JSON_REQUIRED", "Cần application/json.");
    const result = await service.start(req.params.droneId, req.body, req.auth.user.id);
    res.status(result.replayed ? 200 : 201).json(result);
  }));
  app.get(sessions + "/:sessionId", route(async (req, res) =>
    res.json(await service.get(req.params.droneId, req.params.sessionId))));
  app.post(sessions + "/:sessionId/stop", route(async (req, res) =>
    res.json(await service.stop(req.params.droneId, req.params.sessionId, req.auth.user.id))));
}

module.exports = { attachChargingRoutes };
