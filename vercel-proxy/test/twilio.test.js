"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  twilioConfigured,
  sanitizeTwilioAction,
  runTwilioAction,
} = require("../lib/twilio");

const ENV = {
  TWILIO_ACCOUNT_SID: "ACtest",
  TWILIO_API_KEY_SID: "SKtest",
  TWILIO_API_KEY_SECRET: "keysecret",
  TWILIO_AUTH_TOKEN: "authtoken",
};
const WEBHOOK = "https://roamready.balvhx.workers.dev/twiml";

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

test("twilioConfigured: API key pair or auth token, account SID required", () => {
  assert.equal(twilioConfigured(ENV), true);
  assert.equal(twilioConfigured({ TWILIO_ACCOUNT_SID: "AC", TWILIO_AUTH_TOKEN: "t" }), true);
  assert.equal(twilioConfigured({ TWILIO_API_KEY_SID: "SK", TWILIO_API_KEY_SECRET: "s" }), false);
  assert.equal(twilioConfigured({ TWILIO_ACCOUNT_SID: "AC" }), false);
  assert.equal(twilioConfigured({}), false);
});

test("sanitize: only fixed actions, strict params, webhook allowlist", () => {
  assert.equal(sanitizeTwilioAction({ action: "balance" }).ok, true);
  assert.equal(sanitizeTwilioAction({ action: "search", country: "us", areaCode: "415" }).ok, true);
  assert.equal(sanitizeTwilioAction({ action: "search", country: "USA" }).ok, false);
  assert.equal(sanitizeTwilioAction({ action: "search", areaCode: "41" }).ok, false);
  assert.equal(sanitizeTwilioAction({ action: "delete-number" }).ok, false);
  assert.equal(sanitizeTwilioAction({ action: "proxy", url: "https://api.twilio.com/x" }).ok, false);
  // Buy needs explicit confirm, E.164, allowlisted webhook, sane price.
  assert.equal(sanitizeTwilioAction({ action: "buy", phoneNumber: "+14155550100", webhookUrl: WEBHOOK }).ok, false);
  assert.equal(sanitizeTwilioAction({ action: "buy", confirm: true, phoneNumber: "4155550100", webhookUrl: WEBHOOK }).ok, false);
  assert.equal(sanitizeTwilioAction({ action: "buy", confirm: true, phoneNumber: "+14155550100", webhookUrl: "https://evil.example/twiml" }).ok, false);
  assert.equal(sanitizeTwilioAction({ action: "buy", confirm: true, phoneNumber: "+14155550100", webhookUrl: WEBHOOK, expectedMonthlyPrice: 999 }).ok, false);
  assert.equal(sanitizeTwilioAction({ action: "buy", confirm: true, phoneNumber: "+14155550100", webhookUrl: WEBHOOK, expectedMonthlyPrice: 1.15 }).ok, true);
  assert.equal(sanitizeTwilioAction({ action: "set-webhook", numberSid: "PN" + "a".repeat(32), webhookUrl: WEBHOOK }).ok, true);
  assert.equal(sanitizeTwilioAction({ action: "set-webhook", numberSid: "AC123", webhookUrl: WEBHOOK }).ok, false);
});

test("search: API key basic auth, parsed numbers, no secret in body", async () => {
  const fetchFn = mockFetch([
    ["/AvailablePhoneNumbers/US/Local.json", 200, {
      available_phone_numbers: [{
        phone_number: "+14155550100", friendly_name: "(415) 555-0100",
        locality: "San Francisco", region: "CA",
        capabilities: { voice: true, sms: true }, price: "1.15",
      }],
    }],
  ]);
  const { status, body } = await runTwilioAction(
    ENV, { kind: "search", country: "US", areaCode: "415" }, fetchFn,
  );
  assert.equal(status, 200);
  assert.equal(body.numbers[0].phoneNumber, "+14155550100");
  assert.equal(body.numbers[0].monthlyPrice, 1.15);
  const auth = fetchFn.calls[0].init.headers.Authorization;
  assert.equal(auth, "Basic " + Buffer.from("SKtest:keysecret").toString("base64"));
  assert.ok(fetchFn.calls[0].url.includes("/Accounts/ACtest/"));
  assert.ok(!JSON.stringify(body).includes("keysecret"));
});

