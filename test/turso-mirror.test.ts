import assert from "node:assert/strict";
import test from "node:test";
import { MIGRATION_STATEMENTS } from "../src/turso";
import {
  creditLedgerStatements,
  errorLogStatements,
  ledgerRowId,
  smsMessageStatements,
  smsRowId,
  userNumberStatements,
  userStatements,
  verificationStatements,
  whatsappMessageStatements,
} from "../src/turso-mirror";

test("migration creates P0+P1 mirror tables", () => {
  const all = MIGRATION_STATEMENTS.join("\n");
  for (const table of ["credit_ledger", "sms_messages",
    "whatsapp_messages", "error_logs", "verification_records",
    "user_numbers"]) {
    assert.match(all, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
});

test("ledger ids are owner-prefixed and onlyIds filters", () => {
  const accounts = {
    sub1: { balance: 10, entries: [
      { id: "usage:1:5", kind: "usage" as const, credits: -5, at: 1 },
      { id: "grant:o1", kind: "grant" as const, credits: 500,
        packId: "credit-5", orderId: "o1", at: 2 },
    ] },
    sub2: { balance: 0, entries: [
      { id: "usage:1:5", kind: "usage" as const, credits: -5, at: 1 },
    ] },
  };
  const all = creditLedgerStatements(accounts);
  assert.equal(all.length, 3);
  assert.equal(all[0].args[0], "sub1:usage:1:5");
  assert.equal(all[2].args[0], "sub2:usage:1:5");
  assert.match(all[0].sql, /INSERT OR IGNORE INTO credit_ledger/);
  const fresh = creditLedgerStatements(
    accounts, new Set([ledgerRowId("sub1", "grant:o1")]));
  assert.equal(fresh.length, 1);
  assert.equal(fresh[0].args[4], "credit-5");
});

test("sms/whatsapp statements keep direction and synthetic ids", () => {
  const sms = smsMessageStatements([
    { sid: "SM1", ownerSub: "s", direction: "in", from: "+1",
      to: "+2", body: "hi", creditsCharged: 2, at: 5 },
    { ownerSub: "s", direction: "out", from: "+2", to: "+1",
      body: "yo", creditsCharged: 3, at: 6 },
  ]);
  assert.equal(sms[0].args[0], "SM1");
  assert.equal(sms[1].args[2], "out");
  assert.equal(smsRowId({ at: 6, from: "+2", to: "+1", body: "yo" }),
    sms[1].args[0]);
  const wa = whatsappMessageStatements([{
    id: "", ownerSub: "s", direction: "in", from: "+1", to: "+2",
    body: "hey", profileName: "Lee", channel: "twilio",
    creditsCharged: 0, at: 7,
  }]);
  assert.match(String(wa[0].args[0]), /^wa:7:/);
  assert.equal(wa[0].args[6], "Lee");
});

test("state tables use REPLACE; users carry disabled/login_count", () => {
  const v = verificationStatements({
    s1: { status: "approved", sessionId: "x", updatedAt: 9, verifiedAt: 9 },
  });
  assert.match(v[0].sql, /INSERT OR REPLACE INTO verification_records/);
  assert.equal(v[0].args[4], 9);
  const n = userNumberStatements(
    { s1: [{ phoneNumber: "+17473468686", sid: "PN1", at: Date.UTC(2026, 11, 17),
      autoRenew: false }] },
    { s1: "a@b.c" });
  assert.equal(n[0].args[2], "a@b.c");
  assert.equal(n[0].args[3], 0);
  assert.equal(n[0].args[5], Date.UTC(2027, 0, 17));
  const users = userStatements([{
    sub: "s1", email: "admin@x.y", name: "A", createdAt: 1,
    lastLoginAt: 2, loginCount: 7, disabled: true,
    knowledge: undefined as never, testHistory: [],
  }], (email) => email === "admin@x.y");
  assert.equal(users[0].args[3], "admin");
  assert.equal(users[0].args[4], 0); // admin never disabled
  assert.equal(users[0].args[7], 7);
  const logs = errorLogStatements([
    { id: "log-1", at: 3, level: "info", source: "x", message: "m" }]);
  assert.match(logs[0].sql, /INSERT OR IGNORE INTO error_logs/);
});
