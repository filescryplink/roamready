import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  UserStore, adminAccess, purchasedNumbersEnabled,
} from "../src/users";
import { shouldSkipWhatsAppSummary } from "../src/whatsapp-call-summary";

const ADMIN = "admin@example.com";

function storeWithUser() {
  const store = new UserStore();
  store.upsertLogin(
    { sub: "admin-sub", email: ADMIN, name: "Admin" }, 1, ADMIN);
  store.upsertLogin(
    { sub: "user-sub", email: "user@example.com", name: "User" }, 2, ADMIN);
  return store;
}

test("purchased numbers default ON for new and legacy users", () => {
  const store = storeWithUser();
  assert.equal(store.peek("user-sub")?.numbersEnabled, true);
  const legacy = UserStore.fromJSON([{
    sub: "old", email: "old@example.com", name: "Old",
    createdAt: 1, lastLoginAt: 1, disabled: false,
    knowledge: undefined as never, testHistory: [],
  }]);
  assert.equal(legacy.peek("old")?.numbersEnabled, true);
  assert.equal(purchasedNumbersEnabled(legacy.peek("old"), ADMIN), true);
  const listed = store.listForAdmin(ADMIN);
  assert.equal(listed.find((u) => u.sub === "user-sub")?.numbersEnabled, true);
});

test("toggle OFF persists, ON restores, admin cannot be locked", () => {
  const store = storeWithUser();
  assert.equal(store.setNumbersEnabled("user-sub", false, ADMIN, "admin-sub"), true);
  assert.equal(purchasedNumbersEnabled(store.peek("user-sub"), ADMIN), false);
  const restored = UserStore.fromJSON(store.toJSON());
  assert.equal(purchasedNumbersEnabled(restored.peek("user-sub"), ADMIN), false);
  assert.equal(restored.setNumbersEnabled("user-sub", true, ADMIN, "admin-sub"), true);
  assert.equal(purchasedNumbersEnabled(restored.peek("user-sub"), ADMIN), true);
  // Admin row / acting admin can never turn OFF (hotline protection).
  assert.equal(store.setNumbersEnabled("admin-sub", false, ADMIN, "admin-sub"), false);
  assert.equal(purchasedNumbersEnabled(store.peek("admin-sub"), ADMIN), true);
  assert.equal(store.setNumbersEnabled("missing", false, ADMIN, "admin-sub"), false);
});

test("admin gate: non-admin 403, anonymous 401", () => {
  assert.deepEqual(
    adminAccess({ email: "user@example.com" }, ADMIN, true),
    { ok: false, status: 403 });
  assert.deepEqual(adminAccess(null, ADMIN, false),
    { ok: false, status: 401 });
  assert.deepEqual(adminAccess({ email: ADMIN }, ADMIN, true), { ok: true });
});

test("numbers_disabled calls skip WhatsApp summary", () => {
  assert.equal(shouldSkipWhatsAppSummary(
    { callSid: "CA1", startedAt: 1, events: [] }, "numbers_disabled"),
  "numbers_disabled");
});

test("worker gates inbound/outbound/forwarding on numbers toggle", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  // Inbound: blocked before KYC/credits/admission with own reason.
  const inbound = worker.slice(worker.indexOf('url.pathname === "/call-prepare"'));
  assert.ok(inbound.indexOf('reason: "numbers_disabled"') <
    inbound.indexOf('reason: "kyc_required"'));
  assert.ok(inbound.indexOf('reason: "numbers_disabled"') <
    inbound.indexOf("pending[body.callSid]"));
  // Caller hears the same not-activated message as KYC.
  assert.match(worker,
    /reason === "kyc_required" \|\| reason === "numbers_disabled"/);
  // Forwarding/human transfer blocked for OFF owner.
  assert.match(worker, /scope: "user", enabled: false[\s\S]{0,120}numbers_disabled/);
  // Outbound Start + queue + TwiML prepare all recheck owner toggle.
  assert.ok((worker.match(/outboundNumbersDisabled\(campaign\)/g) ?? []).length >= 3);
  assert.match(worker, /code: "numbers_disabled"[\s\S]{0,200}Outbound calls are blocked/);
  assert.match(worker, /campaign\.status = "paused"[\s\S]{0,300}numbers_disabled/);
  // Admin API route + auth block + admin lock refusal.
  assert.match(worker, /\/api\/admin\/users\/numbers-toggle/);
  assert.match(worker, /path === "\/admin\/users\/numbers-toggle"/);
  assert.match(worker, /admin_numbers_locked/);
  // Turning OFF pauses running campaigns owned by that user.
  assert.match(worker, /campaign\.ownerSub === targetSub[\s\S]{0,160}campaign\.status = "paused"/);
  // SMS/WhatsApp/dashboard are not gated by this toggle.
  assert.doesNotMatch(worker, /sms\/inbound[\s\S]{0,400}numbers_disabled/);
});

test("admin UI toggle renders per user with rollback + EN/VI i18n", async () => {
  const app = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  const html = await readFile("public/dashboard.html", "utf8");
  assert.match(app, /"usePurchasedNumbers": "Use purchased numbers"/);
  assert.match(app, /"usePurchasedNumbers": "Dùng số đã mua"/);
  assert.match(app, /numbersToggle\.setAttribute\("role", "switch"\)/);
  assert.match(app, /numbersToggle\.disabled = Boolean\(user\.isAdmin\)/);
  assert.match(app, /\/api\/admin\/users\/numbers-toggle/);
  // Optimistic update with rollback on failure.
  assert.match(app, /user\.numbersEnabled = previous/);
  assert.match(app, /usePurchasedNumbersFailed/);
  // User sees inactive note, cannot self-enable.
  assert.match(app, /data\.numbersEnabled === false[\s\S]{0,500}numbersInactiveNote/);
  assert.match(css, /\.user-numbers-toggle\{/);
  // Compact: switch + tiny phone icon only; label/state live in
  // title + aria-label, no visible label/state text block.
  assert.doesNotMatch(app, /numbersLabel|numbersState|user-numbers-text/);
  assert.match(app, /numbersIcon\.className = "user-numbers-icon"/);
  assert.match(app, /numbersToggle\.title = t\("usePurchasedNumbers"\) \+ ": " \+ stateText/);
  assert.match(app, /": " \+ stateText\);/);
  assert.match(html, /20261224directweb5/);
});