test("buy: trial account refused before purchase call", async () => {
  const fetchFn = mockFetch([
    ["/Balance.json", 200, { balance: "25.00", currency: "USD" }],
    ["/Accounts/ACtest.json", 200, { type: "Trial" }],
  ]);
  const { body } = await runTwilioAction(ENV, {
    kind: "buy", phoneNumber: "+14155550100", webhookUrl: WEBHOOK, expectedMonthlyPrice: 1.15,
  }, fetchFn);
  assert.equal(body.ok, false);
  assert.equal(body.code, "trial");
  assert.ok(!fetchFn.calls.some((c) => c.url.includes("IncomingPhoneNumbers")));
});

test("buy: insufficient balance refused before purchase call", async () => {
  const fetchFn = mockFetch([
    ["/Balance.json", 200, { balance: "0.00", currency: "USD" }],
    ["/Accounts/ACtest.json", 200, { type: "Full" }],
  ]);
  const { body } = await runTwilioAction(ENV, {
    kind: "buy", phoneNumber: "+14155550100", webhookUrl: WEBHOOK, expectedMonthlyPrice: 1.15,
  }, fetchFn);
  assert.equal(body.code, "insufficient");
  assert.ok(!fetchFn.calls.some((c) => c.url.includes("IncomingPhoneNumbers")));
});

test("buy: funded full account purchases with webhook attached", async () => {
  const fetchFn = mockFetch([
    ["/Balance.json", 200, { balance: "25.00", currency: "USD" }],
    ["/Accounts/ACtest.json", 200, { type: "Full" }],
    ["/IncomingPhoneNumbers.json", 201, {
      phone_number: "+14155550100", sid: "PN" + "b".repeat(32), voice_url: WEBHOOK,
    }],
  ]);
  const { body } = await runTwilioAction(ENV, {
    kind: "buy", phoneNumber: "+14155550100", webhookUrl: WEBHOOK, expectedMonthlyPrice: 1.15,
  }, fetchFn);
  assert.equal(body.ok, true);
  assert.equal(body.webhookSet, true);
  const purchase = fetchFn.calls.find((c) => c.url.includes("IncomingPhoneNumbers"));
  assert.ok(purchase.init.body.includes("VoiceUrl=" + encodeURIComponent(WEBHOOK)));
});

test("not configured: 503 with Vercel env guidance, no Twilio call", async () => {
  const fetchFn = mockFetch([]);
  const { status, body } = await runTwilioAction({}, { kind: "balance" }, fetchFn);
  assert.equal(status, 503);
  assert.equal(body.code, "not_configured");
  assert.ok(body.error.includes("roamready-llm-proxy"));
  assert.equal(fetchFn.calls.length, 0);
});

test("list-owned: parses owned numbers with webhook and capabilities", async () => {
  assert.equal(sanitizeTwilioAction({ action: "list-owned" }).ok, true);
  const fetchFn = mockFetch([
    ["/IncomingPhoneNumbers.json", 200, {
      incoming_phone_numbers: [{
        sid: "PN" + "c".repeat(32), phone_number: "+14155550100",
        friendly_name: "(415) 555-0100", voice_url: WEBHOOK, sms_url: "",
        capabilities: { voice: true, sms: "true", mms: false },
        date_created: "Mon, 14 Dec 2026 08:00:00 +0000",
        date_updated: "Tue, 15 Dec 2026 09:30:00 +0000",
      }],
    }],
    ["pricing.twilio.com", 200, {
      phone_number_prices: [{ number_type: "local", current_price: "1.15" }],
    }],
  ]);
  const { body } = await runTwilioAction(ENV, { kind: "list-owned" }, fetchFn);
  assert.equal(body.ok, true);
  assert.equal(body.numbers[0].phoneNumber, "+14155550100");
  assert.equal(body.numbers[0].voiceUrl, WEBHOOK);
  assert.equal(body.numbers[0].sms, true);
  // Purchase/update times normalized to ISO, country + rent enriched.
  assert.equal(body.numbers[0].dateCreated, "2026-12-14T08:00:00.000Z");
  assert.equal(body.numbers[0].dateUpdated, "2026-12-15T09:30:00.000Z");
  assert.equal(body.numbers[0].country, "US");
  assert.equal(body.numbers[0].monthlyPrice, 1.15);
  assert.ok(!JSON.stringify(body).includes("keysecret"));
});

