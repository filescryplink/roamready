"use strict";
/**
 * RoamReady LLM proxy logic (pure, unit-tested in ../test/).
 *
 * The Cloudflare Worker cannot hold a Vercel AI Gateway credential
 * without a secret-transfer step, so this tiny Vercel function sits in
 * front of AI Gateway: the Worker authenticates with a shared secret
 * (LLM_PROXY_SECRET), and this function authenticates to AI Gateway
 * with the Vercel project's OIDC token — no AI Gateway API key exists.
 *
 * Credit protection: model allowlist (free-tier Gemini flash models
 * only), server-side max_tokens cap, body/message caps, per-IP rate
 * limit. The $5/month free credit cannot be drained by other models
 * or oversized requests even if the shared secret leaks.
 */
const crypto = require("node:crypto");

const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
const ALLOWED_MODELS = ["google/gemini-2.5-flash-lite", "google/gemini-2.5-flash"];
const DEFAULT_MODEL = ALLOWED_MODELS[0];
const MAX_TOKENS_CAP = 800;
const MAX_MESSAGES = 60;
const MAX_TOOLS = 8;
const RATE_LIMIT_PER_MINUTE = 30;

/** Constant-time string comparison (hash first: equal lengths). */
function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length === 0 || b.length === 0) {
    return false;
  }
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function bearerToken(authorizationHeader) {
  if (typeof authorizationHeader !== "string") return "";
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  return match ? match[1].trim() : "";
}

/**
 * Validate + clamp an incoming chat-completions body.
 * Returns { ok: true, body } or { ok: false, status, error }.
 * The returned body is a fresh object: only known-safe fields pass
 * through, so routing overrides (providerOptions etc.) are dropped.
 */
function sanitizeBody(input) {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, status: 400, error: "JSON object body required" };
  }
  const model = input.model === undefined ? DEFAULT_MODEL : input.model;
  if (!ALLOWED_MODELS.includes(model)) {
    return { ok: false, status: 403, error: "Model not allowed on this proxy" };
  }
  if (!Array.isArray(input.messages) || input.messages.length === 0) {
    return { ok: false, status: 400, error: "messages array required" };
  }
  if (input.messages.length > MAX_MESSAGES) {
    return { ok: false, status: 413, error: "Too many messages" };
  }
  const requested = Number(input.max_tokens ?? input.max_completion_tokens);
  const maxTokens =
    Number.isFinite(requested) && requested > 0
      ? Math.min(Math.floor(requested), MAX_TOKENS_CAP)
      : MAX_TOKENS_CAP;
  const body = {
    model,
    messages: input.messages,
    stream: true,
    max_tokens: maxTokens,
  };
  if (typeof input.temperature === "number" && Number.isFinite(input.temperature)) {
    body.temperature = Math.min(Math.max(input.temperature, 0), 2);
  }
  if (Array.isArray(input.tools) && input.tools.length > 0) {
    body.tools = input.tools.slice(0, MAX_TOOLS);
    body.tool_choice = input.tool_choice === "none" ? "none" : "auto";
  }
  return { ok: true, body };
}

