"use strict";
/**
 * POST /api/email — one Twilio Email chunk for Setting > Email >
 * Sender. Worker-only: shared LLM_PROXY_SECRET auth exactly like
 * /api/twilio. Twilio keys stay in this Vercel project's env; the
 * chunk is re-validated in ../lib/email-sender.js (from domain must
 * be the verified roamready.cv, <=100 recipients). GET reports
 * config presence only, never values.
 */
const { timingSafeEqualStr, bearerToken, createRateLimiter } = require("../lib/proxy");
const {
  emailConfigured,
  sanitizeEmailChunk,
  sendEmailChunk,
  fetchEmailStats,
} = require("../lib/email-sender");

const MAX_BODY_BYTES = 512 * 1024;
const rateLimiter = createRateLimiter(30);

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json", ...SECURITY_HEADERS });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Body too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

module.exports = async function handler(req, res) {
  if (req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      service: "roamready-llm-proxy",
      emailConfigured: emailConfigured(process.env),
    });
  }
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed" });
  }
  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    (req.socket && req.socket.remoteAddress) ||
    "unknown";
  if (!rateLimiter.tryAcquire(ip)) {
    return sendJson(res, 429, { error: "Rate limit exceeded" });
  }
  const expected = process.env.LLM_PROXY_SECRET || "";
  if (!expected) {
    return sendJson(res, 503, { error: "Proxy not configured" });
  }
  if (!timingSafeEqualStr(bearerToken(req.headers.authorization), expected)) {
    return sendJson(res, 401, { error: "Unauthorized" });
  }
  let parsed;
  try {
    parsed = JSON.parse(await readBody(req));
  } catch (err) {
    return sendJson(res, err.status || 400, { error: err.status ? err.message : "Invalid JSON" });
  }
  if (parsed && parsed.action === "stats") {
    const result = await fetchEmailStats(process.env, parsed.operationIds);
    return sendJson(res, result.ok ? 200 : result.status, result);
  }
  const verdict = sanitizeEmailChunk(parsed);
  if (!verdict.ok) {
    return sendJson(res, verdict.status, { ok: false, error: verdict.error });
  }
  const result = await sendEmailChunk(process.env, verdict.chunk);
  return sendJson(res, result.ok ? 200 : result.status, result);
};