test("search regression: empty area-code result widens instead of silent empty", async () => {
  let call = 0;
  const fetchFn = async (url, init) => {
    call += 1;
    if (url.includes("AreaCode=999")) {
      return { status: 200, json: async () => ({ available_phone_numbers: [] }) };
    }
    return { status: 200, json: async () => ({ available_phone_numbers: [{
      phone_number: "+12125550100", locality: "New York", region: "NY",
      capabilities: { voice: "true", sms: true }, price: "1.15",
    }] }) };
  };
  const { body } = await runTwilioAction(
    ENV, { kind: "search", country: "US", areaCode: "999" }, fetchFn,
  );
  assert.equal(body.ok, true);
  assert.equal(body.numbers[0].phoneNumber, "+12125550100");
  assert.equal(body.numbers[0].voice, true);
  assert.ok(call >= 2);
});

test("search regression: area code ignored outside US/CA, empty surfaces error", async () => {
  const urls = [];
  const fetchFn = async (url) => {
    urls.push(url);
    return { status: 200, json: async () => ({ available_phone_numbers: [] }) };
  };
  const { body } = await runTwilioAction(
    ENV, { kind: "search", country: "SG", areaCode: "415" }, fetchFn,
  );
  assert.equal(body.ok, false);
  assert.equal(body.code, "empty");
  assert.ok(body.error.includes("SG"));
  assert.ok(!urls.some((u) => u.includes("AreaCode")));
});

test("search: auth error surfaces immediately with Twilio code", async () => {
  const fetchFn = mockFetch([
    ["/AvailablePhoneNumbers/", 401, { code: 20003, message: "Authenticate" }],
  ]);
  const { body } = await runTwilioAction(ENV, { kind: "search", country: "US" }, fetchFn);
  assert.equal(body.ok, false);
  assert.equal(body.twilioCode, 20003);
  assert.equal(body.error, "Authenticate");
  assert.equal(fetchFn.calls.length, 1);
});

test("search: monthly price filled from Pricing API when rows carry none", async () => {
  const fetchFn = mockFetch([
    ["/AvailablePhoneNumbers/US/Local.json", 200, {
      available_phone_numbers: [{
        phone_number: "+12125550100", locality: "New York", region: "NY",
        capabilities: { voice: true, sms: true },
      }],
    }],
    ["pricing.twilio.com/v1/PhoneNumbers/Countries/US", 200, {
      price_unit: "usd",
      phone_number_prices: [
        { number_type: "local", base_price: "1.15", current_price: "1.15" },
        { number_type: "toll free", base_price: "2.15", current_price: "2.15" },
      ],
    }],
  ]);
  const { body } = await runTwilioAction(ENV, { kind: "search", country: "US" }, fetchFn);
  assert.equal(body.ok, true);
  assert.equal(body.numbers[0].monthlyPrice, 1.15);
  assert.equal(body.numbers[0].sms, true);
});

test("search: pricing failure falls back to estimated US/CA local price", async () => {
  const fetchFn = mockFetch([
    ["/AvailablePhoneNumbers/CA/Local.json", 200, {
      available_phone_numbers: [{
        phone_number: "+14165550100", locality: "Toronto", region: "ON",
        capabilities: { voice: true, sms: false },
      }],
    }],
    ["pricing.twilio.com", 500, { message: "pricing down" }],
  ]);
  const { body } = await runTwilioAction(ENV, { kind: "search", country: "CA" }, fetchFn);
  assert.equal(body.ok, true);
  assert.equal(body.numbers.length, 1);
  assert.equal(body.numbers[0].monthlyPrice, 1.15);
  assert.equal(body.numbers[0].priceEstimated, true);
});

