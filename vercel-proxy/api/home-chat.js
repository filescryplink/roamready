"use strict";
/**
 * POST /api/home-chat — homepage popup chat.
 *
 * Called only by the RoamReady Cloudflare Worker with
 * `Authorization: Bearer <LLM_PROXY_SECRET>`; the browser never sees
 * any key. Provider order, first non-empty reply wins:
 *   1. Claudef (Lee's gateway, OpenAI-compatible
 *      POST https://claudef.kryex.xyz/v1/chat/completions,
 *      `x-api-key: CLAUDEF_TOKEN` from this Vercel project's env,
 *      model claude-sonnet-5-5, max_tokens 4000 because the model
 *      reasons before answering).
 *   2. Cloudflare Workers AI REST API (CLOUDFLARE_ACCOUNT_ID +
 *      CLOUDFLARE_AI_API_TOKEN).
 *   3. Vercel AI Gateway credential.
 * Until CLAUDEF_TOKEN is set — or on a Claudef 401 (token revoked),
 * 402 (out of credit), 429 (rate limit), timeout, or empty reply —
 * the next provider answers, so the popup never goes down with it.
 * Nothing is stored; upstream errors/bodies are never relayed.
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
  CLAUDEF_URL,
  CLAUDEF_MAX_TOKENS,
  sanitizeHomeChat,
  buildMessages,
  cloudflareAiUrl,
  cloudflareConfigured,
  claudefModel,
  claudefConfigured,
  parseCloudflareReply,
  parseGatewayReply,
  parseClaudefReply,
} = require("../lib/home-chat");

// Messages (<=6k chars) + admin chat knowledge (<=12k chars).
const MAX_BODY_BYTES = 64 * 1024;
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

async function askClaudef(env, messages) {
  const upstream = await fetch(CLAUDEF_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": env.CLAUDEF_TOKEN.trim(),
    },
    body: JSON.stringify({
      model: claudefModel(env),
      messages,
      stream: false,
      // Reasoning model: below 4000 the reply is empty/truncated.
      max_tokens: CLAUDEF_MAX_TOKENS,
      temperature: 0.4,
    }),
    // Leave room for the fallbacks inside the Worker's 40s budget.
    signal: AbortSignal.timeout(15_000),
  });
  if (!upstream.ok) {
    // 401/402/429 etc.: drain, never relay the upstream body.
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return "";
  }
  return parseClaudefReply(await upstream.json().catch(() => null));
}

async function askCloudflare(env, messages) {
  const upstream = await fetch(cloudflareAiUrl(env), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.CLOUDFLARE_AI_API_TOKEN}`,
    },
    body: JSON.stringify({ messages, max_tokens: MAX_TOKENS, temperature: 0.4 }),
    signal: AbortSignal.timeout(10_000),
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
    signal: AbortSignal.timeout(10_000),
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
      claudefConfigured: claudefConfigured(process.env),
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

  if (claudefConfigured(process.env)) {
    try {
      const reply = await askClaudef(process.env, messages);
      if (reply) {
        return sendJson(res, 200, { ok: true, reply, provider: "claudef" });
      }
    } catch { /* fall through to cloudflare/gateway */ }
  }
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
