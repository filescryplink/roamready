import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AUTO_TOP_UP_COMING_SOON,
  CREDIT_PACKS,
  clearStalePolarCustomer,
  creditPack,
  isPolarSandboxBase,
  applyOrderPaid,
  applyOrderRefunded,
  callMinutesForBalance,
  chargeCallMinutes,
  OUTBOUND_CALL_CREDITS_PER_MINUTE,
  chargeOutboundCallMinutes,
  outboundCallCreditsDue,
  outboundCallMinutesForBalance,
  chargeNumberPurchase,
  deductCredits,
  numberPriceCredits,
  refundNumberPurchase,
  sanitizeMarkupPercent,
  transferCredits,
  topUpAdminCredits,
  resetUserCredits,
  type BillingAccount,
  parseBillingAccounts,
  polarCheckoutBody,
  polarOrderRef,
  verifyPolarWebhook,
} from "../src/billing";

test("billing: packs are $5/$10/$25/$50 with credit amounts", () => {
  assert.deepEqual(CREDIT_PACKS.map((p) => p.usd), [5, 10, 25, 50]);
  assert.deepEqual(CREDIT_PACKS.map((p) => p.credits), [500, 1050, 2875, 6500]);
  assert.deepEqual(CREDIT_PACKS.map((p) => p.bonusPercent), [0, 5, 15, 30]);
});

test("billing: sandbox->live switch keeps balance, clears stale customer", () => {
  assert.equal(isPolarSandboxBase("https://sandbox-api.polar.sh"), true);
  assert.equal(isPolarSandboxBase("https://api.polar.sh"), false);
  assert.equal(isPolarSandboxBase(undefined), true);
  // Legacy sandbox-era account (no env marker), admin-style balance.
  const account = { balance: 3500, entries: [], polarCustomerId: "cus_sandbox" };
  assert.equal(clearStalePolarCustomer(account, true), false);
  assert.equal(account.polarCustomerId, "cus_sandbox");
  assert.equal(clearStalePolarCustomer(account, false), true);
  assert.equal(account.polarCustomerId, undefined);
  assert.equal(account.balance, 3500);
});

test("billing: order.paid grants once, refund revokes once", () => {
  const accounts = parseBillingAccounts({});
  const first = applyOrderPaid(accounts, { sub: "u1", packId: "credit-25", orderId: "ord_1" });
  assert.equal(first.applied, true);
  assert.equal(first.balance, 2875);
  const retry = applyOrderPaid(accounts, { sub: "u1", packId: "credit-25", orderId: "ord_1" });
  assert.equal(retry.applied, false);
  assert.equal(retry.balance, 2875);
  const refund = applyOrderRefunded(accounts, { sub: "u1", packId: "credit-25", orderId: "ord_1" });
  assert.equal(refund.balance, 0);
  const refundRetry = applyOrderRefunded(accounts, { sub: "u1", packId: "credit-25", orderId: "ord_1" });
  assert.equal(refundRetry.applied, false);
});

test("billing: usage deduction never goes below zero", () => {
  const accounts = parseBillingAccounts({ u1: { balance: 100, entries: [] } });
  assert.equal(deductCredits(accounts, { sub: "u1", credits: 30 }).balance, 70);
  assert.equal(deductCredits(accounts, { sub: "u1", credits: 999 }).balance, 0);
});

test("billing: checkout body carries user + pack metadata", () => {
  const body = polarCheckoutBody({
    pack: creditPack("credit-10")!, productId: "prod_1", sub: "u1",
    email: "a@example.com",
    successUrl: "https://roamready.cv/dashboard#billing-topup",
  });
  assert.deepEqual(body.products, ["prod_1"]);
  assert.deepEqual(body.metadata, { user_sub: "u1", pack_id: "credit-10" });
  // Return lands on Billing > Top up, not homepage/saved tab.
  assert.equal(body.success_url,
    "https://roamready.cv/dashboard#billing-topup");
});