test("search prefix query: +1/+84 parsed server-side, unsupported rejected", async () => {
  const { parseNumberPrefix } = require("../lib/twilio");
  assert.deepEqual(parseNumberPrefix("+1 415", "US"), { country: "US", callingCode: "1", prefix: "415" });
  assert.deepEqual(parseNumberPrefix("84", "US"), { country: "VN", callingCode: "84", prefix: "" });
  assert.deepEqual(parseNumberPrefix("+84 24", "US"), { country: "VN", callingCode: "84", prefix: "24" });
  assert.equal(parseNumberPrefix("+999", "US"), null);
  const ok = sanitizeTwilioAction({ action: "search", country: "US", query: "+84 24" });
  assert.equal(ok.ok, true);
  assert.equal(ok.action.country, "VN");
  assert.equal(ok.action.prefix, "24");
  assert.equal(sanitizeTwilioAction({ action: "search", query: "+999" }).ok, false);
  // Prefix filter: only +8424 numbers survive, batch is 200 for paging.
  const fetchFn = mockFetch([
    ["/AvailablePhoneNumbers/VN/Local.json", 200, {
      available_phone_numbers: [
        { phone_number: "+84245550100", capabilities: { voice: true, sms: false }, price: "2.00" },
        { phone_number: "+84285550100", capabilities: { voice: true, sms: true }, price: "2.00" },
      ],
    }],
  ]);
  const { body } = await runTwilioAction(ENV, ok.action, fetchFn);
  assert.deepEqual(body.numbers.map((n) => n.phoneNumber), ["+84245550100"]);
  assert.ok(fetchFn.calls[0].url.includes("PageSize=200"));
});

test("e2e mock: search -> buy -> owned -> select webhook", async () => {
  const sid = "PN" + "c".repeat(32);
  let owned = [];
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    calls.push({ url, init });
    const reply = (status, data) => ({ status, json: async () => data });
    if (url.includes("/AvailablePhoneNumbers/US/Local.json")) {
      return reply(200, { available_phone_numbers: [{
        phone_number: "+14155550100", locality: "San Francisco", region: "CA",
        capabilities: { voice: true, sms: true }, price: "1.15",
      }] });
    }
    if (url.includes("/Balance.json")) return reply(200, { balance: "25.00", currency: "USD" });
    if (url.endsWith("/Accounts/ACtest.json")) return reply(200, { type: "Full" });
    if (url.endsWith("/IncomingPhoneNumbers.json") && init.method === "POST") {
      const form = new URLSearchParams(init.body);
      assert.equal(form.get("PhoneNumber"), "+14155550100");
      assert.equal(form.get("VoiceUrl"), WEBHOOK);
      owned = [{
        sid, phone_number: "+14155550100", voice_url: WEBHOOK,
        capabilities: { voice: true, sms: true },
        date_created: "2026-12-14T09:00:00Z", date_updated: "2026-12-14T09:00:00Z",
      }];
      return reply(201, owned[0]);
    }
    if (url.includes("/IncomingPhoneNumbers.json?")) {
      return reply(200, { incoming_phone_numbers: owned });
    }
    if (url.endsWith(`/IncomingPhoneNumbers/${sid}.json`) && init.method === "POST") {
      const form = new URLSearchParams(init.body);
      assert.equal(form.get("VoiceUrl"), WEBHOOK);
      return reply(200, owned[0]);
    }
    if (url.includes("pricing.twilio.com")) {
      return reply(200, { phone_number_prices: [{ number_type: "local", current_price: "1.15" }] });
    }
    return reply(404, { message: "not found: " + url });
  };

  const search = await runTwilioAction(ENV, { kind: "search", country: "US", areaCode: "415" }, fetchFn);
  assert.equal(search.body.ok, true);
  assert.equal(search.body.numbers[0].monthlyPrice, 1.15);

  const buyAction = sanitizeTwilioAction({
    action: "buy", confirm: true, phoneNumber: search.body.numbers[0].phoneNumber,
    webhookUrl: WEBHOOK, expectedMonthlyPrice: search.body.numbers[0].monthlyPrice,
  });
  assert.equal(buyAction.ok, true);
  const bought = await runTwilioAction(ENV, buyAction.action, fetchFn);
  assert.equal(bought.body.ok, true);
  assert.equal(bought.body.webhookSet, true);

  const listed = await runTwilioAction(ENV, { kind: "list-owned" }, fetchFn);
  assert.equal(listed.body.ok, true);
  assert.equal(listed.body.numbers[0].phoneNumber, "+14155550100");
  assert.equal(listed.body.numbers[0].voiceUrl, WEBHOOK);

  const selected = await runTwilioAction(ENV, {
    kind: "set-webhook", numberSid: sid, webhookUrl: WEBHOOK,
  }, fetchFn);
  assert.equal(selected.body.ok, true);
  assert.equal(selected.body.webhookSet, true);
  assert.ok(calls.some((c) => c.url.includes("/Balance.json")), "balance checked before buy");
});

