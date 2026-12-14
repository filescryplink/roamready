"use strict";
/**
 * POST /api/chat — authenticated streaming proxy to Vercel AI Gateway.
 *
 * Caller (RoamReady Cloudflare Worker) sends an OpenAI-compatible
 * chat-completions body with `Authorization: Bearer <LLM_PROXY_SECRET>`.
 * We verify the secret (timing-safe), clamp model/max_tokens, then
 * forward to AI Gateway with the project OIDC token and stream the
 * SSE response back unchanged. See ../lib/proxy.js and ../README.md.
 */
const {
  GATEWAY_URL,
  timingSafeEqualStr,
  bearerToken,
  sanitizeBody,
  createRateLimiter,
  gatewayCredential,
} = require("../lib/proxy");

const MAX_BODY_BYTES = 256 * 1024;
const rateLimiter = createRateLimiter();

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

function sendJson(res, status, obj) {
  const payload = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json", ...SECURITY_HEADERS });
  res.end(payload);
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
    // Liveness only; reveals nothing about secrets or credit.
    return sendJson(res, 200, { ok: true, service: "roamready-llm-proxy" });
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
  const verdict = sanitizeBody(parsed);
  if (!verdict.ok) {
    return sendJson(res, verdict.status, { error: verdict.error });
  }

  const credential = gatewayCredential(req.headers, process.env);
  if (!credential) {
    return sendJson(res, 503, { error: "No AI Gateway credential available" });
  }

  const abort = new AbortController();
  req.on("close", () => abort.abort());

  let upstream;
  try {
    upstream = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${credential}`,
      },
      body: JSON.stringify(verdict.body),
      signal: abort.signal,
    });
  } catch {
    if (!res.headersSent) sendJson(res, 502, { error: "AI Gateway unreachable" });
    return;
  }

  if (!upstream.ok) {
    // Generic error only: upstream body/headers are never relayed, so
    // no credential or provider detail can leak to the caller.
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return sendJson(res, 502, { error: "AI Gateway error" });
  }
  res.writeHead(upstream.status, {
    "Content-Type": "text/event-stream",
    ...SECURITY_HEADERS,
  });
  if (!upstream.body) {
    res.end();
    return;
  }
  const reader = upstream.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
  } catch {
    // Client went away mid-stream (caller interrupted); nothing to send.
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* already released */
    }
    res.end();
  }
};
