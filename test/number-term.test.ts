import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  addMonthsUtc, monthsRemaining, paidThroughFor, paidThroughRemaining, renewalState,
  sanitizeTermMonths, termChargedMonths, termPricing, termTotalCredits,
} from "../src/number-renewal";
import {
  chargeNumberPurchase, chargeNumberTerm, refundNumberPurchase,
} from "../src/billing";

const DAY = 86_400_000;

test("term: only 1/3/6/12 months, yearly pays 10 of 12 (2 months free)", () => {
  assert.equal(sanitizeTermMonths(1), 1);
  assert.equal(sanitizeTermMonths(3), 3);
  assert.equal(sanitizeTermMonths(6), 6);
  assert.equal(sanitizeTermMonths(12), 12);
  assert.equal(sanitizeTermMonths(2), 1);
  assert.equal(sanitizeTermMonths("12"), 12);
  assert.equal(sanitizeTermMonths(undefined), 1);
  assert.equal(termTotalCredits(150, 1), 150);
  assert.equal(termTotalCredits(150, 3), 450);
  assert.equal(termTotalCredits(150, 6), 900);
  assert.equal(termTotalCredits(150, 12), 1500);
  assert.equal(termChargedMonths(12), 10);
  assert.equal(termChargedMonths(6), 6);
  assert.deepEqual(termPricing(150, 12), {
    months: 12, chargedMonths: 10, monthlyCredits: 150,
    listCredits: 1800, totalCredits: 1500, savedCredits: 300,
    yearlyDiscount: true,
  });
  assert.deepEqual(termPricing(150, 3), {
    months: 3, chargedMonths: 3, monthlyCredits: 150,
    listCredits: 450, totalCredits: 450, savedCredits: 0,
    yearlyDiscount: false,
  });
});

test("term: paidThrough month-end and leap year", () => {
  const jan31 = Date.UTC(2028, 0, 31, 10, 0, 0); // 2028 leap
  assert.equal(new Date(addMonthsUtc(jan31, 1)).toISOString(), "2028-02-29T10:00:00.000Z");
  assert.equal(new Date(addMonthsUtc(jan31, 12)).toISOString(), "2029-01-31T10:00:00.000Z");
  const dec15 = Date.UTC(2026, 11, 15);
  assert.equal(new Date(addMonthsUtc(dec15, 3)).toISOString(), "2027-03-15T00:00:00.000Z");
  assert.equal(new Date(addMonthsUtc(dec15, 6)).toISOString(), "2027-06-15T00:00:00.000Z");
});

test("term: no renewal charge before paidThrough, charge at term end", () => {
  const bought = Date.UTC(2026, 0, 15, 10);
  const rec = {
    phoneNumber: "+14155550123", sid: "PN" + "0".repeat(32), credits: 150,
    at: bought, termMonths: 12, renewalTermMonths: 12,
    paidThrough: addMonthsUtc(bought, 12), renewalCyclesCharged: 11,
  };
  // 11 months in: still active, no warn/charge
  assert.equal(renewalState(rec, addMonthsUtc(bought, 11)).state, "active");
  assert.equal(renewalState(rec, rec.paidThrough - 5 * DAY).state, "active");
  assert.equal(renewalState(rec, rec.paidThrough - DAY).state, "charge");
  assert.equal(renewalState(rec, rec.paidThrough + DAY).state, "grace");
  assert.equal(monthsRemaining(rec, bought), 12);
  assert.equal(monthsRemaining(rec, addMonthsUtc(bought, 6)), 6);
  assert.equal(paidThroughFor(rec), rec.paidThrough);
  // legacy record derives paidThrough from cycles
  const legacy = { ...rec, paidThrough: undefined, renewalCyclesCharged: 2 };
  assert.equal(paidThroughFor(legacy), addMonthsUtc(bought, 3));
});

test("term: buy charges total once, failed buy refunds fully, admin path charges 0", () => {
  const account = { balance: 2000, entries: [] as never[] };
  assert.equal(chargeNumberPurchase(account as never, termTotalCredits(150, 12), "+14155550123", Date.now(), 12), true);
  assert.equal(account.balance, 500);
  refundNumberPurchase(account as never, termTotalCredits(150, 12), "+14155550123");
  assert.equal(account.balance, 2000);
  const poor = { balance: 100, entries: [] as never[] };
  assert.equal(chargeNumberPurchase(poor as never, 450, "+14155550123", Date.now(), 3), false);
  assert.equal(poor.balance, 100);
});