test("pricing: alternate auth pair + alternate payload shape fill US price", async () => {
  let pricingCalls = 0;
  const fetchFn = async (url, init) => {
    if (url.includes("/AvailablePhoneNumbers/GB/Local.json")) {
      return { status: 200, json: async () => ({ available_phone_numbers: [{
        phone_number: "+442071234567", locality: "London", region: "",
        capabilities: { voice: true, sms: true },
      }] }) };
    }
    if (url.includes("pricing.twilio.com")) {
      pricingCalls += 1;
      const auth = init.headers.Authorization;
      const apiKeyAuth = "Basic " + Buffer.from("SKtest:keysecret").toString("base64");
      if (auth === apiKeyAuth) {
        return { status: 401, json: async () => ({ message: "Authenticate" }) };
      }
      return { status: 200, json: async () => ({
        prices: [{ numberType: "local", basePrice: "1.15" }],
      }) };
    }
    return { status: 404, json: async () => ({}) };
  };
  const { body } = await runTwilioAction(
    ENV, { kind: "search", country: "GB", query: "+44" }, fetchFn,
  );
  assert.equal(body.ok, true);
  assert.equal(body.numbers[0].monthlyPrice, 1.15);
  assert.equal(pricingCalls, 2, "API key rejected, auth token retried");
});

test("pricing: empty pricing payload is not cached for 6h", async () => {
  let pricingCalls = 0;
  const fetchFn = async (url) => {
    if (url.includes("/AvailablePhoneNumbers/CA/Local.json")) {
      return { status: 200, json: async () => ({ available_phone_numbers: [{
        phone_number: "+14165550100", locality: "Toronto", region: "ON",
        capabilities: { voice: true, sms: true },
      }] }) };
    }
    if (url.includes("pricing.twilio.com")) {
      pricingCalls += 1;
      if (pricingCalls <= 2) {
        return { status: 200, json: async () => ({ phone_number_prices: [] }) };
      }
      return { status: 200, json: async () => ({
        phone_number_prices: [{ number_type: "local", current_price: "1.15" }],
      }) };
    }
    return { status: 404, json: async () => ({}) };
  };
  const first = await runTwilioAction(ENV, { kind: "search", country: "CA" }, fetchFn);
  assert.equal(first.body.numbers[0].monthlyPrice, 1.15);
  assert.equal(first.body.numbers[0].priceEstimated, true);
  const second = await runTwilioAction(ENV, { kind: "search", country: "CA" }, fetchFn);
  assert.equal(second.body.numbers[0].monthlyPrice, 1.15);
  assert.equal(second.body.numbers[0].priceEstimated, false);
});

test("search capability=both: uppercase SMS/MMS parsed, voice-only filtered out", async () => {
  const fetchFn = mockFetch([
    ["/AvailablePhoneNumbers/US/Local.json", 200, {
      available_phone_numbers: [
        // Twilio AvailablePhoneNumbers casing: voice/fax lowercase,
        // SMS/MMS uppercase.
        { phone_number: "+14155550100", locality: "San Francisco", region: "CA",
          capabilities: { voice: true, SMS: true, MMS: true, fax: false }, price: "1.15" },
        { phone_number: "+14155550101", locality: "San Francisco", region: "CA",
          capabilities: { voice: true, SMS: false, MMS: false, fax: false }, price: "1.15" },
        { phone_number: "+14155550102", locality: "San Francisco", region: "CA",
          capabilities: { voice: false, SMS: true, MMS: false, fax: false }, price: "1.15" },
      ],
    }],
  ]);
  const { body } = await runTwilioAction(
    ENV, { kind: "search", country: "US", areaCode: "415", capability: "both" }, fetchFn,
  );
  assert.equal(body.ok, true);
  assert.deepEqual(body.numbers.map((n) => n.phoneNumber), ["+14155550100"]);
  assert.equal(body.numbers[0].voice, true);
  assert.equal(body.numbers[0].sms, true);
  assert.equal(body.numbers[0].mms, true);
  assert.ok(fetchFn.calls[0].url.includes("VoiceEnabled=true"));
  assert.ok(fetchFn.calls[0].url.includes("SmsEnabled=true"));
});

