import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkCodeRequestRate,
  checkResendAllowed,
  createPendingTopUp,
  generateVerificationCode,
  hashVerificationCode,
  prunePendings,
  rotatePendingCode,
  sendVerificationEmail,
  verifyPendingCode,
} from "../src/topup-verification";

const base = {
  id: "pending-1",
  adminSub: "admin-sub",
  adminEmail: "admin@gmail.com",
  targetSub: "user-sub",
  targetEmail: "user@example.com",
  amount: 500,
  code: "123456",
  now: 1_000_000,
};

test("topup code: only the hash is stored, never the plaintext", async () => {
  const pending = await createPendingTopUp(base);
  assert.equal(pending.codeHash, await hashVerificationCode("pending-1", "123456"));
  assert.ok(!JSON.stringify(pending).includes('"123456"'));
  assert.equal(pending.expiresAt, base.now + 10 * 60 * 1000);
  assert.equal(pending.sends, 1);
  assert.match(generateVerificationCode(() => 0.000001), /^\d{6}$/);
  assert.equal(generateVerificationCode(() => 0), "000000");
});

test("topup code: verify ok, wrong code burns attempts, then locks", async () => {
  const pending = await createPendingTopUp(base);
  assert.deepEqual(
    await verifyPendingCode(pending, "123456", base.now + 1000),
    { ok: true },
  );
  for (let i = 0; i < 4; i++) {
    const wrong = await verifyPendingCode(pending, "000000", base.now + 1000);
    assert.equal(wrong.ok, false);
    if (!wrong.ok) {
      assert.equal(wrong.code, "invalid_code");
      assert.equal(wrong.attemptsLeft, 4 - i);
    }
  }
  const fifth = await verifyPendingCode(pending, "000000", base.now + 1000);
  assert.deepEqual(fifth, {
    ok: false, code: "too_many_attempts", attemptsLeft: 0,
  });
  // Even the right code is refused after lockout.
  const locked = await verifyPendingCode(pending, "123456", base.now + 1000);
  assert.equal(locked.ok, false);
  if (!locked.ok) assert.equal(locked.code, "too_many_attempts");
});

test("topup code: expiry and replay after consumption", async () => {
  const pending = await createPendingTopUp(base);
  const expired = await verifyPendingCode(
    pending, "123456", base.now + 10 * 60 * 1000 + 1);
  assert.deepEqual(expired, { ok: false, code: "code_expired" });
  pending.consumedAt = base.now + 5000;
  const replay = await verifyPendingCode(pending, "123456", base.now + 6000);
  assert.deepEqual(replay, { ok: false, code: "already_used" });
  // Prune: consumed tombstone kept 1h, then dropped; expired dropped.
  const fresh = await createPendingTopUp({ ...base, id: "pending-2" });
  const kept = prunePendings(
    { [pending.id]: pending, [fresh.id]: fresh }, base.now + 11 * 60 * 1000);
  assert.ok(kept[pending.id]);
  assert.ok(!kept[fresh.id]);
  const gone = prunePendings(
    { [pending.id]: pending }, base.now + 61 * 60 * 1000);
  assert.ok(!gone[pending.id]);
});

test("topup code: resend cooldown, send cap, rotation invalidates old code", async () => {
  const pending = await createPendingTopUp(base);
  const early = checkResendAllowed(pending, base.now + 30_000);
  assert.equal(early.ok, false);
  if (!early.ok) {
    assert.equal(early.code, "resend_cooldown");
    assert.equal(early.retryAfterSeconds, 30);
  }
  assert.equal(checkResendAllowed(pending, base.now + 61_000).ok, true);
  await rotatePendingCode(pending, "654321", base.now + 61_000);
  assert.equal(pending.sends, 2);
  const oldCode = await verifyPendingCode(pending, "123456", base.now + 62_000);
  assert.equal(oldCode.ok, false);
  assert.equal(
    (await verifyPendingCode(pending, "654321", base.now + 62_000)).ok, true);
  pending.sends = 3;
  const capped = checkResendAllowed(pending, base.now + 200_000);
  assert.deepEqual(capped, { ok: false, code: "resend_limit" });
});

test("topup code: per-admin request rate limit 5 per 10 minutes", () => {
  const now = base.now;
  const five = [now - 5000, now - 4000, now - 3000, now - 2000, now - 1000];
  assert.equal(checkCodeRequestRate(five, now).allowed, false);
  assert.equal(checkCodeRequestRate(five.slice(0, 4), now).allowed, true);
  // Old timestamps fall out of the window.
  assert.equal(
    checkCodeRequestRate([now - 11 * 60 * 1000, ...five.slice(0, 4)], now)
      .allowed,
    true,
  );
});

test("topup code: Resend payload via mocked fetch", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return { ok: true, status: 200 } as Response;
  }) as unknown as typeof fetch;
  const sent = await sendVerificationEmail({
    apiKey: "re_test_key",
    from: "RoamReady <noreply@roamready.cv>",
    to: "admin@gmail.com",
    code: "123456",
    amount: 500,
    targetEmail: "user@example.com",
    fetchFn,
  });
  assert.deepEqual(sent, { ok: true, status: 200 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer re_test_key");
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.from, "RoamReady <noreply@roamready.cv>");
  assert.deepEqual(body.to, ["admin@gmail.com"]);
  assert.doesNotMatch(body.subject, /123456/);
  assert.match(body.text, /123456/);
  assert.match(body.text, /500 credits/);
  assert.match(body.text, /user@example\.com/);
  assert.match(body.text, /expires in 10 minutes/);
  assert.match(body.text, /ignore this email/);
  // Failure + network error both report not-ok, never throw.
  const failed = await sendVerificationEmail({
    apiKey: "re_test_key", from: "x", to: "a@b.c", code: "111111",
    amount: 1, targetEmail: "u@e.c",
    fetchFn: (async () => ({ ok: false, status: 403 })) as unknown as typeof fetch,
  });
  assert.deepEqual(failed, { ok: false, status: 403 });
  const thrown = await sendVerificationEmail({
    apiKey: "re_test_key", from: "x", to: "a@b.c", code: "111111",
    amount: 1, targetEmail: "u@e.c",
    fetchFn: (async () => { throw new Error("down"); }) as unknown as typeof fetch,
  });
  assert.deepEqual(thrown, { ok: false, status: 0 });
});
