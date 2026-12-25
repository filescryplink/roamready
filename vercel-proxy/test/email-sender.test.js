"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  sanitizeEmailChunk,
  addNameDefault,
  buildTwilioEmailPayload,
  sendEmailChunk,
  fetchEmailStats,
  emailConfigured,
} = require("../lib/email-sender");

const chunkInput = {
  fromName: "RoamReady",
  fromAddress: "contact@roamready.cv",
  subject: "Hello",
  bodyText: "Hi {{name}}",
  bodyHtml: "<p>Hi {{name}}</p>",
  recipients: [
    { email: "jane@example.com", name: "Jane" },
    { email: "JANE@example.com", name: "Dupe" },
    { email: "bad", name: "" },
  ],
};

test("sanitize dedupes and drops invalid recipients", () => {
  const verdict = sanitizeEmailChunk(chunkInput);
  assert.equal(verdict.ok, true);
  assert.deepEqual(verdict.chunk.recipients, [
    { email: "jane@example.com", name: "Jane" },
  ]);
});

test("sanitize rejects other from domains and oversized chunks", () => {
  assert.equal(sanitizeEmailChunk({
    ...chunkInput, fromAddress: "x@evil.example",
  }).ok, false);
  const many = Array.from({ length: 101 }, (_, i) => ({
    email: `u${i}@example.com`, name: "",
  }));
  assert.equal(sanitizeEmailChunk({ ...chunkInput, recipients: many }).ok, false);
});

test("payload carries Liquid name variables", () => {
  const verdict = sanitizeEmailChunk(chunkInput);
  const payload = buildTwilioEmailPayload(verdict.chunk);
  assert.deepEqual(payload.from, { address: "contact@roamready.cv", name: "RoamReady" });
  assert.deepEqual(payload.to, [{
    address: "jane@example.com", name: "Jane",
    variables: { rcpt: "jane@example.com", name: "Jane" },
  }]);
  assert.equal(payload.content.subject, "Hello");
});

test("payload adds Liquid default filter to every {{name}} occurrence", () => {
  // Twilio validation: all template variable occurrences must have
  // default values via the 'default' filter (live 400, 22/12/2026).
  const verdict = sanitizeEmailChunk({
    ...chunkInput,
    subject: "Hi {{name}} / {{ name }}",
    bodyText: "Hi {{name}}, again {{  name  }} and {{- name -}}",
    bodyHtml: "<p>Hi {{name}}</p><p>{{ name }}</p>",
  });
  const payload = buildTwilioEmailPayload(verdict.chunk);
  // Single quotes only: Twilio rejects double-quoted Liquid defaults.
  const withDefault = "{{ name | default: 'there' }}";
  assert.equal(payload.content.subject, `Hi ${withDefault} / ${withDefault}`);
  assert.equal(payload.content.text,
    `Hi ${withDefault}, again ${withDefault} and ${withDefault}`);
  assert.equal(payload.content.html,
    `<p>Hi ${withDefault}</p><p>${withDefault}</p>`);
  assert.equal(payload.to[0].variables.name, "Jane");
  assert.doesNotMatch(
    payload.content.subject + payload.content.text + payload.content.html,
    /\{\{-?\s*name\s*-?\}\}/);
});

test("addNameDefault leaves existing default filters unchanged", () => {
  assert.equal(addNameDefault('Hi {{ name | default: "friend" }}'),
    'Hi {{ name | default: "friend" }}');
  assert.equal(addNameDefault("Hi {{name|default:'friend'}}"),
    "Hi {{name|default:'friend'}}");
  // Other filters keep working, default appended after them.
  assert.equal(addNameDefault("Hi {{ name | upcase }}"),
    "Hi {{ name | upcase | default: 'there' }}");
  assert.equal(addNameDefault("No placeholder"), "No placeholder");
});