test("search capability=sms: SmsEnabled only, no VoiceEnabled", async () => {
  const fetchFn = mockFetch([
    ["/AvailablePhoneNumbers/US/Local.json", 200, {
      available_phone_numbers: [
        { phone_number: "+14155550102", capabilities: { voice: false, SMS: true, MMS: false }, price: "1.15" },
        { phone_number: "+14155550103", capabilities: { voice: true, SMS: false, MMS: false }, price: "1.15" },
      ],
    }],
  ]);
  const { body } = await runTwilioAction(
    ENV, { kind: "search", country: "US", areaCode: "415", capability: "sms" }, fetchFn,
  );
  assert.equal(body.ok, true);
  assert.deepEqual(body.numbers.map((n) => n.phoneNumber), ["+14155550102"]);
  assert.equal(body.numbers[0].voice, false);
  assert.equal(body.numbers[0].sms, true);
  assert.ok(fetchFn.calls[0].url.includes("SmsEnabled=true"));
  assert.ok(!fetchFn.calls[0].url.includes("VoiceEnabled"));
});

test("sanitize search: capability threaded, invalid defaults to voice", () => {
  const withQuery = sanitizeTwilioAction(
    { action: "search", country: "US", query: "+1 415", capability: "both" });
  assert.equal(withQuery.ok, true);
  assert.equal(withQuery.action.capability, "both");
  const noQuery = sanitizeTwilioAction(
    { action: "search", country: "US", areaCode: "415", capability: "sms" });
  assert.equal(noQuery.ok, true);
  assert.equal(noQuery.action.capability, "sms");
  const invalid = sanitizeTwilioAction(
    { action: "search", country: "US", areaCode: "415", capability: "fax" });
  assert.equal(invalid.ok, true);
  assert.equal(invalid.action.capability, "voice");
  const missing = sanitizeTwilioAction({ action: "search", country: "US", query: "+1" });
  assert.equal(missing.ok, true);
  assert.equal(missing.action.capability, "voice");
});

test("pretty numbers: scoring, overlay, merged ranked search", async () => {
  const {
    PRETTY_PATTERNS, scorePrettyNumber, overlaySuggestion,
  } = require("../lib/twilio");
  assert.ok(PRETTY_PATTERNS.includes("8888$"));
  assert.ok(PRETTY_PATTERNS.includes("ROMY"));
  assert.ok(scorePrettyNumber({ phoneNumber: "+16285557669", voice: true, sms: true, mms: true }) >
    scorePrettyNumber({ phoneNumber: "+16282659495", voice: true, sms: true, mms: true }));
  assert.deepEqual(overlaySuggestion("512").areaCodes, ["737"]);

  const row = (phone_number, price = "1.15") => ({
    phone_number, locality: "San Francisco", region: "CA",
    capabilities: { voice: true, SMS: true, MMS: true }, price,
  });
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    const body = url.includes("Contains=8888")
      ? [row("+16285558888")]
      : url.includes("/TollFree.json") && !url.includes("Contains=")
        ? [row("+18885550100", "2.15")]
        : url.includes("/Local.json") && !url.includes("Contains=")
          ? [row("+16282659495")]
          : [];
    return { status: 200, json: async () => ({ available_phone_numbers: body }) };
  };
  const { body } = await runTwilioAction(
    ENV, { kind: "search", country: "US", prefix: "", callingCode: "1", capability: "both" },
    fetchFn,
  );
  assert.equal(body.ok, true);
  assert.equal(body.numbers[0].phoneNumber, "+16285558888");
  assert.ok(body.numbers.some((n) => n.phoneNumber === "+18885550100"));
  assert.ok(calls.some((u) => u.includes("PageSize=200")));
  assert.ok(calls.some((u) => u.includes("Contains=ROMY")));

  const empty = await runTwilioAction(
    ENV, { kind: "search", country: "US", prefix: "415", callingCode: "1", capability: "both" },
    async () => ({ status: 200, json: async () => ({ available_phone_numbers: [] }) }),
  );
  assert.equal(empty.body.ok, true);
  assert.deepEqual(empty.body.numbers, []);
  assert.deepEqual(empty.body.suggestionAreaCodes, ["628"]);
});