test("term: extension/renewal charge idempotent per key, insufficient safe", () => {
  const account = { balance: 1000, entries: [] as never[] };
  assert.equal(chargeNumberTerm(account as never, 450, "+14155550123", "extend:u1:k1", "3 month extension"), "charged");
  assert.equal(account.balance, 550);
  assert.equal(chargeNumberTerm(account as never, 450, "+14155550123", "extend:u1:k1", "3 month extension"), "already");
  assert.equal(account.balance, 550);
  assert.equal(chargeNumberTerm(account as never, 900, "+14155550123", "extend:u1:k2", "6 month extension"), "insufficient");
  assert.equal(account.balance, 550);
  // extend 12 months and auto-renew 12 months both charge 10x
  const yearly = { balance: 2000, entries: [] as never[] };
  assert.equal(chargeNumberTerm(yearly as never, termTotalCredits(150, 12),
    "+14155550123", "extend:u1:year", "12 month extension · yearly discount: pay 10 months, 2 months free"), "charged");
  assert.equal(yearly.balance, 500);
  assert.equal(chargeNumberTerm(yearly as never, termTotalCredits(150, 12),
    "+14155550123", "renewal:+14155550123:123", "12 month renewal · yearly discount: pay 10 months, 2 months free"), "insufficient");
  assert.equal(yearly.balance, 500);
});

test("term: worker buy/extend/renewal wiring + UI strings, homepage untouched markers", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  assert.match(worker, /numbers\/extend/);
  assert.match(worker, /termTotalCredits\(credits, termMonths\)/);
  assert.match(worker, /buyIsAdmin \? 0 : totalCredits/);
  assert.match(worker, /paidThrough: addMonthsUtc\(Date\.now\(\), termMonths\)/);
  assert.match(worker, /renewal:\$\{rec\.phoneNumber\}:\$\{anniversary\}/);
  const app = readFileSync("public/app.js", "utf8");
  assert.match(app, /termSelectEl/);
  assert.match(app, /termTotalText/);
  assert.match(app, /2 months free/);
  assert.match(app, /tặng 2 tháng/);
  assert.ok((app.match(/"termTotalYear"/g) ?? []).length >= 10);
  assert.ok((app.match(/"termTotalAdminYear"/g) ?? []).length >= 10);
  assert.match(worker, /yearly discount: pay 10 months, 2 months free/);
  assert.match(app, /numbers\/extend/);
  assert.ok((app.match(/"termLabel"/g) ?? []).length >= 10);
  assert.match(app, /Thời hạn thuê/);
});

test("term: paid-through remaining display 28d / 1mo / 12mo / expired", () => {
  const now = Date.UTC(2026, 11, 20, 12, 47);
  const rec = (paidThrough: number) => ({
    phoneNumber: "+17473468686", sid: "PN" + "0".repeat(32),
    at: now - 3 * DAY, paidThrough,
  });
  assert.deepEqual(paidThroughRemaining(rec(now + 28 * DAY), now),
    { expired: false, months: 0, days: 28 });
  assert.deepEqual(paidThroughRemaining(rec(addMonthsUtc(now, 1)), now),
    { expired: false, months: 1, days: 0 });
  assert.deepEqual(paidThroughRemaining(rec(addMonthsUtc(now, 12)), now),
    { expired: false, months: 12, days: 0 });
  assert.deepEqual(paidThroughRemaining(rec(now - DAY), now),
    { expired: true, months: 0, days: 0 });
  assert.deepEqual(paidThroughRemaining(rec(addMonthsUtc(now, 2) + 5 * DAY), now),
    { expired: false, months: 2, days: 5 });
  const app = readFileSync("public/app.js", "utf8");
  assert.match(app, /paidThroughRemainingText/);
  assert.ok((app.match(/"daysRemaining"/g) ?? []).length >= 10);
  assert.match(app, /Còn \{n\} ngày/);
  assert.match(app, /đã hết hạn/);
});