test("send uses Basic auth and returns operationId only", async () => {
  const verdict = sanitizeEmailChunk(chunkInput);
  let seen = null;
  const fakeFetch = async (url, init) => {
    seen = { url, init };
    return {
      ok: true, status: 202,
      json: async () => ({ operationId: "op-123", secretEcho: "nope" }),
    };
  };
  const env = { TWILIO_API_KEY_SID: "SKtest", TWILIO_API_KEY_SECRET: "shh" };
  const result = await sendEmailChunk(env, verdict.chunk, fakeFetch);
  assert.equal(seen.url, "https://comms.twilio.com/v1/Emails");
  assert.match(seen.init.headers.Authorization, /^Basic /);
  assert.deepEqual(result, { ok: true, status: 202, operationId: "op-123", sent: 1 });
});

test("upstream rejection never leaks body or credentials", async () => {
  const verdict = sanitizeEmailChunk(chunkInput);
  const fakeFetch = async () => ({
    ok: false, status: 400,
    json: async () => ({ message: "detail with shh inside" }),
  });
  const env = { TWILIO_API_KEY_SID: "SKtest", TWILIO_API_KEY_SECRET: "shh" };
  const result = await sendEmailChunk(env, verdict.chunk, fakeFetch);
  assert.equal(result.ok, false);
  assert.ok(!JSON.stringify(result).includes("shh"));
  assert.equal(emailConfigured({}), false);
  assert.equal(emailConfigured(env), true);
});

test("upstream error surfaces sanitized status, code and detail", async () => {
  const verdict = sanitizeEmailChunk(chunkInput);
  const fakeFetch = async () => ({
    ok: false, status: 403,
    json: async () => ({
      code: 20003,
      title: "Permission denied for jane@example.com with shh",
    }),
  });
  const env = { TWILIO_API_KEY_SID: "SKtest", TWILIO_API_KEY_SECRET: "shh" };
  const result = await sendEmailChunk(env, verdict.chunk, fakeFetch);
  assert.equal(result.ok, false);
  assert.equal(result.upstreamStatus, 403);
  assert.equal(result.upstreamCode, "20003");
  assert.match(result.error, /HTTP 403, code 20003/);
  assert.ok(!result.error.includes("jane@example.com"));
  assert.ok(!result.error.includes("shh"));
});

test("401/403 with API key retries once with account credentials", async () => {
  const verdict = sanitizeEmailChunk(chunkInput);
  const auths = [];
  const fakeFetch = async (url, init) => {
    auths.push(Buffer.from(
      init.headers.Authorization.slice(6), "base64").toString());
    if (auths.length === 1) {
      return { ok: false, status: 403,
        json: async () => ({ code: 20003, title: "Forbidden" }) };
    }
    return { ok: true, status: 202,
      json: async () => ({ operationId: "op-fallback" }) };
  };
  const env = {
    TWILIO_API_KEY_SID: "SKtest", TWILIO_API_KEY_SECRET: "keysecret",
    TWILIO_ACCOUNT_SID: "ACtest", TWILIO_AUTH_TOKEN: "acctoken",
  };
  const result = await sendEmailChunk(env, verdict.chunk, fakeFetch);
  assert.equal(result.ok, true);
  assert.equal(result.operationId, "op-fallback");
  assert.deepEqual(auths, ["SKtest:keysecret", "ACtest:acctoken"]);
});

test("400 rejection does not retry with other credentials", async () => {
  const verdict = sanitizeEmailChunk(chunkInput);
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    return { ok: false, status: 400,
      json: async () => ({ code: 21211, title: "Bad payload" }) };
  };
  const env = {
    TWILIO_API_KEY_SID: "SKtest", TWILIO_API_KEY_SECRET: "keysecret",
    TWILIO_ACCOUNT_SID: "ACtest", TWILIO_AUTH_TOKEN: "acctoken",
  };
  const result = await sendEmailChunk(env, verdict.chunk, fakeFetch);
  assert.equal(result.ok, false);
  assert.equal(calls, 1);
});

