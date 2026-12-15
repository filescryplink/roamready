"use strict";
/**
 * POST /api/chat-lead-sheet — append one homepage popup chat email
 * lead to the connected Google Sheet ("RoamReady - Email khách
 * chat"). Called only by the RoamReady Worker with the shared
 * LLM_PROXY_SECRET; Google credentials live in this project's env
 * (GOOGLE_SHEETS_SPREADSHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL,
 * GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY). GET reports config presence
 * only, never values.
 */
const {
  timingSafeEqualStr,
  bearerToken,
  createRateLimiter,
} = require("../lib/proxy");
const {
  sheetConfigured,
  sanitizeLeadRow,
  appendLeadToSheet,
} = require("../lib/sheet");

const MAX_BODY_BYTES = 16 * 1024;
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
      sheetConfigured: sheetConfigured(process.env),
    });
  }
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    (req.socket && req.socket.remoteAddress) ||
    "unknown";
  if (!rateLimiter.tryAcquire(ip)) {
    return sendJson(res, 429, { ok: false, error: "Rate limit exceeded" });
  }
  const expected = process.env.LLM_PROXY_SECRET || "";
  if (!expected || !timingSafeEqualStr(bearerToken(req.headers.authorization), expected)) {
    return sendJson(res, 401, { ok: false, error: "Unauthorized" });
  }
  if (!sheetConfigured(process.env)) {
    return sendJson(res, 503, { ok: false, error: "Sheet is not configured" });
  }
  let input;
  try {
    input = JSON.parse(await readBody(req));
  } catch {
    return sendJson(res, 400, { ok: false, error: "Invalid lead" });
  }
  const verdict = sanitizeLeadRow(input);
  if (!verdict.ok) {
    return sendJson(res, 400, { ok: false, error: "Invalid lead" });
  }
  try {
    await appendLeadToSheet(process.env, verdict.row);
    return sendJson(res, 200, { ok: true, saved: true });
  } catch {
    return sendJson(res, 502, { ok: false, error: "Sheet save failed" });
  }
};