/** Fixed-window per-IP rate limiter (in-memory; per function instance). */
function createRateLimiter(limit = RATE_LIMIT_PER_MINUTE, windowMs = 60_000, now = Date.now) {
  const hits = new Map();
  return {
    tryAcquire(ip) {
      const t = now();
      const key = String(ip || "unknown");
      const recent = (hits.get(key) || []).filter((ts) => t - ts < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(t);
      hits.set(key, recent);
      if (hits.size > 1000) {
        for (const [k, v] of hits) {
          if (v.every((ts) => t - ts >= windowMs)) hits.delete(k);
        }
      }
      return true;
    },
  };
}

/**
 * Credential for AI Gateway, in order:
 * 1. x-vercel-oidc-token request header — how Vercel passes the
 *    project OIDC token to each Function invocation on deployments
 *    (docs: /docs/ai-gateway/authentication-and-byok, "OIDC tokens").
 * 2. VERCEL_OIDC_TOKEN env — only written locally by `vercel env pull`.
 * 3. AI_GATEWAY_API_KEY env — manual fallback, not needed normally.
 */
function gatewayCredential(headers, env) {
  const fromHeader = headers && headers["x-vercel-oidc-token"];
  if (typeof fromHeader === "string" && fromHeader) return fromHeader;
  if (env && env.VERCEL_OIDC_TOKEN) return env.VERCEL_OIDC_TOKEN;
  if (env && env.AI_GATEWAY_API_KEY) return env.AI_GATEWAY_API_KEY;
  return "";
}

/* ---------- Turso pipeline forwarding (/api/db) ----------
 * The Vercel Turso integration provisions TURSO_DATABASE_URL +
 * TURSO_AUTH_TOKEN into this project's env, so the Turso token
 * never has to be transferred anywhere else. The Worker sends the
 * libSQL pipeline body here with the shared proxy secret; we
 * validate shape + statement safety, then forward with the token.
 */
const MAX_PIPELINE_REQUESTS = 32;
const MAX_SQL_CHARS = 20_000;
const MAX_ARGS = 100;
const ARG_TYPES = ["null", "integer", "float", "text", "blob"];
// Statement-leading keywords that must never run through this proxy.
// Migration DDL (CREATE TABLE/INDEX IF NOT EXISTS) stays allowed.
const BLOCKED_SQL = /^\s*(attach|detach|pragma|vacuum|reindex|analyze)\b/i;

function sanitizeStmt(stmt) {
  if (typeof stmt !== "object" || stmt === null || Array.isArray(stmt)) return null;
  if (typeof stmt.sql !== "string" || stmt.sql.length === 0) return null;
  if (stmt.sql.length > MAX_SQL_CHARS) return null;
  if (BLOCKED_SQL.test(stmt.sql)) return null;
  const args = stmt.args === undefined ? [] : stmt.args;
  if (!Array.isArray(args) || args.length > MAX_ARGS) return null;
  const cleanArgs = [];
  for (const arg of args) {
    if (typeof arg !== "object" || arg === null || !ARG_TYPES.includes(arg.type)) {
      return null;
    }
    const clean = { type: arg.type };
    if (arg.type !== "null") {
      if (typeof arg.value !== "string" || arg.value.length > 100_000) return null;
      clean.value = arg.value;
    }
    cleanArgs.push(clean);
  }
  return { sql: stmt.sql, args: cleanArgs };
}

/**
 * Validate a libSQL pipeline body. Only execute/batch/close request
 * types pass, rebuilt from known-safe fields. Returns
 * { ok: true, body } or { ok: false, status, error }.
 */
function sanitizePipeline(input) {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, status: 400, error: "JSON object body required" };
  }
  if (!Array.isArray(input.requests) || input.requests.length === 0) {
    return { ok: false, status: 400, error: "requests array required" };
  }
  if (input.requests.length > MAX_PIPELINE_REQUESTS) {
    return { ok: false, status: 413, error: "Too many pipeline requests" };
  }
  const requests = [];
  for (const request of input.requests) {
    if (typeof request !== "object" || request === null) {
      return { ok: false, status: 400, error: "Invalid pipeline request" };
    }
    if (request.type === "close") {
      requests.push({ type: "close" });
    } else if (request.type === "execute") {
      const stmt = sanitizeStmt(request.stmt);
      if (!stmt) return { ok: false, status: 400, error: "Invalid or blocked statement" };
      requests.push({ type: "execute", stmt });
    } else if (request.type === "batch") {
      const steps = request.batch && request.batch.steps;
      if (!Array.isArray(steps) || steps.length === 0 || steps.length > MAX_PIPELINE_REQUESTS) {
        return { ok: false, status: 400, error: "Invalid batch" };
      }
      const cleanSteps = [];
      for (const step of steps) {
        const stmt = sanitizeStmt(step && step.stmt);
        if (!stmt) return { ok: false, status: 400, error: "Invalid or blocked statement" };
        cleanSteps.push({ stmt });
      }
      requests.push({ type: "batch", batch: { steps: cleanSteps } });
    } else {
      return { ok: false, status: 400, error: "Pipeline request type not allowed" };
    }
  }
  return { ok: true, body: { requests } };
}

/**
 * libSQL pipeline URL from TURSO_DATABASE_URL env, or "" when unset
 * or not a Turso host (env is trusted, but never forward the token
 * to an arbitrary host if it is ever misconfigured).
 */
function tursoPipelineUrl(env) {
  const raw = env && env.TURSO_DATABASE_URL;
  if (typeof raw !== "string" || !raw) return "";
  let url;
  try {
    url = new URL(raw.replace(/^libsql:\/\//, "https://"));
  } catch {
    return "";
  }
  if (url.protocol !== "https:" || !/(^|\.)turso\.io$/.test(url.hostname)) return "";
  return `https://${url.hostname}/v2/pipeline`;
}

function tursoConfigured(env) {
  return Boolean(tursoPipelineUrl(env) && env && env.TURSO_AUTH_TOKEN);
}

module.exports = {
  GATEWAY_URL,
  ALLOWED_MODELS,
  DEFAULT_MODEL,
  MAX_TOKENS_CAP,
  MAX_MESSAGES,
  RATE_LIMIT_PER_MINUTE,
  timingSafeEqualStr,
  bearerToken,
  sanitizeBody,
  createRateLimiter,
  gatewayCredential,
  MAX_PIPELINE_REQUESTS,
  sanitizePipeline,
  tursoPipelineUrl,
  tursoConfigured,
};
