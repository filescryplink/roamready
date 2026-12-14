"use strict";
/**
 * POST /api/home-chat — homepage popup chat.
 *
 * Called only by the RoamReady Cloudflare Worker with
 * `Authorization: Bearer <LLM_PROXY_SECRET>`; the browser never sees
 * any key. Primary brain: Cloudflare Workers AI REST API using
 * CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_AI_API_TOKEN from this Vercel
 * project's env. Until those are set (or if Cloudflare AI errors),
 * the existing Vercel AI Gateway credential answers instead.
 * Nothing is stored; upstream errors are never relayed.
 */
const {
  GATEWAY_URL,
  DEFAULT_MODEL,
  timingSafeEqualStr,
  bearerToken,
  createRateLimiter,
  gatewayCredential,
} = require("../lib/proxy");
const {
  MAX_TOKENS,
  sanitizeHomeChat,
  buildMessages,
  cloudflareAiUrl,
  cloudflareConfigured,
  parseCloudflareReply,
  parseGatewayReply,
} = require("../lib/home-chat");

const MAX_BODY_BYTES = 32 * 1024;
// Public-facing chat: tighter than the internal LLM proxy limit.
const rateLimiter = createRateLimiter(12, 60_000);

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

async function askCloudflare(env, messages) {
  const upstream = await fetch(cloudflareAiUrl(env), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.CLOUDFLARE_AI_API_TOKEN}`,
    },
    body: JSON.stringify({ messages, max_tokens: MAX_TOKENS, temperature: 0.4 }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!upstream.ok) {
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return "";
  }
  return parseCloudflareReply(await upstream.json().catch(() => null));
}

async function askGateway(req, messages) {
  const credential = gatewayCredential(req.headers, process.env);
  if (!credential) return "";
  const upstream = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${credential}`,
    },
    body: JSON.stringify({
      model: DEFAULT_MODEL,
      messages,
      stream: false,
      max_tokens: MAX_TOKENS,
      temperature: 0.4,
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!upstream.ok) {
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return "";
  }
  return parseGatewayReply(await upstream.json().catch(() => null));
}

module.exports = async function handler(req, res) {
  if (req.method === "GET") {
    // Liveness + which brain is wired; reveals no values.
    return sendJson(res, 200, {
      ok: true,
      service: "roamready-home-chat",
      cloudflareAiConfigured: cloudflareConfigured(process.env),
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
    return sendJson(res, 429, { ok: false, error: "Rate limit exceeded" });
  }

  const expected = process.env.LLM_PROXY_SECRET || "";
  if (!expected) {
    return sendJson(res, 503, { ok: false, error: "Proxy not configured" });
  }
  if (!timingSafeEqualStr(bearerToken(req.headers.authorization), expected)) {
    return sendJson(res, 401, { ok: false, error: "Unauthorized" });
  }

  let parsed;
  try {
    parsed = JSON.parse(await readBody(req));
  } catch (err) {
    return sendJson(res, err.status || 400, {
      ok: false,
      error: err.status ? err.message : "Invalid JSON",
    });
  }
  const verdict = sanitizeHomeChat(parsed);
  if (!verdict.ok) {
    return sendJson(res, verdict.status, { ok: false, error: verdict.error });
  }
  const messages = buildMessages(verdict);

  if (cloudflareConfigured(process.env)) {
    try {
      const reply = await askCloudflare(process.env, messages);
      if (reply) {
        return sendJson(res, 200, { ok: true, reply, provider: "cloudflare-ai" });
      }
    } catch { /* fall through to gateway */ }
  }
  try {
    const reply = await askGateway(req, messages);
    if (reply) {
      return sendJson(res, 200, { ok: true, reply, provider: "gateway-fallback" });
    }
  } catch { /* generic error below */ }
  return sendJson(res, 502, { ok: false, error: "Chat is unavailable right now" });
};
