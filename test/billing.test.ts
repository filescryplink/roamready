import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CREDIT_PACKS,
  applyOrderPaid,
  applyOrderRefunded,
  deductCredits,
  parseBillingAccounts,
  polarCheckoutBody,
  polarOrderRef,
  verifyPolarWebhook,
} from "../src/billing";

test("billing: packs are $10/$25/$50 with credit amounts", () => {
  assert.deepEqual(CREDIT_PACKS.map((p) => p.usd), [10, 25, 50]);
  assert.equal(CREDIT_PACKS[2].credits, 5500);
});

test("billing: order.paid grants once, refund revokes once", () => {
  const accounts = parseBillingAccounts({});
  const first = applyOrderPaid(accounts, { sub: "u1", packId: "credit-25", orderId: "ord_1" });
  assert.equal(first.applied, true);
  assert.equal(first.balance, 2500);
  const retry = applyOrderPaid(accounts, { sub: "u1", packId: "credit-25", orderId: "ord_1" });
  assert.equal(retry.applied, false);
  assert.equal(retry.balance, 2500);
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
    pack: CREDIT_PACKS[0], productId: "prod_1", sub: "u1",
    email: "a@example.com", successUrl: "https://roamready.cv/dashboard#billing",
  });
  assert.deepEqual(body.products, ["prod_1"]);
  assert.deepEqual(body.metadata, { user_sub: "u1", pack_id: "credit-10" });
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
