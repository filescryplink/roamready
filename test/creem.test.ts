import assert from "node:assert/strict";
import { test } from "node:test";
import {
  creemApiBase,
  creemCheckoutBody,
  creemEventType,
  creemOrderRef,
  creemProductBody,
  parsePaymentSettings,
  verifyCreemWebhook,
} from "../src/creem";

test("creem: base URL by key prefix", () => {
  assert.equal(creemApiBase("creem_test_abc"), "https://test-api.creem.io");
  assert.equal(creemApiBase("creem_live_abc"), "https://api.creem.io");
  assert.equal(creemApiBase(undefined), "https://api.creem.io");
});

test("creem: checkout body snake_case with custom_price cents + metadata", () => {
  const body = creemCheckoutBody({
    productId: "prod_1", amountUsd: 25, credits: 2875,
    packId: "credit-25", sub: "sub-1", email: "a@example.com",
    successUrl: "https://roamready.cv/dashboard#billing-topup",
    requestId: "req-1",
  });
  assert.deepEqual(body, {
    product_id: "prod_1",
    custom_price: 2500,
    success_url: "https://roamready.cv/dashboard#billing-topup",
    customer: { email: "a@example.com" },
    metadata: { user_sub: "sub-1", pack_id: "credit-25", credits: "2875" },
    request_id: "req-1",
  });
});

test("creem: base product body is one-time USD", () => {
  const body = creemProductBody();
  assert.equal(body.name, "RoamReady credits");
  assert.equal(body.price, 500);
  assert.equal(body.currency, "USD");
  assert.equal(body.billing_type, "onetime");
});

test("creem: webhook HMAC-SHA256 hex verify", async () => {
  const secret = "whsec_test_secret";
  const raw = JSON.stringify({ eventType: "checkout.completed" });
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(raw),
  ));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  assert.equal(await verifyCreemWebhook(raw, hex, secret), true);
  assert.equal(await verifyCreemWebhook(raw, hex.toUpperCase(), secret), true);
  assert.equal(await verifyCreemWebhook(raw + " ", hex, secret), false);
  assert.equal(await verifyCreemWebhook(raw, "deadbeef", secret), false);
  assert.equal(await verifyCreemWebhook(raw, "", secret), false);
  assert.equal(await verifyCreemWebhook(raw, hex, ""), false);
  assert.equal(await verifyCreemWebhook(raw, undefined, secret), false);
});

test("creem: order ref from checkout.completed payload", () => {
  const event = {
    eventType: "checkout.completed",
    object: {
      id: "ch_123",
      order: { id: "ord_456", status: "paid", amount: 1000, currency: "USD" },
      mode: "prod",
      metadata: { user_sub: "sub-1", pack_id: "credit-10", credits: "1050" },
    },
  };
  assert.equal(creemEventType(event), "checkout.completed");
  assert.deepEqual(creemOrderRef(event), {
    sub: "sub-1", packId: "credit-10", credits: 1050,
    orderId: "creem:ord_456", amountCents: 1000, currency: "USD",
    mode: "prod",
  });
  // metadata/order nested variants
  assert.deepEqual(creemOrderRef({
    eventType: "refund.created",
    object: {
      id: "ref_1",
      order: {
        id: "ord_456",
        metadata: { user_sub: "sub-1", pack_id: "custom", credits: 500 },
      },
    },
  }), { sub: "sub-1", packId: "custom", credits: 500, orderId: "creem:ord_456", amountCents: 0, currency: "", mode: "" });
  assert.equal(creemOrderRef({ eventType: "x", object: {} }), null);
  assert.equal(creemOrderRef(null), null);
});

test("payment settings: default both on, explicit false respected", () => {
  assert.deepEqual(parsePaymentSettings(undefined), { polar: false, creem: true, creemTestMode: false });
  assert.deepEqual(parsePaymentSettings({ polar: false }), { polar: false, creem: true, creemTestMode: false });
  assert.deepEqual(parsePaymentSettings({ creem: false, polar: true }),
    { polar: true, creem: false, creemTestMode: false });
});

import { creemChargeBody, creemChargeError, creemCustomerId } from "../src/creem";
import { parseBillingAccounts, shouldAutoTopUp } from "../src/billing";

test("creem card-on-file: product top-ups, charge body, customer id, errors", () => {
  assert.equal((creemProductBody() as any).top_ups_enabled, true);
  assert.deepEqual(creemChargeBody({ productId: "prod_1", amountCents: 1000 }),
    { product_id: "prod_1", currency: "USD", amount: 1000 });
  assert.equal(creemCustomerId({ object: { customer: { id: "cust_9" } } }), "cust_9");
  assert.equal(creemCustomerId({ object: { order: { customer_id: "cust_2" } } }), "cust_2");
  assert.match(creemChargeError(403, "saved_card_charges_unavailable"), /support@creem\.io/);
  assert.match(creemChargeError(422, "consent_revoked"), /Creem checkout/);
  const accounts = parseBillingAccounts({ u1: { balance: 10, entries: [],
    creemCustomerId: "cust_9",
    autoTopUp: { enabled: true, threshold: 200, packId: "credit-10" } } });
  assert.equal(accounts.u1.creemCustomerId, "cust_9");
  assert.equal(shouldAutoTopUp(accounts.u1), true);
});

test("creem test mode default off, explicit on", () => {
  assert.equal(parsePaymentSettings({ creemTestMode: true }).creemTestMode, true);
});
