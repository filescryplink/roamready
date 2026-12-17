import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PRETTY_PATTERNS,
  dedupeNumbers,
  overlaySuggestion,
  scorePrettyNumber,
  searchAvailableNumbers,
  sortPrettyNumbers,
  type AvailableNumber,
} from "../src/twilio-numbers";

const num = (phoneNumber: string, extra: Partial<AvailableNumber> = {}): AvailableNumber => ({
  phoneNumber, friendlyName: phoneNumber, locality: "", region: "",
  voice: true, sms: true, mms: true, monthlyPrice: 1.15, ...extra,
});

test("pretty score: vanity and repeated tails outrank plain numbers", () => {
  const vanity = scorePrettyNumber(num("+16285557669")); // ROMY tail
  const repeat = scorePrettyNumber(num("+16285558888"));
  const pair = scorePrettyNumber(num("+16285556868"));
  const triple = scorePrettyNumber(num("+16285551888"));
  const plain = scorePrettyNumber(num("+16282659495"));
  assert.ok(vanity > repeat, `${vanity} > ${repeat}`);
  assert.ok(repeat > pair, `${repeat} > ${pair}`);
  assert.ok(pair > triple, `${pair} > ${triple}`);
  assert.ok(triple > plain, `${triple} > ${plain}`);
  assert.ok(repeat >= 50, "8888 tail earns the Pretty badge");
  // Toll-free 888 and full capability add bonuses.
  assert.ok(scorePrettyNumber(num("+18885550100")) >
    scorePrettyNumber(num("+16285550100")));
  assert.ok(scorePrettyNumber(num("+16285550100")) >
    scorePrettyNumber(num("+16285550100", { sms: false, mms: false })));
});

test("pretty sort + dedupe: prettiest first, duplicates merged", () => {
  const sorted = sortPrettyNumbers(dedupeNumbers([
    num("+16282659495"),
    num("+16285558888", { monthlyPrice: null }),
    num("+16285558888"),
    num("+18885557669", { monthlyPrice: 2.15 }),
  ]));
  assert.deepEqual(sorted.map((n) => n.phoneNumber), [
    "+18885557669", "+16285558888", "+16282659495",
  ]);
  assert.equal(sorted[1].monthlyPrice, 1.15, "richer duplicate kept");
  assert.ok((sorted[0].prettyScore ?? 0) > (sorted[1].prettyScore ?? 0));
});

test("overlay suggestion: known overlays and generic fallback", () => {
  assert.deepEqual(overlaySuggestion("415").areaCodes, ["628"]);
  assert.deepEqual(overlaySuggestion("212").areaCodes, ["917", "646", "332"]);
  assert.match(overlaySuggestion("415").suggestion, /628/);
  const generic = overlaySuggestion("999");
  assert.deepEqual(generic.areaCodes, []);
  assert.match(generic.suggestion, /overlay|toll-free/);
});

test("pretty patterns: anchored tails plus ROMY/ROAM vanity", () => {
  for (const p of ["8888$", "9999$", "7777$", "0000$", "1234$",
    "6868$", "8686$", "ROMY", "ROAM"]) {
    assert.ok(PRETTY_PATTERNS.includes(p), p);
  }
});

test("search US no prefix: merges Local + TollFree + pattern hits, ranked", async () => {
  const calls: string[] = [];
  const row = (phone_number: string, price = "1.15") => ({
    phone_number, locality: "San Francisco", region: "CA",
    capabilities: { voice: true, SMS: true, MMS: true }, price,
  });
  const fetchFn = (async (url: string) => {
    const u = String(url);
    calls.push(u);
    const body = u.includes("Contains=ROMY")
      ? [row("+16285557669")]
      : u.includes("Contains=8888")
        ? [row("+16285558888"), row("+16282659495")]
        : u.includes("/TollFree.json")
          ? [row("+18885550100", "2.15")]
          : u.includes("/Local.json") && !u.includes("Contains=")
            ? [row("+16282659495")]
            : [];
    return { status: 200, json: async () => ({ available_phone_numbers: body }) };
  }) as typeof fetch;
  const res = await searchAvailableNumbers(
    { accountSid: "ACtest", authToken: "secret-token-value" },
    { country: "US", callingCode: "1", prefix: "", capability: "both" },
    fetchFn,
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    // Vanity first, then 8888, toll-free merged in, duplicate deduped.
    assert.equal(res.numbers[0].phoneNumber, "+16285557669");
    assert.equal(res.numbers[1].phoneNumber, "+16285558888");
    assert.ok(res.numbers.some((n) => n.phoneNumber === "+18885550100"));
    assert.equal(
      res.numbers.filter((n) => n.phoneNumber === "+16282659495").length, 1);
    assert.ok((res.numbers[0].prettyScore ?? 0) >= 50);
  }
  assert.ok(calls.some((u) => u.includes("PageSize=200")));
  assert.ok(calls.some((u) => u.includes("Contains=8888%24")));
  assert.ok(calls.some((u) => u.includes("Contains=ROMY")));
  assert.ok(calls.every((u) => u.includes("VoiceEnabled=true") &&
    u.includes("SmsEnabled=true")));
});

test("search typed exhausted area code: overlay suggestion, not bare error", async () => {
  const fetchFn = (async () => ({
    status: 200, json: async () => ({ available_phone_numbers: [] }),
  })) as unknown as typeof fetch;
  const res = await searchAvailableNumbers(
    { accountSid: "ACtest", authToken: "secret-token-value" },
    { country: "US", callingCode: "1", prefix: "415", capability: "both" },
    fetchFn,
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.numbers, []);
    assert.deepEqual(res.suggestionAreaCodes, ["628"]);
    assert.match(res.suggestion ?? "", /628/);
  }
});

test("search toll-free prefix: TollFree endpoint with Contains", async () => {
  const calls: string[] = [];
  const fetchFn = (async (url: string) => {
    const u = String(url);
    calls.push(u);
    const body = u.includes("/TollFree.json") && u.includes("Contains=800")
      ? [{
        phone_number: "+18005558888", locality: "", region: "",
        capabilities: { voice: true, SMS: true, MMS: true }, price: "2.15",
      }]
      : [];
    return { status: 200, json: async () => ({ available_phone_numbers: body }) };
  }) as typeof fetch;
  const res = await searchAvailableNumbers(
    { accountSid: "ACtest", authToken: "secret-token-value" },
    { country: "US", callingCode: "1", prefix: "800", capability: "both" },
    fetchFn,
  );
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.numbers[0].phoneNumber, "+18005558888");
  assert.ok(calls[0].includes("/TollFree.json"));
});
