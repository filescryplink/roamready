"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  timingSafeEqualStr,
  bearerToken,
  sanitizeBody,
  createRateLimiter,
  gatewayCredential,
  MAX_TOKENS_CAP,
} = require("../lib/proxy");

test("auth: timing-safe compare and bearer parsing", () => {
  assert.equal(timingSafeEqualStr("s3cret", "s3cret"), true);
  assert.equal(timingSafeEqualStr("s3cret", "s3creu"), false);
  assert.equal(timingSafeEqualStr("", "s3cret"), false);
  assert.equal(timingSafeEqualStr("s3cret", ""), false);
  assert.equal(bearerToken("Bearer abc123"), "abc123");
  assert.equal(bearerToken("bearer abc123"), "abc123");
  assert.equal(bearerToken("Basic abc123"), "");
  assert.equal(bearerToken(undefined), "");
});

test("allowlist: only free-tier Gemini flash models pass", () => {
  const msgs = [{ role: "user", content: "hi" }];
  assert.equal(sanitizeBody({ messages: msgs }).body.model, "google/gemini-2.5-flash-lite");
  assert.equal(
    sanitizeBody({ model: "google/gemini-2.5-flash", messages: msgs }).ok,
    true,
  );
  const rejected = sanitizeBody({ model: "anthropic/claude-opus-5", messages: msgs });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.status, 403);
});

test("cap: max_tokens clamped server-side, routing overrides dropped", () => {
  const verdict = sanitizeBody({
    messages: [{ role: "user", content: "hi" }],
    max_tokens: 100000,
    providerOptions: { gateway: { only: ["expensive"] } },
    stream: false,
  });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.body.max_tokens, MAX_TOKENS_CAP);
  assert.equal(verdict.body.stream, true);
  assert.equal("providerOptions" in verdict.body, false);

  const small = sanitizeBody({ messages: [{ role: "user", content: "hi" }], max_tokens: 128 });
  assert.equal(small.body.max_tokens, 128);
});

test("validation: messages required and capped", () => {
  assert.equal(sanitizeBody({}).ok, false);
  assert.equal(sanitizeBody({ messages: [] }).ok, false);
  assert.equal(sanitizeBody("nope").ok, false);
  const many = Array.from({ length: 61 }, () => ({ role: "user", content: "x" }));
  assert.equal(sanitizeBody({ messages: many }).status, 413);
});

test("rate limiter: per-IP fixed window", () => {
  let now = 1_000_000;
  const limiter = createRateLimiter(2, 60_000, () => now);
  assert.equal(limiter.tryAcquire("1.2.3.4"), true);
  assert.equal(limiter.tryAcquire("1.2.3.4"), true);
  assert.equal(limiter.tryAcquire("1.2.3.4"), false);
  assert.equal(limiter.tryAcquire("5.6.7.8"), true);
  now += 61_000;
  assert.equal(limiter.tryAcquire("1.2.3.4"), true);
});

test("credential order: OIDC header, then OIDC env, then API key", () => {
  assert.equal(
    gatewayCredential({ "x-vercel-oidc-token": "header-token" }, { VERCEL_OIDC_TOKEN: "env-token", AI_GATEWAY_API_KEY: "key" }),
    "header-token",
  );
  assert.equal(
    gatewayCredential({}, { VERCEL_OIDC_TOKEN: "env-token", AI_GATEWAY_API_KEY: "key" }),
    "env-token",
  );
  assert.equal(gatewayCredential({}, { AI_GATEWAY_API_KEY: "key" }), "key");
  assert.equal(gatewayCredential({}, {}), "");
});

test("security: handler rejects unauthenticated POST without echoing secret, sets headers", async () => {
  process.env.LLM_PROXY_SECRET = "unit-test-secret-value";
  const handler = require("../api/chat");
  const { Readable } = require("node:stream");
  const req = Readable.from([Buffer.from("{}")]);
  req.method = "POST";
  req.headers = { authorization: "Bearer wrong-guess", "x-forwarded-for": "203.0.113.9" };
  req.socket = { remoteAddress: "203.0.113.9" };
  let status = 0; let headers = {}; let body = "";
  const res = {
    headersSent: false,
    writeHead(s, h) { status = s; headers = h; this.headersSent = true; },
    write(c) { body += c; },
    end(c) { if (c) body += c; },
  };
  await handler(req, res);
  assert.equal(status, 401);
  assert.doesNotMatch(body, /unit-test-secret-value|wrong-guess/);
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.match(headers["Content-Security-Policy"], /default-src 'none'/);
  delete process.env.LLM_PROXY_SECRET;
});

/* ---------- Turso /api/db ---------- */
const {
  sanitizePipeline,
  tursoPipelineUrl,
  tursoConfigured,
} = require("../lib/proxy");

