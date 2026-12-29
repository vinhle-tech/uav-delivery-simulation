"use strict";
const { origins, reject, fail } = require("../middlewares/http");
const cookie = "__Host-uav-remember";
const attrs = { httpOnly: true, secure: true, sameSite: "strict", path: "/" };

function readCookie(req) {
  return req.headers.cookie?.match(/(?:^|;\s*)__Host-uav-remember=([A-Za-z0-9_-]{43})(?=;|$)/)?.[1];
}

function browserAuth(service) {
  function send(res, session) {
    const { refreshToken, ...body } = session;
    const expires = new Date(session.sessionExpiresAt);
    if (!Number.isFinite(expires.getTime())) throw new Error("Missing session expiration");
    res.cookie(cookie, refreshToken, { ...attrs, expires }).json(body);
  }
  return {
    guard(req, res, next) {
      const origin = req.headers.origin;
      const fetchSite = req.headers["sec-fetch-site"];
      if (!origin || !/^https?:\/\//.test(origin) || origin === "https://uav-mobile.localhost" ||
          !origins.has(origin) || (fetchSite && fetchSite !== "same-origin") ||
          req.headers["x-uav-session"] !== "1" || !req.is("application/json")) {
        return fail(res, 403, "BROWSER_SESSION_ORIGIN", "Yêu cầu phiên trình duyệt không được phép");
      }
      next();
    },
    async login(req, res) {
      const session = await service.login(req.body);
      const previous = readCookie(req);
      if (previous) await service.logout({ refreshToken: previous });
      send(res, session);
    },
    async refresh(req, res) {
      const refreshToken = readCookie(req);
      if (!refreshToken) reject(401, "INVALID_SESSION", "Chưa có phiên ghi nhớ hoặc phiên đã hết hạn");
      send(res, await service.refresh({ refreshToken, requestId: req.body?.requestId }));
    },
    async logout(req, res) {
      const refreshToken = readCookie(req);
      if (refreshToken && !await service.logout({ refreshToken, requestId: req.body?.requestId, sessionId: req.body?.sessionId })) {
        return fail(res, 409, "BROWSER_SESSION_CHANGED", "Phiên trình duyệt đã thay đổi hoặc đã được thu hồi");
      }
      res.clearCookie(cookie, attrs).status(204).end();
    },
  };
}

module.exports = { browserAuth };
