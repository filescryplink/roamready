import assert from "node:assert/strict";
import { test } from "node:test";
import {
  maskPhone,
  sessionCode,
  SessionRegistry,
} from "../src/registry";
import type { DashboardEvent } from "../src/session";

function started(callSid: string, from: string): DashboardEvent {
  return { kind: "call_started", callSid, from };
}

test("multi-user: two concurrent sessions never mix transcripts", () => {
  const registry = new SessionRegistry();
  assert.equal(registry.admit("CA-aaa111", "+84900000731", 5).allowed, true);
  assert.equal(registry.admit("CA-bbb222", "+15551234567", 5).allowed, true);

  registry.recordEvent(started("CA-aaa111", "+84900000731"));
  registry.recordEvent(started("CA-bbb222", "+15551234567"));
  registry.recordEvent({
    kind: "transcript",
    callSid: "CA-aaa111",
    speaker: "caller",
    text: "Question about tours",
  });
  registry.recordEvent({
    kind: "transcript",
    callSid: "CA-bbb222",
    speaker: "caller",
    text: "Question about prices",
  });

  const a = registry.get("CA-aaa111");
  const b = registry.get("CA-bbb222");
  assert.ok(a && b);
  const aText = JSON.stringify(a.events);
  const bText = JSON.stringify(b.events);
  assert.match(aText, /Question about tours/);
  assert.doesNotMatch(aText, /prices/);
  assert.match(bText, /Question about prices/);
  assert.doesNotMatch(bText, /tours/);
  // Dashboard selection data: snapshot is newest-first with both metas.
  const snap = registry.snapshot();
  assert.equal(snap.length, 2);
  assert.equal(registry.liveCount(), 2);
});

test("multi-user: concurrent cap rejects politely, frees after end", () => {
  const registry = new SessionRegistry(2, 20);
  assert.equal(registry.admit("CA-1", "+10000000001", 5).allowed, true);
  assert.equal(registry.admit("CA-2", "+10000000002", 5).allowed, true);
  const third = registry.admit("CA-3", "+10000000003", 5);
  assert.equal(third.allowed, false);
  if (!third.allowed) assert.equal(third.reason, "at_capacity");
  // Idempotent re-admit of a live CallSid (webhook retry).
  assert.equal(registry.admit("CA-1", "+10000000001", 5).allowed, true);
  registry.recordEvent({ kind: "call_ended", callSid: "CA-1", reason: "dtmf_zero" });
  assert.equal(registry.admit("CA-3", "+10000000003", 5).allowed, true);
});

test("multi-user: per-caller rate limit still applies across sessions", () => {
  const registry = new SessionRegistry(10, 20);
  for (let i = 0; i < 5; i++) {
    assert.equal(registry.admit(`CA-r${i}`, "+84900000731", 5).allowed, true);
    registry.recordEvent({ kind: "call_ended", callSid: `CA-r${i}`, reason: "done" });
  }
  const sixth = registry.admit("CA-r6", "+84900000731", 5);
  assert.equal(sixth.allowed, false);
  if (!sixth.allowed) assert.equal(sixth.reason, "rate_limited");
  // A different caller is unaffected.
  assert.equal(registry.admit("CA-other", "+15550000000", 5).allowed, true);
});

test("multi-user: caller number masked in display, full kept for owner copy", () => {
  assert.equal(maskPhone("+84900000731"), "+84•••••731");
  assert.equal(maskPhone("+15551234567"), "+15•••••567");
  assert.equal(maskPhone("unknown"), "•••");
  const registry = new SessionRegistry();
  registry.admit("CA-mask01", "+84900000731", 5);
  registry.recordEvent(started("CA-mask01", "+84900000731"));
  const snap = registry.snapshot();
  // Display stays masked; the full number is kept only so the
  // number owner can copy it in Calls (broadcast is owner-filtered).
  assert.equal(snap[0].maskedFrom, "+84•••••731");
  assert.equal(snap[0].from, "+84900000731");
  assert.equal(sessionCode("CA-mask01"), "MASK01");
});

test("multi-user: recent sessions trimmed to 20, live ones kept", () => {
  const registry = new SessionRegistry(10, 20);
  for (let i = 0; i < 25; i++) {
    registry.admit(`CA-t${i}`, `+100000000${String(i).padStart(2, "0")}`, 100);
    registry.recordEvent({ kind: "call_ended", callSid: `CA-t${i}`, reason: "done" });
  }
  assert.ok(registry.list().length <= 20);
  assert.equal(registry.get("CA-t0"), undefined);
  assert.ok(registry.get("CA-t24"));
});

test("multi-user: registry survives JSON round-trip (DO hibernation)", () => {
  const registry = new SessionRegistry();
  registry.admit("CA-keep01", "+84900000731", 5);
  registry.recordEvent({
    kind: "transcript",
    callSid: "CA-keep01",
    speaker: "agent",
    text: "hello",
  });
  const restored = SessionRegistry.fromJSON(
    JSON.parse(JSON.stringify(registry.toJSON())),
  );
  assert.equal(restored.liveCount(), 1);
  assert.match(JSON.stringify(restored.get("CA-keep01")?.events), /hello/);
});

test("anti-spam: 6 calls in 5 minutes triggers spam_cooldown", () => {
  const r = new SessionRegistry(10, 50);
  const now = Date.now();
  for (let i = 0; i < 6; i++) {
    const res = r.admit(`CAspam${i}`, "+84900000001", 20, now + i * 1000);
    assert.equal(res.allowed, true);
    r.recordEvent({ kind: "call_ended", callSid: `CAspam${i}`, reason: "done" } as DashboardEvent, now + i * 1000 + 500);
  }
  const blocked = r.admit("CAspam6", "+84900000001", 20, now + 7000);
  assert.deepEqual(blocked, { allowed: false, reason: "spam_cooldown" });
  // priority callers bypass the burst guard
  const vip = r.admit("CAspam7", "+84900000001", 20, now + 8000, 240000,
    { priorityList: ["+84900000001"] });
  assert.equal(vip.allowed, true);
  // a different caller is unaffected
  const other = r.admit("CAspam8", "+84900000002", 20, now + 9000);
  assert.equal(other.allowed, true);
});
