"use strict";
/**
 * POST /api/twilio — fixed Twilio REST operations for Phone setup.
 *
 * Twilio keys live in this Vercel project's env (TWILIO_ACCOUNT_SID,
 * TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET, TWILIO_AUTH_TOKEN),
 * pasted by Lee into Vercel Environment Variables — never through
 * chat, never into Cloudflare. The RoamReady Worker authenticates
 * with the shared LLM_PROXY_SECRET, exactly like /api/db; only the
 * four validated operations in ../lib/twilio.js can run, buying is
 * refused while the account is a trial or underfunded, and errors
 * are filtered so no credential or provider detail leaks.
 * GET reports config presence only, never values.
 */
const { timingSafeEqualStr, bearerToken, createRateLimiter } = require("../lib/proxy");
const { twilioConfigured, sanitizeTwilioAction, runTwilioAction } = require("../lib/twilio");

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
      twilioConfigured: twilioConfigured(process.env),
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
  const verdict = sanitizeTwilioAction(parsed);
  if (!verdict.ok) {
    return sendJson(res, verdict.status, { ok: false, error: verdict.error });
  }

  try {
    const result = await runTwilioAction(process.env, verdict.action);
    return sendJson(res, result.status, result.body);
  } catch {
    return sendJson(res, 502, { ok: false, error: "Twilio unreachable" });
  }
};
