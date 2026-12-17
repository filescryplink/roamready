import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseNumberPrefix } from "../src/number-prefix";
import { searchAvailableNumbers } from "../src/twilio-numbers";

test("prefix parse: calling codes with/without plus and area digits", () => {
  const cases: [string, string, string, string][] = [
    // input, country, callingCode, prefix
    ["1", "US", "1", ""],
    ["+1", "US", "1", ""],
    ["84", "VN", "84", ""],
    ["+84", "VN", "84", ""],
    ["+1 415", "US", "1", "415"],
    ["1415", "US", "1", "415"],
    ["+84 24", "VN", "84", "24"],
    ["8424", "VN", "84", "24"],
    ["+44 20", "GB", "44", "20"],
    ["+852", "HK", "852", ""],
    ["415", "US", "1", "415"], // bare area code, US selected
  ];
  for (const [input, country, callingCode, prefix] of cases) {
    const parsed = parseNumberPrefix(input, "US");
    assert.equal(parsed.ok, true, input);
    if (parsed.ok) assert.deepEqual(parsed.value, { country, callingCode, prefix }, input);
  }
  const ca = parseNumberPrefix("+1 416", "CA");
  assert.equal(ca.ok && ca.value.country, "CA");
  const empty = parseNumberPrefix("", "VN");
  assert.equal(empty.ok && empty.value.country, "VN");
});

test("prefix parse: unsupported calling code errors clearly", () => {
  for (const input of ["+999", "+0", "abc", "+"]) {
    const parsed = parseNumberPrefix(input, "US");
    assert.equal(parsed.ok, false, input);
    if (!parsed.ok) assert.match(parsed.error, /calling code|Invalid/i);
  }
});

test("search: typed prefix is a hard filter, 200-row batch for pagination", async () => {
  const calls: string[] = [];
  const fetchFn = (async (url: string) => {
    calls.push(String(url));
    return {
      status: 200,
      json: async () => ({
        available_phone_numbers: [
          { phone_number: "+84245550100", capabilities: { voice: true, sms: false }, price: "2.00" },
          { phone_number: "+84285550100", capabilities: { voice: true, sms: true }, price: "2.00" },
        ],
      }),
    };
  }) as typeof fetch;
  const res = await searchAvailableNumbers(
    { accountSid: "ACtest", authToken: "secret-token-value" },
    { country: "VN", callingCode: "84", prefix: "24" },
    fetchFn,
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.numbers.map((n) => n.phoneNumber), ["+84245550100"]);
    assert.equal(res.numbers[0].monthlyPrice, 2);
  }
  assert.match(calls[0], /AvailablePhoneNumbers\/VN\/Local\.json/);
  assert.match(calls[0], /PageSize=200/);
  assert.match(calls[0], /Contains=24/);
});

test("dashboard: prefix input syncs country, results paginate 10/page", () => {
  const app = readFileSync("public/app.js", "utf8");
  const html = readFileSync("public/dashboard.html", "utf8");
  assert.match(app, /NUMBER_PAGE_SIZE = 10/);
  assert.match(app, /numberPage = 1;\n  renderNumberPage\(\);/);
  assert.match(app, /prevPage/);
  assert.match(app, /nextPage/);
  assert.match(app, /parseNumberPrefix\(\$\("number-area"\)\.value/);
  assert.match(html, /id="number-pagination"/);
  assert.match(html, /value="VN"/);
  assert.match(html, /placeholder="\+1 415/);
});

test("search capability=both: uppercase SMS/MMS parsed, voice-only filtered out", async () => {
  const calls: string[] = [];
  const fetchFn = (async (url: string) => {
    calls.push(String(url));
    return {
      status: 200,
      json: async () => ({
        available_phone_numbers: [
          // Twilio AvailablePhoneNumbers casing: voice/fax lowercase,
          // SMS/MMS uppercase.
          { phone_number: "+14155550100", capabilities: { voice: true, SMS: true, MMS: true, fax: false }, price: "1.15" },
          { phone_number: "+14155550101", capabilities: { voice: true, SMS: false, MMS: false, fax: false }, price: "1.15" },
          { phone_number: "+14155550102", capabilities: { voice: false, SMS: true, MMS: false, fax: false }, price: "1.15" },
        ],
      }),
    };
  }) as typeof fetch;
  const res = await searchAvailableNumbers(
    { accountSid: "ACtest", authToken: "secret-token-value" },
    { country: "US", areaCode: "415", capability: "both" },
    fetchFn,
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.numbers.map((n) => n.phoneNumber), ["+14155550100"]);
    assert.equal(res.numbers[0].voice, true);
    assert.equal(res.numbers[0].sms, true);
    assert.equal(res.numbers[0].mms, true);
  }
  assert.match(calls[0], /VoiceEnabled=true/);
  assert.match(calls[0], /SmsEnabled=true/);
});

test("search capability=sms: SmsEnabled only, no VoiceEnabled", async () => {
  const calls: string[] = [];
  const fetchFn = (async (url: string) => {
    calls.push(String(url));
    return {
      status: 200,
      json: async () => ({
        available_phone_numbers: [
          { phone_number: "+14155550102", capabilities: { voice: false, SMS: true, MMS: false }, price: "1.15" },
          { phone_number: "+14155550103", capabilities: { voice: true, SMS: false, MMS: false }, price: "1.15" },
        ],
      }),
    };
  }) as typeof fetch;
  const res = await searchAvailableNumbers(
    { accountSid: "ACtest", authToken: "secret-token-value" },
    { country: "US", areaCode: "415", capability: "sms" },
    fetchFn,
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.numbers.map((n) => n.phoneNumber), ["+14155550102"]);
    assert.equal(res.numbers[0].voice, false);
    assert.equal(res.numbers[0].sms, true);
  }
  assert.match(calls[0], /SmsEnabled=true/);
  assert.doesNotMatch(calls[0], /VoiceEnabled/);
});

test("dashboard: capability filter select, explicit Voice/SMS status, sends capability", () => {
  const app = readFileSync("public/app.js", "utf8");
  const html = readFileSync("public/dashboard.html", "utf8");
  assert.match(html, /id="number-capability"/);
  assert.match(html, /<option value="both" selected data-i18n="capabilityBoth">Voice \+ SMS<\/option>/);
  assert.match(html, /<option value="voice" data-i18n="capabilityVoice">Voice<\/option>/);
  assert.match(html, /<option value="sms" data-i18n="capabilitySms">SMS<\/option>/);
  assert.match(app, /"numberCapability": "Capability"/);
  assert.match(app, /"numberCapability": "Tính năng số"/);
  assert.match(app, /const capability = \$\("number-capability"\)\.value;/);
  assert.match(app, /body: \{ country: parsed\.country, query, capability \}/);
  // Every result shows Voice and SMS status explicitly, incl. absent.
  assert.match(app, /"Voice " \+ mark\(n\.voice\) \+ " · SMS " \+ mark\(n\.sms\)/);
  assert.match(app, /capabilityText\(n\)/);
});
