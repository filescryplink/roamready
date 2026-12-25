"use strict";
/**
 * POST /api/agent — internal agent turn for the RoamReady Worker.
 *
 * Authenticated with the shared LLM_PROXY_SECRET. Provider order,
 * first non-empty reply wins: Claudef, Cloudflare Workers AI, then
 * Vercel AI Gateway. This is the fallback brain for voice calls,
 * knowledge summarize and Try-the-agent when the direct gateway
 * proxy path fails, so one provider outage never breaks the agent.
 * Upstream errors/bodies are never relayed.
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
  CLAUDEF_URL,
  CLAUDEF_MAX_TOKENS,
  cloudflareAiUrl,
  cloudflareConfigured,
  claudefModel,
  claudefConfigured,
  parseCloudflareReply,
  parseGatewayReply,
  parseClaudefReply,
  claudefCircuitOpen,
  markClaudefFailure,
  markClaudefSuccess,
} = require("../lib/home-chat");
const { sanitizeAgentTurn } = require("../lib/agent");

const MAX_BODY_BYTES = 256 * 1024;
const rateLimiter = createRateLimiter(30, 60_000);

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
    headers: { "Content-Type": "application/json", "x-api-key": env.CLAUDEF_TOKEN.trim() },
    body: JSON.stringify({
      model: claudefModel(env),
      messages,
      stream: false,
      max_tokens: CLAUDEF_MAX_TOKENS,
      temperature: 0.4,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!upstream.ok) {
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return "";
  }
  return parseClaudefReply(await upstream.json().catch(() => null));
}

async function askCloudflare(env, messages, maxTokens) {
  const upstream = await fetch(cloudflareAiUrl(env), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.CLOUDFLARE_AI_API_TOKEN.trim()}`,
    },
    body: JSON.stringify({ messages, max_tokens: maxTokens, temperature: 0.4 }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!upstream.ok) {
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return "";
  }
  return parseCloudflareReply(await upstream.json().catch(() => null));
}

async function askGateway(req, messages, maxTokens) {
  const credential = gatewayCredential(req.headers, process.env);
  if (!credential) return "";
  const upstream = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${credential}` },
    body: JSON.stringify({
      model: DEFAULT_MODEL,
      messages,
      stream: false,
      max_tokens: maxTokens,
      temperature: 0.4,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!upstream.ok) {
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return "";
  }
  return parseGatewayReply(await upstream.json().catch(() => null));
}

module.exports = async function handler(req, res) {
  if (req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      service: "roamready-agent",
      claudefConfigured: claudefConfigured(process.env),
      cloudflareAiConfigured: cloudflareConfigured(process.env),
    });
  }
  if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    (req.socket && req.socket.remoteAddress) ||
    "unknown";
  if (!rateLimiter.tryAcquire(ip)) return sendJson(res, 429, { error: "Rate limit exceeded" });
  const expected = process.env.LLM_PROXY_SECRET || "";
  if (!expected) return sendJson(res, 503, { error: "Proxy not configured" });
  if (!timingSafeEqualStr(bearerToken(req.headers.authorization), expected)) {
    return sendJson(res, 401, { error: "Unauthorized" });
  }
  let parsed;
  try {
    parsed = JSON.parse(await readBody(req));
  } catch (err) {
    return sendJson(res, err.status || 400, { error: err.status ? err.message : "Invalid JSON" });
  }
  const verdict = sanitizeAgentTurn(parsed);
  if (!verdict.ok) return sendJson(res, verdict.status, { error: verdict.error });

  const attempts = [];
  // Circuit breaker (Lee 22/12/2026): when Claudef/Groq quota is
  // exhausted, every summary/classify/voice-fallback turn used to
  // hit Claudef first and the gateway multiplied one request into
  // a fallback line per Groq model. After one failure, go straight
  // to Cloudflare AI for 5 minutes.
  if (claudefConfigured(process.env) && !claudefCircuitOpen()) {
    attempts.push(["claudef", () => askClaudef(process.env, verdict.messages)]);
  }
  if (cloudflareConfigured(process.env)) {
    attempts.push(["cloudflare-ai", () => askCloudflare(process.env, verdict.messages, verdict.maxTokens)]);
  }
  attempts.push(["gateway", () => askGateway(req, verdict.messages, verdict.maxTokens)]);

  for (const [provider, ask] of attempts) {
    try {
      const reply = (await ask()).trim();
      if (reply) {
        if (provider === "claudef") markClaudefSuccess();
        return sendJson(res, 200, { ok: true, reply, provider });
      }
      if (provider === "claudef") markClaudefFailure();
    } catch {
      if (provider === "claudef") markClaudefFailure();
      // Fall through to the next provider; never relay upstream detail.
    }
  }
  return sendJson(res, 502, { ok: false, error: "All LLM providers failed" });
};
