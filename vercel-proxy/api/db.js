"use strict";
/**
 * POST /api/db — authenticated libSQL pipeline proxy to Turso.
 *
 * The Vercel Turso integration provisions TURSO_DATABASE_URL +
 * TURSO_AUTH_TOKEN into this project's env, so the Turso token
 * lives only in Vercel's secret store and never has to be pasted
 * into Cloudflare. The RoamReady Worker sends the same libSQL
 * pipeline body it would send Turso directly, authenticated with
 * the shared LLM_PROXY_SECRET; we validate the pipeline shape and
 * statement safety (see ../lib/proxy.js), forward with the Turso
 * token, and return the pipeline response unchanged. Upstream
 * errors become a generic 502: token/URL/provider detail never
 * reaches the caller.
 */
const {
  timingSafeEqualStr,
  bearerToken,
  createRateLimiter,
  sanitizePipeline,
  tursoPipelineUrl,
  tursoConfigured,
} = require("../lib/proxy");

const MAX_BODY_BYTES = 256 * 1024;
const rateLimiter = createRateLimiter(120);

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
    // Liveness + config presence only; never values.
    return sendJson(res, 200, {
      ok: true,
      service: "roamready-llm-proxy",
      tursoConfigured: tursoConfigured(process.env),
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

  const pipelineUrl = tursoPipelineUrl(process.env);
  const tursoToken = process.env.TURSO_AUTH_TOKEN || "";
  if (!pipelineUrl || !tursoToken) {
    return sendJson(res, 503, { error: "Turso not configured on proxy" });
  }

  let parsed;
  try {
    parsed = JSON.parse(await readBody(req));
  } catch (err) {
    return sendJson(res, err.status || 400, { error: err.status ? err.message : "Invalid JSON" });
  }
  const verdict = sanitizePipeline(parsed);
  if (!verdict.ok) {
    return sendJson(res, verdict.status, { error: verdict.error });
  }

  let upstream;
  try {
    upstream = await fetch(pipelineUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tursoToken}`,
      },
      body: JSON.stringify(verdict.body),
    });
  } catch {
    return sendJson(res, 502, { error: "Database unreachable" });
  }

  if (!upstream.ok) {
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return sendJson(res, 502, { error: "Database error" });
  }
  const payload = await upstream.text();
  res.writeHead(200, { "Content-Type": "application/json", ...SECURITY_HEADERS });
  res.end(payload);
};