test("db: pipeline sanitize allows execute/batch/close, blocks dangerous SQL", () => {
  const ok = sanitizePipeline({
    requests: [
      { type: "execute", stmt: { sql: "CREATE TABLE IF NOT EXISTS t (id TEXT)", args: [] } },
      { type: "execute", stmt: { sql: "SELECT * FROM users WHERE google_sub = ?", args: [{ type: "text", value: "x'; DROP TABLE users; --" }] } },
      { type: "batch", batch: { steps: [{ stmt: { sql: "INSERT INTO t VALUES (?)", args: [{ type: "integer", value: "1" }] } }] } },
      { type: "close" },
    ],
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.body.requests.length, 4);
  // Injection payload stays a bound arg value, never SQL.
  assert.equal(ok.body.requests[1].stmt.args[0].value, "x'; DROP TABLE users; --");

  for (const sql of [
    "ATTACH DATABASE 'x.db' AS x",
    "PRAGMA journal_mode=WAL",
    "VACUUM",
    "  detach x",
  ]) {
    const verdict = sanitizePipeline({ requests: [{ type: "execute", stmt: { sql, args: [] } }] });
    assert.equal(verdict.ok, false, sql);
  }
  assert.equal(sanitizePipeline({ requests: [{ type: "describe", stmt: { sql: "SELECT 1" } }] }).ok, false);
  assert.equal(sanitizePipeline({ requests: [] }).ok, false);
  assert.equal(
    sanitizePipeline({ requests: Array.from({ length: 33 }, () => ({ type: "close" })) }).status,
    413,
  );
  assert.equal(
    sanitizePipeline({ requests: [{ type: "execute", stmt: { sql: "SELECT ?", args: [{ type: "evil", value: "x" }] } }] }).ok,
    false,
  );
});

test("db: pipeline URL only for Turso hosts, configured check hides values", () => {
  assert.equal(
    tursoPipelineUrl({ TURSO_DATABASE_URL: "libsql://roamready-x.aws-ap-southeast-1.turso.io" }),
    "https://roamready-x.aws-ap-southeast-1.turso.io/v2/pipeline",
  );
  assert.equal(tursoPipelineUrl({ TURSO_DATABASE_URL: "https://evil.example.com" }), "");
  assert.equal(tursoPipelineUrl({}), "");
  assert.equal(tursoConfigured({ TURSO_DATABASE_URL: "libsql://db.turso.io" }), false);
  assert.equal(
    tursoConfigured({ TURSO_DATABASE_URL: "libsql://db.turso.io", TURSO_AUTH_TOKEN: "t" }),
    true,
  );
});

function fakeDbExchange(handler, { method, headers, body }) {
  const { Readable } = require("node:stream");
  const req = Readable.from(body ? [Buffer.from(body)] : []);
  req.method = method;
  req.headers = headers;
  req.socket = { remoteAddress: "203.0.113.10" };
  let status = 0; let outHeaders = {}; let outBody = "";
  const res = {
    headersSent: false,
    writeHead(s, h) { status = s; outHeaders = h; this.headersSent = true; },
    write(c) { outBody += c; },
    end(c) { if (c) outBody += c; },
  };
  return handler(req, res).then(() => ({ status, headers: outHeaders, body: outBody }));
}

test("db: handler auth, forward with Turso token, errors never echo secrets", async () => {
  process.env.LLM_PROXY_SECRET = "unit-test-secret-value";
  process.env.TURSO_DATABASE_URL = "libsql://roamready-test.turso.io";
  process.env.TURSO_AUTH_TOKEN = "turso-token-value";
  const handler = require("../api/db");
  const realFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url: String(url), auth: init.headers.Authorization, body: init.body });
    return new Response(JSON.stringify({ results: [{ type: "ok" }] }), { status: 200 });
  };
  try {
    const health = await fakeDbExchange(handler, { method: "GET", headers: {} });
    assert.equal(health.status, 200);
    assert.equal(JSON.parse(health.body).tursoConfigured, true);
    assert.doesNotMatch(health.body, /turso-token-value|unit-test-secret/);

    const unauth = await fakeDbExchange(handler, {
      method: "POST",
      headers: { authorization: "Bearer wrong-guess", "x-forwarded-for": "203.0.113.11" },
      body: JSON.stringify({ requests: [{ type: "close" }] }),
    });
    assert.equal(unauth.status, 401);
    assert.doesNotMatch(unauth.body, /turso-token-value|unit-test-secret|wrong-guess/);
    assert.equal(calls.length, 0);

    const okRes = await fakeDbExchange(handler, {
      method: "POST",
      headers: { authorization: "Bearer unit-test-secret-value", "x-forwarded-for": "203.0.113.12" },
      body: JSON.stringify({
        requests: [
          { type: "execute", stmt: { sql: "SELECT 1", args: [] } },
          { type: "close" },
        ],
      }),
    });
    assert.equal(okRes.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://roamready-test.turso.io/v2/pipeline");
    assert.equal(calls[0].auth, "Bearer turso-token-value");

    // Upstream failure -> generic 502, no token/URL leak.
    global.fetch = async () => new Response("upstream detail with turso-token-value", { status: 500 });
    const failed = await fakeDbExchange(handler, {
      method: "POST",
      headers: { authorization: "Bearer unit-test-secret-value", "x-forwarded-for": "203.0.113.13" },
      body: JSON.stringify({ requests: [{ type: "close" }] }),
    });
    assert.equal(failed.status, 502);
    assert.doesNotMatch(failed.body, /turso-token-value|turso\.io|upstream detail/);
  } finally {
    global.fetch = realFetch;
    delete process.env.LLM_PROXY_SECRET;
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
  }
});