test("payload: name fallback, tags, rcpt variable for tracking", () => {
  const verdict = sanitizeEmailChunk({
    ...chunkInput, campaignTag: "sender-abc123",
    recipients: [{ email: "breaths.bale@gmail.com", name: "" }],
  });
  const payload = buildTwilioEmailPayload(verdict.chunk);
  assert.equal(payload.to[0].name, undefined);
  assert.equal(payload.to[0].variables.name, "breaths.bale");
  assert.deepEqual(payload.tags, { campaign: "sender-abc123", app: "roamready" });
  const plain = buildTwilioEmailPayload(sanitizeEmailChunk({
    ...chunkInput, bodyText: "Hello", bodyHtml: "<p>Hello</p>",
    recipients: [{ email: "a@x.com", name: "" }],
  }).chunk);
  assert.deepEqual(plain.to[0].variables, { rcpt: "a@x.com" });
});

test("400 empty body retries with account credentials once", async () => {
  const env = { TWILIO_API_KEY_SID: "SKx", TWILIO_API_KEY_SECRET: "s1",
    TWILIO_ACCOUNT_SID: "ACx", TWILIO_AUTH_TOKEN: "s2" };
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return calls === 1
      ? new Response("", { status: 400 })
      : Response.json({ operationId: "op1" }, { status: 202 });
  };
  const verdict = sanitizeEmailChunk(chunkInput);
  const result = await sendEmailChunk(env, verdict.chunk, fetchImpl);
  assert.equal(result.ok, true);
  assert.equal(calls, 2);
});

test("generic extraction: errors[] SendGrid-style shape surfaces field+message", async () => {
  const verdict = sanitizeEmailChunk(chunkInput);
  const fakeFetch = async () => new Response(JSON.stringify({
    errors: [{ code: "invalid_from", field: "from.address",
      message: "From jane@example.com not verified, key shh" }],
  }), { status: 400, headers: { "content-type": "application/json" } });
  const env = { TWILIO_API_KEY_SID: "SKtest", TWILIO_API_KEY_SECRET: "shh" };
  const result = await sendEmailChunk(env, verdict.chunk, fakeFetch);
  assert.equal(result.upstreamCode, "invalid_from");
  assert.match(result.error, /from\.address: From \[email\] not verified/);
  assert.ok(!result.error.includes("shh"));
  assert.ok(!result.error.includes("jane@example.com"));
});

test("generic extraction: nested error + violations, type/param", async () => {
  const { sanitizeUpstreamError } = require("../lib/email-sender");
  const out = sanitizeUpstreamError({
    error: { code: 21211, violations: [
      { param: "tags.campaign", type: "invalid_value",
        description: "Tag value too long for a@b.com" }] },
  }, ["shh"]);
  assert.equal(out.code, "21211");
  assert.match(out.detail, /tags\.campaign: Tag value too long/);
  assert.equal(out.keys, "error");
});

test("stats parses Twilio to[] array and OPENED/CLICKED statuses", async () => {
  const env = { TWILIO_API_KEY_SID: "SKx", TWILIO_API_KEY_SECRET: "s1" };
  const fetchImpl = async () => ({ ok: true, status: 200,
    json: async () => ({ data: [
      { status: "OPENED", to: [{ address: "a@x.com", name: "A" }] },
      { status: "CLICKED", to: [{ address: "b@x.com" }] },
      { status: "DELIVERED", to: [{ address: "c@x.com" }] },
      { status: "UNDELIVERED", to: { address: "d@x.com" } },
    ] }) });
  const result = await fetchEmailStats(env, ["comms_operation_abc123"], fetchImpl);
  assert.equal(result.ok, true);
  assert.deepEqual(result.stats, { total: 4, delivered: 3, opened: 2,
    clicked: 1, undelivered: 1, failed: 0 });
  assert.deepEqual(result.recipients[0], { email: "a@x.com", status: "OPENED" });
});
