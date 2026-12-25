"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { test } = require("node:test");
const {
  sanitizeTwilioAction,
  runTwilioAction,
  DIRECT_APP_FRIENDLY_NAME,
  DIRECT_APP_VOICE_URL,
} = require("../lib/twilio");

const ENV = {
  TWILIO_ACCOUNT_SID: "AC" + "1".repeat(32),
  TWILIO_API_KEY_SID: "SK" + "2".repeat(32),
  TWILIO_API_KEY_SECRET: "api-key-secret-value",
  TWILIO_AUTH_TOKEN: "auth-token-value",
};
const IDENTITY = "rr_" + "a".repeat(24);
const APP_SID = "AP" + "b".repeat(32);
const PUSH_SID = "CR" + "c".repeat(32);

function mockFetch(routes) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    for (const [match, status, data] of routes) {
      if (url.includes(match)) {
        return { status, json: async () => data };
      }
    }
    return { status: 404, json: async () => ({ message: "not found" }) };
  };
  fn.calls = calls;
  return fn;
}

function decodeJwt(token) {
  const [h, p, sig] = token.split(".");
  const dec = (x) => JSON.parse(
    Buffer.from(x.replace(/-/g, "+").replace(/_/g, "/"), "base64")
      .toString("utf8"));
  return { header: dec(h), payload: dec(p), signingInput: h + "." + p, sig };
}

test("sanitize voice-token: identity + push SID strict", () => {
  assert.equal(sanitizeTwilioAction(
    { action: "voice-token", identity: IDENTITY }).ok, true);
  assert.equal(sanitizeTwilioAction(
    { action: "voice-token", identity: IDENTITY, pushCredentialSid: PUSH_SID }).ok, true);
  assert.equal(sanitizeTwilioAction(
    { action: "voice-token", identity: "alice" }).ok, false);
  assert.equal(sanitizeTwilioAction(
    { action: "voice-token", identity: IDENTITY, pushCredentialSid: "CRx" }).ok, false);
});

test("voice-token: reuses existing TwiML App, JWT grants correct", async () => {
  const fetchFn = mockFetch([
    ["/Applications.json", 200, { applications: [{
      sid: APP_SID, friendly_name: DIRECT_APP_FRIENDLY_NAME,
      voice_url: DIRECT_APP_VOICE_URL, voice_method: "POST",
    }] }],
  ]);
  const verdict = sanitizeTwilioAction(
    { action: "voice-token", identity: IDENTITY, pushCredentialSid: PUSH_SID });
  const { status, body } = await runTwilioAction(ENV, verdict.action, fetchFn);
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.applicationSid, APP_SID);
  assert.equal(body.pushConfigured, true);
  // Only the list call: no create/update when the app is current.
  assert.equal(fetchFn.calls.length, 1);
  assert.ok(fetchFn.calls[0].url.includes("FriendlyName="));
  const { header, payload, signingInput, sig } = decodeJwt(body.token);
  assert.deepEqual(header, { typ: "JWT", alg: "HS256", cty: "twilio-fpa;v=1" });
  assert.equal(payload.iss, ENV.TWILIO_API_KEY_SID);
  assert.equal(payload.sub, ENV.TWILIO_ACCOUNT_SID);
  assert.equal(payload.exp - payload.iat, 3600);
  assert.equal(body.expiresAt, payload.exp * 1000);
  assert.equal(payload.grants.identity, IDENTITY);
  assert.deepEqual(payload.grants.voice, {
    incoming: { allow: true },
    outgoing: { application_sid: APP_SID },
    push_credential_sid: PUSH_SID,
  });
  const expected = crypto.createHmac("sha256", ENV.TWILIO_API_KEY_SECRET)
    .update(signingInput).digest("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  assert.equal(sig, expected);
  assert.ok(!JSON.stringify(body).includes(ENV.TWILIO_API_KEY_SECRET));
});

