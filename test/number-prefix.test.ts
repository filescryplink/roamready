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

test("search: typed prefix is a hard filter, 50-row batch for pagination", async () => {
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
  assert.match(calls[0], /PageSize=50/);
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
