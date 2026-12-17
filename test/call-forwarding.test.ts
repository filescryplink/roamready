import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  defaultPhoneSetup,
  isAfterHours,
  parsePhoneSetup,
  validatePhoneSetup,
} from "../src/phone-setup";
import { buildForwardTwiml, buildTwiml, buildVoicemailTwiml } from "../src/twiml";
import { RelaySession } from "../src/session";
import { MockLlm } from "../src/mock";
import { RateLimiter } from "../src/guards";
import { SessionRegistry } from "../src/registry";
import { buyNumber, resolveTwilioCreds, searchAvailableNumbers, twilioRestConfigured } from "../src/twilio-numbers";
import type { Config } from "../src/config";
import type { OutboundMessage } from "../src/types";

const fwd = {
  enabled: true,
  number: "+84 912 345 678",
  onDtmfZero: true,
  onHumanRequest: true,
  afterHours: true,
  businessStart: "09:00",
  businessEnd: "17:00",
  timezone: "Asia/Saigon",
  message: "Connecting you & team <now>.",
};

test("forwarding: validate number, loop guard, hours, timezone", () => {
  const ok = validatePhoneSetup({ phoneNumber: "+14155550123", forwarding: fwd });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.setup.forwarding.number, "+84912345678");
  assert.equal(validatePhoneSetup({ forwarding: { ...fwd, number: "123" } }).ok, false);
  assert.equal(
    validatePhoneSetup({ phoneNumber: "+84912345678", forwarding: fwd }).ok,
    false,
    "loop to own number blocked",
  );
  assert.equal(
    validatePhoneSetup({ forwarding: { ...fwd, number: "" } }).ok,
    false,
    "enabled needs number",
  );
  assert.equal(
    validatePhoneSetup({ forwarding: { ...fwd, businessStart: "9am" } }).ok,
    false,
  );
  assert.equal(
    validatePhoneSetup({ forwarding: { ...fwd, timezone: "Mars/Olympus" } }).ok,
    false,
  );
});