test("voice-token: creates TwiML App when missing, updates stale URL", async () => {
  const createFetch = mockFetch([
    ["/Applications.json?PageSize", 200, { applications: [] }],
    ["/Applications.json", 201, { sid: APP_SID }],
  ]);
  const created = await runTwilioAction(ENV,
    { kind: "voice-token", identity: IDENTITY }, createFetch);
  assert.equal(created.body.ok, true);
  assert.equal(created.body.pushConfigured, false);
  const post = createFetch.calls.find((c) => c.init.method === "POST");
  const form = new URLSearchParams(post.init.body);
  assert.equal(form.get("FriendlyName"), DIRECT_APP_FRIENDLY_NAME);
  assert.equal(form.get("VoiceUrl"), "https://roamready.cv/twiml/client");
  assert.equal(form.get("VoiceMethod"), "POST");
  const { payload } = decodeJwt(created.body.token);
  assert.equal(payload.grants.voice.push_credential_sid, undefined);

  const staleFetch = mockFetch([
    ["/Applications.json?PageSize", 200, { applications: [{
      sid: APP_SID, friendly_name: DIRECT_APP_FRIENDLY_NAME,
      voice_url: "https://old.example/twiml", voice_method: "GET",
    }] }],
    [`/Applications/${APP_SID}.json`, 200, { sid: APP_SID }],
  ]);
  const updated = await runTwilioAction(ENV,
    { kind: "voice-token", identity: IDENTITY }, staleFetch);
  assert.equal(updated.body.ok, true);
  assert.ok(staleFetch.calls.some(
    (c) => c.url.includes(`/Applications/${APP_SID}.json`) &&
      c.init.method === "POST"));
});

test("voice-token: auth-token-only env cannot mint", async () => {
  const { status, body } = await runTwilioAction(
    { TWILIO_ACCOUNT_SID: ENV.TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN: "x" },
    { kind: "voice-token", identity: IDENTITY },
    mockFetch([]));
  assert.equal(status, 503);
  assert.equal(body.code, "not_configured");
});

const SERVICE_ACCOUNT = {
  type: "service_account",
  project_id: "roamready-51dfa",
  private_key_id: "abc123",
  private_key: "-----BEGIN PRIVATE KEY-----\nFAKEKEYMATERIAL\n-----END PRIVATE KEY-----\n",
  client_email: "firebase-adminsdk@roamready-51dfa.iam.gserviceaccount.com",
  client_id: "1234567890",
  auth_uri: "https://accounts.google.com/o/oauth2/auth",
  token_uri: "https://oauth2.googleapis.com/token",
};

test("sanitize create-push-credential: strict service account", () => {
  assert.equal(sanitizeTwilioAction({
    action: "create-push-credential", serviceAccount: SERVICE_ACCOUNT,
  }).ok, true);
  assert.equal(sanitizeTwilioAction({
    action: "create-push-credential",
    serviceAccount: { ...SERVICE_ACCOUNT, extra: "x" },
  }).ok, false);
  assert.equal(sanitizeTwilioAction({
    action: "create-push-credential",
    serviceAccount: { ...SERVICE_ACCOUNT, type: "authorized_user" },
  }).ok, false);
  assert.equal(sanitizeTwilioAction({
    action: "create-push-credential",
    serviceAccount: { ...SERVICE_ACCOUNT, client_email: "a@evil.example" },
  }).ok, false);
  assert.equal(sanitizeTwilioAction({
    action: "create-push-credential", serviceAccount: "json-string",
  }).ok, false);
});

test("create-push-credential: Notify API, SID only, no secret leak", async () => {
  const fetchFn = mockFetch([
    ["notify.twilio.com/v1/Credentials", 201, { sid: PUSH_SID, type: "fcm" }],
  ]);
  const verdict = sanitizeTwilioAction({
    action: "create-push-credential", serviceAccount: SERVICE_ACCOUNT,
  });
  const { status, body } = await runTwilioAction(ENV, verdict.action, fetchFn);
  assert.equal(status, 200);
  assert.deepEqual(body, { ok: true, pushCredentialSid: PUSH_SID });
  assert.ok(!JSON.stringify(body).includes("FAKEKEYMATERIAL"));
  const form = new URLSearchParams(fetchFn.calls[0].init.body);
  assert.equal(form.get("Type"), "fcm");
  assert.equal(form.get("FriendlyName"), "roamready-direct-app-fcm");
  assert.deepEqual(JSON.parse(form.get("Secret")), SERVICE_ACCOUNT);

  // Twilio error text is never forwarded (could quote the secret).
  const failFetch = mockFetch([
    ["notify.twilio.com/v1/Credentials", 400,
      { message: "bad secret FAKEKEYMATERIAL" }],
  ]);
  const failed = await runTwilioAction(ENV, verdict.action, failFetch);
  assert.equal(failed.body.ok, false);
  assert.ok(!JSON.stringify(failed.body).includes("FAKEKEYMATERIAL"));
});