test("billing: top-up return deep link + dashboard restore wiring", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  assert.match(worker, /successUrl: `\$\{origin\}\/dashboard#billing-topup`/);
  assert.match(worker, /return_url: .*\/dashboard#billing-auto/);
  assert.doesNotMatch(worker, /dashboard#billing`/);

  const app = readFileSync("public/app.js", "utf8");
  // parseBillingHash is pure: extract and exercise it directly.
  const start = app.indexOf("function parseBillingHash");
  const end = app.indexOf("const BILLING_RETURN_KEY", start);
  assert.ok(start >= 0 && end > start);
  const parseBillingHash = new Function(
    app.slice(start, end) + "\nreturn parseBillingHash;")() as
    (hash: string) => string | null;
  assert.equal(parseBillingHash("#billing-topup"), "topup");
  assert.equal(parseBillingHash("#billing"), "topup"); // legacy
  assert.equal(parseBillingHash("#billing-auto"), "auto");
  assert.equal(parseBillingHash("#billing-overview"), "overview");
  assert.equal(parseBillingHash("#billing-history"), "history");
  assert.equal(parseBillingHash("#phone"), null);
  assert.equal(parseBillingHash(""), null);
  assert.equal(parseBillingHash("#billing-nope"), null);

  // Restore wins over saved tab at init, on hashchange, on bfcache
  // Back, and after session bootstrap; intent recorded before leaving
  // for Polar (pack + custom top-up, portal -> auto section).
  assert.match(app, /if \(!restoreBillingReturn\(false\)\) \{\s*activateTab\(storageGet\("localStorage", "roamreadyTab"\)/);
  assert.match(app, /addEventListener\("hashchange", \(\) => \{ restoreBillingReturn\(false\); \}\)/);
  assert.match(app, /if \(event\.persisted\) restoreBillingReturn\(false\);/);
  assert.match(app, /restoreBillingReturn\(true\);/);
  assert.equal(
    (app.match(/rememberBillingReturn\("topup"\);\s*location\.href/g) || [])
      .length, 2);
  assert.match(app, /selectBillingSection\(section, false\);\s*activateTab\("billing", false\);/);
  assert.match(app, /"\/dashboard#billing-" \+ section/);
});

test("billing: order ref extraction + webhook signature", async () => {
  assert.deepEqual(
    polarOrderRef({ id: "ord_9", metadata: { user_sub: "u1", pack_id: "credit-10" } }),
    { sub: "u1", packId: "credit-10", orderId: "ord_9" },
  );
  assert.equal(polarOrderRef({ id: "ord_9", metadata: {} }), null);

  const secretBytes = new Uint8Array(32).fill(7);
  const secret = "whsec_" + Buffer.from(secretBytes).toString("base64");
  const body = JSON.stringify({ type: "order.paid", data: { id: "ord_9" } });
  const id = "msg_1";
  const ts = String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey(
    "raw", secretBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`),
  ));
  const signature = "v1," + Buffer.from(mac).toString("base64");
  assert.equal(await verifyPolarWebhook(body, { id, timestamp: ts, signature }, secret), true);
  assert.equal(await verifyPolarWebhook(body + "x", { id, timestamp: ts, signature }, secret), false);
  assert.equal(await verifyPolarWebhook(body, { id, timestamp: "1", signature }, secret), false);
});

test("dashboard app.js parses (no i18n syntax break)", () => {
  const src = readFileSync("public/app.js", "utf8");
  assert.doesNotThrow(() => new Function(src));
});

test("auto top-up triggers only at user threshold with saved card", async () => {
  const { shouldAutoTopUp, sanitizeAutoTopUp } = await import("../src/billing");
  const base = { balance: 150, entries: [], polarCustomerId: "cus_1",
    autoTopUp: { enabled: true, threshold: 200, packId: "credit-10" } };
  assert.equal(shouldAutoTopUp(base), true);
  assert.equal(shouldAutoTopUp({ ...base, balance: 201 }), false);
  assert.equal(shouldAutoTopUp({ ...base, polarCustomerId: undefined }), false);
  assert.equal(shouldAutoTopUp({ ...base,
    autoTopUp: { ...base.autoTopUp, enabled: false } }), false);
  const failed = { ...base, autoTopUp: { ...base.autoTopUp,
    lastError: "x", lastAttemptAt: Date.now() } };
  assert.equal(shouldAutoTopUp(failed), false);
  assert.equal(sanitizeAutoTopUp({ enabled: true, threshold: -5, packId: "nope" })?.threshold, 0);
});

test("custom top-up amount validates and grants cents as credits", async () => {
  const { sanitizeCustomAmountUsd, applyOrderPaid, polarOrderRef } =
    await import("../src/billing");
  assert.equal(sanitizeCustomAmountUsd(15), 15);
  assert.equal(sanitizeCustomAmountUsd(4), null);
  assert.equal(sanitizeCustomAmountUsd(501), null);
  const accounts = {};
  const ref = polarOrderRef({ id: "ord_c", customer_id: "cus_9",
    metadata: { user_sub: "u1", pack_id: "custom", credits: "1500" } });
  assert.equal(ref?.credits, 1500);
  const r = applyOrderPaid(accounts, ref);
  assert.equal(r.balance, 1500);
});

test("number price adds markup and charges/refunds credits", () => {
  assert.equal(numberPriceCredits(1.15, 30), 150);
  assert.equal(numberPriceCredits(1.15, 0), 115);
  assert.equal(numberPriceCredits(2, 50), 300);
  assert.equal(numberPriceCredits(0, 30), null);
  assert.equal(sanitizeMarkupPercent(30), 30);
  assert.equal(sanitizeMarkupPercent(-5), null);
  const account = { balance: 200, entries: [] };
  assert.equal(chargeNumberPurchase(account, 150, "+14155550100", 1), true);
  assert.equal(account.balance, 50);
  assert.equal(chargeNumberPurchase(account, 150, "+14155550101", 2), false);
  refundNumberPurchase(account, 150, "+14155550100", 3);
  assert.equal(account.balance, 200);
});

test("call minutes charge 18/min, capped at balance, idempotent", () => {
  assert.equal(callMinutesForBalance(3500), 194);
  assert.equal(callMinutesForBalance(17), 0);
  const account = { balance: 100, entries: [] };
  const r = chargeCallMinutes(account,
    { callSid: "CA1", seconds: 61, phoneNumber: "+14155550100", at: 1 });
  assert.equal(r.minutes, 2); // Twilio: partial minute rounds up
  assert.equal(r.charged, 36);
  assert.equal(account.balance, 64);
  const again = chargeCallMinutes(account,
    { callSid: "CA1", seconds: 61, phoneNumber: "+14155550100", at: 2 });
  assert.equal(again.charged, 0);
  const capped = chargeCallMinutes(account,
    { callSid: "CA2", seconds: 3600, phoneNumber: "+14155550100", at: 3 });
  assert.equal(capped.charged, 64);
  assert.equal(account.balance, 0);
  // Missed-call grace (Lee 17/12/2026): <=10s free, 11s = 1 minute.
  const grace = { balance: 100, entries: [] };
  const missed = chargeCallMinutes(grace,
    { callSid: "CA3", seconds: 5, phoneNumber: "+14155550100", at: 4 });
  assert.equal(missed.charged, 0);
  assert.equal(missed.minutes, 0);
  assert.equal(grace.balance, 100);
  assert.equal(grace.entries.length, 0);
  const tenSec = chargeCallMinutes(grace,
    { callSid: "CA4", seconds: 10, phoneNumber: "+14155550100", at: 5 });
  assert.equal(tenSec.charged, 0);
  const elevenSec = chargeCallMinutes(grace,
    { callSid: "CA5", seconds: 11, phoneNumber: "+14155550100", at: 6 });
  assert.equal(elevenSec.minutes, 1);
  assert.equal(elevenSec.charged, 18);
  assert.equal(grace.balance, 82);
});

test("transferCredits: admin -> user moves balance, entries both sides", () => {
  const admin = { balance: 3500, entries: [] } as BillingAccount;
  const user = { balance: 100, entries: [] } as BillingAccount;
  const r = transferCredits(admin, user, 500,
    { toEmail: "user@example.com", fromEmail: "admin@example.com" }, 123);
  assert.deepEqual(r, { ok: true, adminBalance: 3000, userBalance: 600 });
  assert.equal(admin.entries[0].kind, "usage");
  assert.equal(admin.entries[0].credits, -500);
  assert.equal(admin.entries[0].note, "user@example.com");
  assert.equal(user.entries[0].kind, "grant");
  assert.equal(user.entries[0].credits, 500);
  assert.match(user.entries[0].note ?? "", /Admin top-up/);
});

test("transferCredits: insufficient admin balance refused, nothing changes", () => {
  const admin = { balance: 100, entries: [] } as BillingAccount;
  const user = { balance: 0, entries: [] } as BillingAccount;
  const r = transferCredits(admin, user, 101, { toEmail: "u@example.com" });
  assert.deepEqual(r, { ok: false, code: "insufficient_admin_balance" });
  assert.equal(admin.balance, 100);
  assert.equal(user.balance, 0);
  assert.equal(admin.entries.length, 0);
  assert.equal(user.entries.length, 0);
});

test("transferCredits: invalid amounts refused", () => {
  for (const amount of [0, -5, 1.5, Number.NaN, 100_001]) {
    const admin = { balance: 1_000_000, entries: [] } as BillingAccount;
    const user = { balance: 0, entries: [] } as BillingAccount;
    const r = transferCredits(admin, user, amount, { toEmail: "u@example.com" });
    assert.deepEqual(r, { ok: false, code: "invalid_amount" }, String(amount));
    assert.equal(admin.balance, 1_000_000);
    assert.equal(user.balance, 0);
  }
});

test("topUpAdminCredits: adds to admin pool, entry, cap enforced", () => {
  const admin = { balance: 3500, entries: [] } as BillingAccount;
  const r = topUpAdminCredits(admin, 1000,
    { toEmail: "admin@example.com", fromEmail: "admin@example.com" }, 456);
  assert.deepEqual(r, { ok: true, adminBalance: 4500 });
  assert.equal(admin.entries[0].kind, "grant");
  assert.equal(admin.entries[0].credits, 1000);
  assert.equal(admin.entries[0].packId, "admin-topup");
  for (const amount of [0, -1, 1.5, Number.NaN, 100_001]) {
    const a = { balance: 10, entries: [] } as BillingAccount;
    assert.deepEqual(
      topUpAdminCredits(a, amount, { toEmail: "a@example.com" }),
      { ok: false, code: "invalid_amount" }, String(amount));
    assert.equal(a.balance, 10);
    assert.equal(a.entries.length, 0);
  }
});

test("resetUserCredits: to 0, entry, idempotent, never negative", () => {
  const user = { balance: 750, entries: [] } as BillingAccount;
  const r = resetUserCredits(user,
    { email: "u@example.com", fromEmail: "admin@example.com" }, 789);
  assert.deepEqual(r, { previousBalance: 750, userBalance: 0 });
  assert.equal(user.balance, 0);
  assert.equal(user.entries[0].kind, "usage");
  assert.equal(user.entries[0].credits, -750);
  assert.equal(user.entries[0].packId, "credit-reset");
  const again = resetUserCredits(user, { email: "u@example.com" }, 790);
  assert.deepEqual(again, { previousBalance: 0, userBalance: 0 });
  assert.equal(user.entries.length, 1);
});

test("outbound calls charge 20 credits/started minute, admin and user alike", () => {
  assert.equal(OUTBOUND_CALL_CREDITS_PER_MINUTE, 20);
  assert.equal(outboundCallMinutesForBalance(19), 0);
  assert.equal(outboundCallMinutesForBalance(100), 5);
  // 30s answered = minimum 1 minute = 20; 61s = 2 minutes = 40.
  assert.deepEqual(outboundCallCreditsDue({ answered: true, seconds: 30 }),
    { minutes: 1, due: 20 });
  assert.deepEqual(outboundCallCreditsDue({ answered: true, seconds: 61 }),
    { minutes: 2, due: 40 });
  assert.deepEqual(outboundCallCreditsDue({ answered: false, seconds: 300 }),
    { minutes: 0, due: 0 });
  // Admin account is charged exactly like a regular user.
  for (const who of ["admin", "user"]) {
    const account = { balance: 100, entries: [] } as BillingAccount;
    const r = chargeOutboundCallMinutes(account, {
      callSid: "CA-out-" + who, answered: true, seconds: 30,
      phoneNumber: "+14155550123", campaignName: "Reminders", at: 1,
    });
    assert.equal(r.charged, 20, who);
    assert.equal(account.balance, 80, who);
    assert.equal(account.entries[0].packId, "outbound-call");
    assert.match(account.entries[0].note ?? "", /Outbound call/);
    // Duplicate CallSid never charges twice.
    const again = chargeOutboundCallMinutes(account, {
      callSid: "CA-out-" + who, answered: true, seconds: 30,
      phoneNumber: "+14155550123", at: 2,
    });
    assert.equal(again.duplicate, true);
    assert.equal(again.charged, 0);
    assert.equal(account.balance, 80, who);
  }
  // Voicemail/AMD answered = minimum 20 even at 8 seconds.
  const vm = { balance: 50, entries: [] } as BillingAccount;
  assert.equal(chargeOutboundCallMinutes(vm, {
    callSid: "CA-vm", answered: true, seconds: 8,
    phoneNumber: "+14155550124", at: 3,
  }).charged, 20);
  // Unanswered attempts are free and write no entry.
  const free = { balance: 50, entries: [] } as BillingAccount;
  const noCharge = chargeOutboundCallMinutes(free, {
    callSid: "CA-busy", answered: false, seconds: 0,
    phoneNumber: "+14155550125", at: 4,
  });
  assert.equal(noCharge.charged, 0);
  assert.equal(free.balance, 50);
  assert.equal(free.entries.length, 0);
  // Insufficient balance: capped, never negative, shortfall noted.
  const short = { balance: 25, entries: [] } as BillingAccount;
  const capped = chargeOutboundCallMinutes(short, {
    callSid: "CA-short", answered: true, seconds: 61,
    phoneNumber: "+14155550126", at: 5,
  });
  assert.equal(capped.due, 40);
  assert.equal(capped.charged, 25);
  assert.equal(capped.shortfall, 15);
  assert.equal(short.balance, 0);
  assert.match(short.entries[0].note ?? "", /shortfall 15/);
});

test("billing: auto top-up locked Coming soon until Creem opens card-on-file", () => {
  // Creem 21/12/2026: card-on-file is early/limited access, not
  // enabled for RoamReady; panel locked, no saved-card charge tried.
  assert.equal(AUTO_TOP_UP_COMING_SOON, true);
  const html = readFileSync("public/dashboard.html", "utf8");
  assert.match(html, /autoTopUpComingSoon/);
  assert.match(html, /id="auto-topup-enabled" disabled/);
  assert.match(html, /id="auto-topup-save" disabled/);
  const worker = readFileSync("worker/index.ts", "utf8");
  assert.match(worker, /if \(AUTO_TOP_UP_COMING_SOON\) return;/);
  // No top_ups product update is attempted while locked: Creem
  // 404s it and each checkout logged a creem-product error.
  assert.match(worker,
    /!AUTO_TOP_UP_COMING_SOON && !flagged && this\.env\.CREEM_API_KEY/);
  assert.match(worker,
    /!AUTO_TOP_UP_COMING_SOON && !flagged && this\.env\.CREEM_TEST_API_KEY/);
});