test("controls + lists: ranges and E.164 lists validated", () => {
  const ok = validatePhoneSetup({
    controls: {
      maxCallDurationSeconds: 300,
      maxConcurrentCalls: 5,
      rateLimitPerHour: 3,
      dailyMinuteCap: 120,
      outsideHoursAction: "voicemail",
      voicemailMessage: "Leave a message.",
    },
    blocklist: "+14155550111\n+14155550111",
    priorityList: ["+84912345678"],
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(ok.setup.blocklist, ["+14155550111"]);
    assert.equal(ok.setup.controls.dailyMinuteCap, 120);
  }
  assert.equal(validatePhoneSetup({ controls: { maxCallDurationSeconds: 30 } }).ok, false);
  assert.equal(validatePhoneSetup({ controls: { maxConcurrentCalls: 99 } }).ok, false);
  assert.equal(validatePhoneSetup({ blocklist: "abc" }).ok, false);
});

test("after hours: business window in configured timezone", () => {
  const setup = { ...defaultPhoneSetup(), forwarding: { ...defaultPhoneSetup().forwarding, ...fwd, alwaysOn24x7: false, number: "+84912345678" } };
  // 03:00 UTC = 10:00 Asia/Saigon -> inside. 15:00 UTC = 22:00 -> outside.
  assert.equal(isAfterHours(setup, new Date("2026-12-14T03:00:00Z")), false);
  assert.equal(isAfterHours(setup, new Date("2026-12-14T15:00:00Z")), true);
});

test("always-on 24/7: bypasses outside hours, on by default", async () => {
  // Outside the 09:00-17:00 Asia/Saigon window (22:00 local) with
  // afterHours forwarding on: always-on still counts as inside.
  const base = {
    ...defaultPhoneSetup(),
    forwarding: { ...defaultPhoneSetup().forwarding, ...fwd, alwaysOn24x7: false, number: "+84912345678" },
  };
  const night = new Date("2026-12-14T15:00:00Z");
  assert.equal(isAfterHours(base, night), true);
  const alwaysOn = {
    ...base,
    forwarding: { ...base.forwarding, alwaysOn24x7: true },
  };
  assert.equal(isAfterHours(alwaysOn, night), false);
  assert.equal(isAfterHours(alwaysOn, new Date("2026-12-14T20:00:00Z")), false); // 03:00 local
  // 24/7 is the default: missing/junk = on, only explicit false = off.
  const on = validatePhoneSetup({ forwarding: { ...fwd, alwaysOn24x7: true } });
  assert.equal(on.ok && on.setup.forwarding.alwaysOn24x7, true);
  const off = validatePhoneSetup({ forwarding: { ...fwd, alwaysOn24x7: false } });
  assert.equal(off.ok && off.setup.forwarding.alwaysOn24x7, false);
  const junk = validatePhoneSetup({ forwarding: { ...fwd, alwaysOn24x7: "yes" } });
  assert.equal(junk.ok && junk.setup.forwarding.alwaysOn24x7, true);
  // Old saved setup without the field now parses as on (default).
  const legacy = parsePhoneSetup({ forwarding: fwd, version: 3 });
  assert.equal(legacy.forwarding.alwaysOn24x7, true);
  assert.equal(defaultPhoneSetup().forwarding.alwaysOn24x7, true);
  // UI: toggle + hint + grey-out wiring present.
  const html = await readFile("public/dashboard.html", "utf8");
  assert.ok(html.includes('id="always-on-24x7"'));
  assert.ok(html.includes('data-i18n="alwaysOn24x7"'));
  assert.ok(html.includes('data-i18n="alwaysOn24x7Hint"'));
  const js = await readFile("public/app.js", "utf8");
  assert.match(js, /"alwaysOn24x7": "AI agent active 24\/7"/);
  assert.match(js, /"alwaysOn24x7": "AI agent hoạt động 24\/24"/);
  assert.match(js, /alwaysOn24x7: \$\("always-on-24x7"\)\.checked/);
  assert.match(js, /applyAlwaysOnState/);
});

test("twiml: Connect action, Dial forward escaped, voicemail record", () => {
  const config = {
    publicWsUrl: "wss://roamready.example/relay",
    relayLanguage: "en-US",
    relayTtsProvider: "ElevenLabs",
    relayVoice: "",
    relayTranscriptionProvider: "Deepgram",
    welcomeGreeting: "Hello.",
  } as Config;
  const twiml = buildTwiml(config, undefined, "https://roamready.example/twiml/handoff");
  assert.match(twiml, /<Connect action="https:\/\/roamready\.example\/twiml\/handoff">/);
  const dial = buildForwardTwiml({
    number: "+84912345678",
    message: fwd.message,
    summary: "Caller asked <price> & hours",
    dialActionUrl: "https://roamready.example/twiml/dial-result",
  });
  assert.match(dial, /<Dial timeout="25" action="https:\/\/roamready\.example\/twiml\/dial-result" method="POST">\+84912345678<\/Dial>/);
  assert.match(dial, /Connecting you &amp; team &lt;now&gt;\./);
  assert.match(dial, /Caller asked &lt;price&gt; &amp; hours/);
  const vm = buildVoicemailTwiml({ message: "Leave a message.", recordActionUrl: "https://x/record" });
  assert.match(vm, /<Record maxLength="120"/);
});

function makeSession(sent: OutboundMessage[], events: string[]) {
  return new RelaySession({
    llm: new MockLlm(),
    rateLimiter: new RateLimiter(100),
    maxCallDurationSeconds: 240,
    maxTokensPerCall: 4000,
    forwarding: { enabled: true, onDtmfZero: true, onHumanRequest: true, message: fwd.message },
    send: (m) => sent.push(m),
    onDashboardEvent: (e) => events.push(e.kind),
  });
}

test("session: DTMF 0 forwards with handoff summary + dashboard event", async () => {
  const sent: OutboundMessage[] = [];
  const events: string[] = [];
  const s = makeSession(sent, events);
  await s.handleMessage({ type: "setup", callSid: "CA1", from: "+14155550123" } as never);
  await s.handleMessage({ type: "dtmf", digit: "0" });
  const end = sent.find((m) => m.type === "end");
  assert.ok(end && end.type === "end");
  assert.match(end.handoffData ?? "", /forward_dtmf_zero/);
  assert.ok(events.includes("call_forwarded"));
});

test("session: human request forwards; disabled forwarding keeps old behavior", async () => {
  const sent: OutboundMessage[] = [];
  const events: string[] = [];
  const s = makeSession(sent, events);
  await s.handleMessage({ type: "setup", callSid: "CA2", from: "+14155550123" } as never);
  await s.handleMessage({ type: "prompt", voicePrompt: "Please let me speak to a human", last: true });
  const end = sent.find((m) => m.type === "end");
  assert.ok(end && end.type === "end");
  assert.match(end.handoffData ?? "", /forward_human_request/);
  assert.match(end.handoffData ?? "", /speak to a human/);

  const sent2: OutboundMessage[] = [];
  const s2 = new RelaySession({
    llm: new MockLlm(),
    rateLimiter: new RateLimiter(100),
    maxCallDurationSeconds: 240,
    maxTokensPerCall: 4000,
    send: (m) => sent2.push(m),
  });
  await s2.handleMessage({ type: "setup", callSid: "CA3", from: "+14155550123" } as never);
  await s2.handleMessage({ type: "dtmf", digit: "0" });
  const end2 = sent2.find((m) => m.type === "end");
  assert.ok(end2 && end2.type === "end");
  assert.match(end2.handoffData ?? "", /"dtmf_zero"/);
});

test("registry: blocklist, priority bypass, daily cap, used minutes", () => {
  const r = new SessionRegistry(10, 20);
  const now = Date.parse("2026-12-14T03:00:00Z");
  assert.deepEqual(
    r.admit("CA-b", "+14155550111", 5, now, 240000, { blocklist: ["+14155550111"] }),
    { allowed: false, reason: "blocked" },
  );
  for (let i = 0; i < 3; i++) {
    assert.equal(r.admit(`CA-p${i}`, "+84912345678", 1, now + i, 240000, {
      priorityList: ["+84912345678"],
    }).allowed, true, "priority bypasses hourly limit");
  }
  r.recordEvent({ kind: "call_ended", callSid: "CA-p0", reason: "done" }, now + 10 * 60000);
  assert.ok(r.usedMinutesToday(now + 10 * 60000) >= 10);
  assert.deepEqual(
    r.admit("CA-cap", "+14155550199", 5, now + 11 * 60000, 240000, { dailyMinuteCap: 5 }),
    { allowed: false, reason: "daily_cap" },
  );
});

function mockFetch(routes: Record<string, { status: number; body: unknown }>, calls: string[]) {
  return (async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url} ${String(init?.body ?? "")} AUTH=${String((init?.headers as Record<string,string> | undefined)?.Authorization ?? "")}`);
    for (const [key, value] of Object.entries(routes)) {
      if (url.includes(key)) {
        return { status: value.status, json: async () => value.body } as Response;
      }
    }
    return { status: 404, json: async () => ({ message: "not found" }) } as Response;
  }) as typeof fetch;
}

const creds = { accountSid: "ACtest", authToken: "secret-token-value" };

test("twilio creds: API key preferred, auth token fallback, missing keys", async () => {
  // Preferred: Standard API key pair + account SID in URL.
  const apiCreds = resolveTwilioCreds({
    TWILIO_ACCOUNT_SID: "ACtest",
    TWILIO_API_KEY_SID: "SKtest",
    TWILIO_API_KEY_SECRET: "api-key-secret-value",
    TWILIO_AUTH_TOKEN: "secret-token-value",
  });
  assert.ok(apiCreds);
  assert.equal(twilioRestConfigured({
    TWILIO_ACCOUNT_SID: "ACtest",
    TWILIO_API_KEY_SID: "SKtest",
    TWILIO_API_KEY_SECRET: "api-key-secret-value",
  }), true);
  const calls: string[] = [];
  const fetchFn = mockFetch({
    AvailablePhoneNumbers: { status: 200, body: { available_phone_numbers: [] } },
  }, calls);
  await searchAvailableNumbers(apiCreds, { country: "US" }, fetchFn);
  assert.match(calls[0], /Accounts\/ACtest\//);
  assert.ok(calls[0].includes("AUTH=Basic " + Buffer.from("SKtest:api-key-secret-value").toString("base64")));

  // Fallback: account SID + auth token.
  const fallback = resolveTwilioCreds({
    TWILIO_ACCOUNT_SID: "ACtest",
    TWILIO_AUTH_TOKEN: "secret-token-value",
  });
  assert.ok(fallback);
  const calls2: string[] = [];
  await searchAvailableNumbers(fallback, { country: "US" }, mockFetch({
    AvailablePhoneNumbers: { status: 200, body: { available_phone_numbers: [] } },
  }, calls2));
  assert.ok(calls2[0].includes("AUTH=Basic " + Buffer.from("ACtest:secret-token-value").toString("base64")));

  // Incomplete keys: not configured.
  assert.equal(resolveTwilioCreds({}), null);
  assert.equal(resolveTwilioCreds({ TWILIO_API_KEY_SID: "SKtest", TWILIO_API_KEY_SECRET: "x" }), null);
  assert.equal(resolveTwilioCreds({ TWILIO_ACCOUNT_SID: "ACtest", TWILIO_API_KEY_SID: "SKtest" }), null);
  assert.equal(twilioRestConfigured({ TWILIO_ACCOUNT_SID: "ACtest" }), false);
});

test("twilio numbers: search parses, secret never in result", async () => {
  const calls: string[] = [];
  const fetchFn = mockFetch({
    AvailablePhoneNumbers: {
      status: 200,
      body: {
        available_phone_numbers: [{
          phone_number: "+14155550123",
          friendly_name: "(415) 555-0123",
          locality: "San Francisco",
          region: "CA",
          capabilities: { voice: true, sms: true },
          price: "1.15",
        }],
      },
    },
  }, calls);
  const res = await searchAvailableNumbers(creds, { country: "US", areaCode: "415" }, fetchFn);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.numbers[0].phoneNumber, "+14155550123");
    assert.equal(res.numbers[0].monthlyPrice, 1.15);
    assert.doesNotMatch(JSON.stringify(res), /secret-token-value/);
  }
  assert.match(calls[0], /AreaCode=415/);
});

test("twilio numbers: trial and low balance refuse before purchase", async () => {
  const calls: string[] = [];
  const trialFetch = mockFetch({
    "Balance.json": { status: 200, body: { balance: "0.00", currency: "USD" } },
    "ACtest.json": { status: 200, body: { type: "Trial" } },
  }, calls);
  const trial = await buyNumber(creds, {
    phoneNumber: "+14155550123",
    webhookUrl: "https://roamready.example/twiml",
  }, trialFetch);
  assert.equal(trial.ok, false);
  if (!trial.ok) assert.equal(trial.code, "trial");
  assert.ok(!calls.some((c) => c.includes("IncomingPhoneNumbers")), "no purchase attempted");

  const lowFetch = mockFetch({
    "Balance.json": { status: 200, body: { balance: "0.50", currency: "USD" } },
    "ACtest.json": { status: 200, body: { type: "Full" } },
  }, calls);
  const low = await buyNumber(creds, {
    phoneNumber: "+14155550123",
    webhookUrl: "https://roamready.example/twiml",
    expectedMonthlyPrice: 1.15,
  }, lowFetch);
  assert.equal(low.ok, false);
  if (!low.ok) assert.equal(low.code, "insufficient");
});

test("twilio numbers: buy attaches webhook and returns number", async () => {
  const calls: string[] = [];
  const fetchFn = mockFetch({
    "Balance.json": { status: 200, body: { balance: "25.00", currency: "USD" } },
    "ACtest.json": { status: 200, body: { type: "Full" } },
    IncomingPhoneNumbers: {
      status: 201,
      body: {
        sid: "PN123",
        phone_number: "+14155550123",
        voice_url: "https://roamready.example/twiml",
      },
    },
  }, calls);
  const res = await buyNumber(creds, {
    phoneNumber: "+14155550123",
    webhookUrl: "https://roamready.example/twiml",
    expectedMonthlyPrice: 1.15,
  }, fetchFn);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.webhookSet, true);
    assert.doesNotMatch(JSON.stringify(res), /secret-token-value/);
  }
  const buyCall = calls.find((c) => c.includes("IncomingPhoneNumbers"));
  assert.ok(buyCall);
  assert.match(buyCall, /VoiceUrl=https%3A%2F%2Froamready\.example%2Ftwiml/);
});

test("dashboard: phone control center + forwarding + numbers UI present", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  for (const id of ["fwd-enabled", "fwd-number", "biz-start", "outside-action",
    "ctl-duration", "ctl-daily-cap", "blocklist", "priority-list",
    "number-search", "number-results", "browser-call-btn"]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  const js = await readFile("public/app.js", "utf8");
  assert.match(js, /call_forwarded/);
  assert.match(js, /numbers\/buy/);
  assert.match(js, /window\.confirm/);
});

test("timezones: US/Canada DST, no-DST zones, validation", async () => {
  const { localMinutes } = await import("../src/phone-setup");
  // New York: winter EST UTC-5, summer EDT UTC-4.
  assert.equal(localMinutes("America/New_York", new Date("2026-01-15T14:00:00Z")), 9 * 60);
  assert.equal(localMinutes("America/New_York", new Date("2026-07-15T14:00:00Z")), 10 * 60);
  // Toronto follows the same DST switch (Mar 8 2026 spring forward).
  assert.equal(localMinutes("America/Toronto", new Date("2026-03-08T06:30:00Z")), 90);
  assert.equal(localMinutes("America/Toronto", new Date("2026-03-08T07:30:00Z")), 210);
  // Phoenix + Regina never change: UTC-7 / UTC-6 all year.
  assert.equal(localMinutes("America/Phoenix", new Date("2026-01-15T14:00:00Z")), 7 * 60);
  assert.equal(localMinutes("America/Phoenix", new Date("2026-07-15T14:00:00Z")), 7 * 60);
  assert.equal(localMinutes("America/Regina", new Date("2026-07-15T14:00:00Z")), 8 * 60);
  // Newfoundland half-hour offset: winter UTC-3:30.
  assert.equal(localMinutes("America/St_Johns", new Date("2026-01-15T14:00:00Z")), 10 * 60 + 30);
  // Business window follows DST: 13:30Z is 08:30 EST (outside) but 09:30 EDT (inside).
  const mk = (timezone: string) => ({
    ...defaultPhoneSetup(),
    forwarding: { ...defaultPhoneSetup().forwarding, alwaysOn24x7: false, businessStart: "09:00", businessEnd: "17:00", timezone },
  });
  assert.equal(isAfterHours(mk("America/New_York"), new Date("2026-01-15T13:30:00Z")), true);
  assert.equal(isAfterHours(mk("America/New_York"), new Date("2026-07-15T13:30:00Z")), false);
  assert.equal(isAfterHours(mk("America/Vancouver"), new Date("2026-07-15T16:30:00Z")), false);
  // Every picker zone validates; bogus rejected.
  for (const zone of ["America/New_York", "America/Phoenix", "America/St_Johns",
    "America/Regina", "America/Vancouver", "Asia/Ho_Chi_Minh", "UTC"]) {
    assert.equal(validatePhoneSetup({ forwarding: { ...fwd, timezone: zone } }).ok, true, zone);
  }
  assert.equal(validatePhoneSetup({ forwarding: { ...fwd, timezone: "America/Nowhere" } }).ok, false);
  // Picker UI: grouped select + search + current time, contrast CSS kept.
  const html = await readFile("public/dashboard.html", "utf8");
  for (const id of ["biz-tz", "biz-tz-search", "biz-tz-now"]) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /<select id="biz-tz">/);
  const js = await readFile("public/app.js", "utf8");
  for (const zone of ["America/New_York", "America/Chicago", "America/Denver",
    "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu",
    "America/Toronto", "America/Halifax", "America/Winnipeg", "America/Edmonton",
    "America/Vancouver", "Asia/Ho_Chi_Minh"]) assert.ok(js.includes(zone), zone);
  assert.match(js, /optgroup/);
  const css = await readFile("public/styles.css", "utf8");
  assert.match(css, /select option,select optgroup\{background-color:#0d1930;color:#f2f6fd\}/);
});