test("outbound call: strict allowlist and mock Twilio create/update", async () => {
  const input = {
    action: "create-call",
    from: "+17473468686",
    to: "+14155550123",
    url: "https://roamready.cv/twiml/outbound?campaign=camp-1&contact=camp-1-2-555123&attempt=1",
    statusCallbackUrl: "https://roamready.cv/twilio/outbound-status?campaign=camp-1&contact=camp-1-2-555123&attempt=1",
    timeoutSeconds: 30,
  };
  const clean = sanitizeTwilioAction(input);
  assert.equal(clean.ok, true);
  assert.equal(sanitizeTwilioAction({ ...input, url: "https://evil.example/twiml/outbound?campaign=c&contact=x&attempt=1" }).ok, false);
  assert.equal(sanitizeTwilioAction({ ...input, to: "4155550123" }).ok, false);
  assert.equal(sanitizeTwilioAction({ action: "update-call", callSid: "CA" + "a".repeat(32), status: "completed" }).ok, true);
  assert.equal(sanitizeTwilioAction({ action: "update-call", callSid: "CA123", status: "completed" }).ok, false);

  const fetchFn = mockFetch([
    ["/Calls.json", 201, { sid: "CA" + "a".repeat(32), status: "queued" }],
    ["/Calls/CA" + "a".repeat(32) + ".json", 200, { sid: "CA" + "a".repeat(32), status: "completed" }],
  ]);
  const created = await runTwilioAction(ENV, clean.action, fetchFn);
  assert.equal(created.body.ok, true);
  assert.equal(created.body.callSid, "CA" + "a".repeat(32));
  const form = new URLSearchParams(fetchFn.calls[0].init.body);
  assert.equal(form.get("From"), "+17473468686");
  assert.equal(form.get("To"), "+14155550123");
  assert.equal(form.get("MachineDetection"), "Enable");
  assert.deepEqual(form.getAll("StatusCallbackEvent"),
    ["initiated", "ringing", "answered", "completed"]);
  const updated = await runTwilioAction(ENV, {
    kind: "update-call", callSid: "CA" + "a".repeat(32), status: "completed",
  }, fetchFn);
  assert.equal(updated.body.ok, true);
});

test("whatsapp template: strict ContentSid/variables, no Body, 63016 surfaced", async () => {
  const contentSid = "HX" + "a".repeat(32);
  const input = {
    action: "send-whatsapp",
    from: "+17473468686",
    to: "+84900000001",
    contentSid,
    contentVariables: { "1": "+84912345678", "2": "+17473468686" },
  };
  const clean = sanitizeTwilioAction(input);
  assert.equal(clean.ok, true);
  assert.equal(sanitizeTwilioAction({ ...input, contentSid: "HX123" }).ok, false);
  assert.equal(sanitizeTwilioAction({ ...input, body: "hello" }).ok, false);
  assert.equal(sanitizeTwilioAction({
    ...input, contentVariables: { "1": "bad\nvariable" },
  }).ok, false);
  assert.equal(sanitizeTwilioAction({
    ...input, contentVariables: { x: "bad key" },
  }).ok, false);

  const fetchFn = mockFetch([
    ["/Messages.json", 201, { sid: "SM1", status: "queued" }],
  ]);
  const sent = await runTwilioAction(ENV, clean.action, fetchFn);
  assert.equal(sent.body.ok, true);
  const form = new URLSearchParams(fetchFn.calls[0].init.body);
  assert.equal(form.get("From"), "whatsapp:+17473468686");
  assert.equal(form.get("To"), "whatsapp:+84900000001");
  assert.equal(form.get("ContentSid"), contentSid);
  assert.equal(form.get("Body"), null);
  assert.deepEqual(JSON.parse(form.get("ContentVariables")), input.contentVariables);

  const blockedFetch = mockFetch([
    ["/Messages.json", 400, { code: 63016, message: "Outside window" }],
  ]);
  const blocked = await runTwilioAction(ENV, {
    kind: "send-whatsapp", from: input.from, to: input.to, body: "hello",
  }, blockedFetch);
  assert.equal(blocked.body.ok, false);
  assert.equal(blocked.body.twilioCode, 63016);
});
