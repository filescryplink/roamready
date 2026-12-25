import assert from "node:assert/strict";
import { test } from "node:test";
import {
  WHATSAPP_SUMMARY_GENERATING_REASON,
  WHATSAPP_SUMMARY_MAX_PENDING_GLOBAL,
  WHATSAPP_SUMMARY_MAX_PENDING_PER_SUB,
  pruneWhatsAppCallSummaryStore,
  emptyWhatsAppCallSummaryStore,
  type WhatsAppCallSummaryRecord,
} from "../src/whatsapp-call-summary";
import {
  WHATSAPP_SUMMARY_LEGACY_KEY,
  WHATSAPP_SUMMARY_MAX_CONSECUTIVE_FAILURES,
  WHATSAPP_SUMMARY_META_KEY,
  WHATSAPP_SUMMARY_RECORD_PREFIX,
  WHATSAPP_SUMMARY_STOPPED_REASON,
  WhatsAppSummaryQueue,
  whatsappSummaryDeliveryModeFor,
  type WhatsAppSummaryQueueStorage,
} from "../src/whatsapp-summary-queue";

class FakeStorage implements WhatsAppSummaryQueueStorage {
  data = new Map<string, unknown>();
  putCalls = 0;
  maxEntriesPerPut = 0;
  maxValueBytes = 0;

  async get(key: string): Promise<unknown> {
    return this.data.get(key);
  }

  async put(
    keyOrEntries: string | Record<string, unknown>,
    value?: unknown,
  ): Promise<void> {
    this.putCalls += 1;
    const entries = typeof keyOrEntries === "string"
      ? { [keyOrEntries]: value }
      : keyOrEntries;
    this.maxEntriesPerPut = Math.max(
      this.maxEntriesPerPut, Object.keys(entries).length);
    for (const [key, entry] of Object.entries(entries)) {
      this.maxValueBytes = Math.max(
        this.maxValueBytes, JSON.stringify(entry).length);
      this.data.set(key, JSON.parse(JSON.stringify(entry)));
    }
  }

  async delete(keyOrKeys: string | string[]): Promise<boolean> {
    for (const key of Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys]) {
      this.data.delete(key);
    }
    return true;
  }

  async list(options: { prefix: string }): Promise<Map<string, unknown>> {
    return new Map([...this.data.entries()]
      .filter(([key]) => key.startsWith(options.prefix)));
  }

  recordKeys(): string[] {
    return [...this.data.keys()]
      .filter((key) => key.startsWith(WHATSAPP_SUMMARY_RECORD_PREFIX));
  }
}

const T0 = 1_800_000_000_000;
let seq = 0;
function record(
  overrides: Partial<WhatsAppCallSummaryRecord> = {},
): WhatsAppCallSummaryRecord {
  seq += 1;
  const now = overrides.createdAt ?? T0 + seq;
  return {
    callSid: `CA${seq.toString().padStart(6, "0")}`,
    direction: "inbound",
    sub: "owner",
    phone: "84900000001",
    status: "pending",
    lang: "en",
    body: "summary",
    contentVariables: { "1": "x", "2": "y", "3": "z", "4": "summary" },
    attempts: 0,
    createdAt: now,
    updatedAt: now,
    nextAttemptAt: null,
    sentAt: null,
    messageSid: "",
    lastError: "",
    reason: "",
    outboundSnapshot: null,
    inboundSnapshot: null,
    claimToken: "",
    ...overrides,
  };
}

function generatingRecord(
  overrides: Partial<WhatsAppCallSummaryRecord> = {},
): WhatsAppCallSummaryRecord {
  const base = record(overrides);
  return {
    ...base,
    body: "",
    contentVariables: {},
    reason: WHATSAPP_SUMMARY_GENERATING_REASON,
    inboundSnapshot: {
      callSid: base.callSid,
      from: "+14155550100",
      maskedFrom: "+1•••••0100",
      calledNumber: "+17473468686",
      startedAt: base.createdAt,
      endedAt: base.createdAt + 60_000,
      endReason: "",
      forwardedReason: "",
      events: [{
        kind: "transcript", speaker: "Customer",
        text: "I need a quote please", partial: false,
      }],
    },
  };
}

const delay = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

function makeQueue(
  storage: FakeStorage,
  hooks: Partial<ConstructorParameters<typeof WhatsAppSummaryQueue>[1]> = {},
  nowRef = { now: T0 + 100_000 },
) {
  return new WhatsAppSummaryQueue(storage, {
    generate: async (r) => ({
      action: "ready" as const,
      body: `summary ${r.callSid}`,
      contentVariables: { "1": "x", "2": "y", "3": "z", "4": "summary" },
    }),
    deliveryContexts: async (records, meta) => new Map(records.map((r) => [
      r.callSid,
      {
        linked: true,
        senderConfigured: true,
        mode: whatsappSummaryDeliveryModeFor(
          r, meta, undefined, nowRef.now),
      },
    ])),
    send: async (r) => ({ ok: true as const, sid: `SM${r.callSid}`, status: "queued" }),
    now: () => nowRef.now,
    random: () => 0,
    ...hooks,
  });
}

test("migration: legacy single-key store becomes per-record keys, pending kept", async () => {
  const storage = new FakeStorage();
  const byCallSid: Record<string, WhatsAppCallSummaryRecord> = {};
  for (let i = 0; i < 250; i += 1) {
    const r = record({
      callSid: `CAlegacy${i}`,
      status: i < 20 ? "pending" : "sent",
      createdAt: T0 + i,
      updatedAt: T0 + i,
    });
    byCallSid[r.callSid] = r;
  }
  storage.data.set(WHATSAPP_SUMMARY_LEGACY_KEY, {
    byCallSid,
    enabledBySub: { owner: false },
    lastInboundByPhone: { "84900000001": T0 + 99_000 },
  });
  const queue = makeQueue(storage);
  const { store, meta } = await queue.ensureLoaded();
  assert.equal(Object.keys(store.byCallSid).length, 250);
  assert.equal(storage.recordKeys().length, 250);
  assert.ok(storage.data.has(WHATSAPP_SUMMARY_META_KEY));
  assert.equal(storage.data.has(WHATSAPP_SUMMARY_LEGACY_KEY), false);
  assert.equal(meta.enabledBySub.owner, false);
  assert.equal(meta.lastInboundByPhone["84900000001"], T0 + 99_000);
  assert.equal(
    Object.values(store.byCallSid)
      .filter((r) => r.status === "pending").length, 20);
  // Dedupe survives migration.
  const dupe = await queue.claim(record({ callSid: "CAlegacy0" }));
  assert.equal(dupe.claimed, false);
});

test("load: 100 accounts x 10 summaries drain with bounded concurrency, no duplicates", async () => {
  const storage = new FakeStorage();
  const nowRef = { now: T0 + 100_000 };
  let llmActive = 0;
  let llmMax = 0;
  let sendActive = 0;
  let sendMax = 0;
  const sent = new Map<string, number>();
  const queue = makeQueue(storage, {
    generate: async (r) => {
      llmActive += 1;
      llmMax = Math.max(llmMax, llmActive);
      await delay(2);
      llmActive -= 1;
      return {
        action: "ready" as const,
        body: `summary ${r.callSid}`,
        contentVariables: { "1": "x", "2": "y", "3": "z", "4": "summary" },
      };
    },
    deliveryContexts: async (records) => new Map(records.map((r) => [
      r.callSid,
      { linked: true, senderConfigured: true, mode: "freeform" as const },
    ])),
    send: async (r) => {
      sendActive += 1;
      sendMax = Math.max(sendMax, sendActive);
      await delay(1);
      sendActive -= 1;
      sent.set(r.callSid, (sent.get(r.callSid) ?? 0) + 1);
      return { ok: true as const, sid: `SM${r.callSid}`, status: "queued" };
    },
  }, nowRef);

  const started = Date.now();
  for (let account = 0; account < 100; account += 1) {
    for (let i = 0; i < 10; i += 1) {
      const claimed = await queue.claim(generatingRecord({
        callSid: `CAload-${account}-${i}`,
        sub: `account-${account}`,
        phone: `8490000${String(account).padStart(4, "0")}`,
        createdAt: nowRef.now + account * 10 + i,
      }));
      assert.equal(claimed.claimed, true);
      assert.equal(claimed.reason, WHATSAPP_SUMMARY_GENERATING_REASON);
    }
  }
  const stats = await queue.processDue();
  const elapsedMs = Date.now() - started;
  assert.equal(sent.size, 1000);
  assert.ok([...sent.values()].every((count) => count === 1));
  assert.equal(stats.sent, 1000);
  assert.equal(stats.generated, 1000);
  assert.equal(stats.queueDepth, 0);
  assert.ok(llmMax > 1 && llmMax <= 12, `llmMax=${llmMax}`);
  assert.ok(sendMax > 1 && sendMax <= 16, `sendMax=${sendMax}`);
  assert.equal(storage.recordKeys().length, 1000);
  assert.ok(storage.maxEntriesPerPut <= 100);
  assert.ok(storage.maxValueBytes < 50_000,
    `maxValueBytes=${storage.maxValueBytes}`);
  assert.ok(elapsedMs < 15_000, `elapsedMs=${elapsedMs}`);
});

test("fairness: one bursting account does not starve other accounts", async () => {
  const storage = new FakeStorage();
  const startOrder: string[] = [];
  const queue = makeQueue(storage, {
    deliveryContexts: async (records) => new Map(records.map((r) => [
      r.callSid,
      { linked: true, senderConfigured: true, mode: "freeform" as const },
    ])),
    send: async (r) => {
      startOrder.push(r.sub);
      await delay(1);
      return { ok: true as const, sid: `SM${r.callSid}`, status: "queued" };
    },
  });
  for (let i = 0; i < 250; i += 1) {
    await queue.claim(record({
      callSid: `CAfair-a-${i}`, sub: "burst", createdAt: T0 + i,
    }));
  }
  for (const sub of ["small-b", "small-c"]) {
    for (let i = 0; i < 10; i += 1) {
      await queue.claim(record({
        callSid: `CAfair-${sub}-${i}`, sub, createdAt: T0 + 1_000 + i,
      }));
    }
  }
  const stats = await queue.processDue();
  assert.equal(stats.sent, 270);
  const first30 = startOrder.slice(0, 30);
  assert.equal(first30.filter((s) => s === "small-b").length, 10);
  assert.equal(first30.filter((s) => s === "small-c").length, 10);
  assert.equal(first30.filter((s) => s === "burst").length, 10);
});

test("one slow LLM generation does not block other summaries", async () => {
  const storage = new FakeStorage();
  let releaseSlow!: () => void;
  const slowGate = new Promise<void>((resolve) => { releaseSlow = resolve; });
  const sent: string[] = [];
  const queue = makeQueue(storage, {
    generate: async (r) => {
      if (r.callSid === "CAslow") await slowGate;
      return {
        action: "ready" as const,
        body: `summary ${r.callSid}`,
        contentVariables: { "1": "x", "2": "y", "3": "z", "4": "summary" },
      };
    },
    deliveryContexts: async (records) => new Map(records.map((r) => [
      r.callSid,
      { linked: true, senderConfigured: true, mode: "freeform" as const },
    ])),
    send: async (r) => {
      sent.push(r.callSid);
      return { ok: true as const, sid: `SM${r.callSid}`, status: "queued" };
    },
  });
  await queue.claim(generatingRecord({ callSid: "CAslow", createdAt: T0 }));
  for (let i = 0; i < 20; i += 1) {
    await queue.claim(generatingRecord({
      callSid: `CAfast-${i}`, sub: `fast-${i}`, createdAt: T0 + 10 + i,
    }));
  }
  const processing = queue.processDue();
  for (let i = 0; i < 100 && sent.length < 20; i += 1) await delay(5);
  assert.equal(sent.length, 20);
  assert.equal(sent.includes("CAslow"), false);
  releaseSlow();
  const stats = await processing;
  assert.equal(stats.sent, 21);
});

test("Twilio 429 pauses the sender queue without losing or duplicating summaries", async () => {
  const storage = new FakeStorage();
  const nowRef = { now: T0 + 100_000 };
  let firstSend = true;
  const successes = new Map<string, number>();
  const queue = makeQueue(storage, {
    deliveryContexts: async (records) => new Map(records.map((r) => [
      r.callSid,
      { linked: true, senderConfigured: true, mode: "freeform" as const },
    ])),
    send: async (r) => {
      if (firstSend) {
        firstSend = false;
        return {
          ok: false as const,
          error: "Too Many Requests",
          twilioCode: 20429,
        };
      }
      await delay(10);
      successes.set(r.callSid, (successes.get(r.callSid) ?? 0) + 1);
      return { ok: true as const, sid: `SM${r.callSid}`, status: "queued" };
    },
  }, nowRef);
  for (let i = 0; i < 60; i += 1) {
    await queue.claim(record({
      callSid: `CArate-${i}`, sub: `rate-${i}`, createdAt: nowRef.now + i,
    }));
  }
  const first = await queue.processDue();
  assert.equal(first.rateLimited, 1);
  assert.ok(first.queueDepth > 0);
  const { store, meta } = await queue.ensureLoaded();
  assert.ok(meta.senderPauseUntil > nowRef.now);
  assert.equal(
    Object.values(store.byCallSid)
      .filter((r) => r.status === "skipped").length, 0);

  nowRef.now = meta.senderPauseUntil + 31_000;
  const second = await queue.processDue();
  assert.equal(second.queueDepth, 0);
  assert.equal(successes.size, 60);
  assert.ok([...successes.values()].every((count) => count === 1));
});

test("opt-out during generation cancels delivery; sending lease recovers", async () => {
  const storage = new FakeStorage();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let sends = 0;
  const queue = makeQueue(storage, {
    generate: async (r) => {
      await gate;
      return {
        action: "ready" as const,
        body: `summary ${r.callSid}`,
        contentVariables: { "1": "x", "2": "y", "3": "z", "4": "summary" },
      };
    },
    deliveryContexts: async (records) => new Map(records.map((r) => [
      r.callSid,
      { linked: true, senderConfigured: true, mode: "freeform" as const },
    ])),
    send: async (r) => {
      sends += 1;
      return { ok: true as const, sid: `SM${r.callSid}`, status: "queued" };
    },
  });
  await queue.claim(generatingRecord({ callSid: "CAoptout" }));
  const processing = queue.processDue();
  await delay(10);
  await queue.setEnabled("owner", false);
  release();
  await processing;
  assert.equal(sends, 0);
  assert.equal((await queue.getRecord("CAoptout"))?.status, "skipped");
  assert.equal((await queue.getRecord("CAoptout"))?.reason, "opted_out");

  const leaseStorage = new FakeStorage();
  const nowRef = { now: T0 + 100_000 };
  const leaseQueue = makeQueue(leaseStorage, {
    deliveryContexts: async (records) => new Map(records.map((r) => [
      r.callSid,
      { linked: true, senderConfigured: true, mode: "freeform" as const },
    ])),
  }, nowRef);
  await leaseQueue.claim(record({
    callSid: "CAlease",
    status: "sending",
    claimToken: "stale-token",
    createdAt: nowRef.now - 10 * 60_000,
    updatedAt: nowRef.now - 10 * 60_000,
  }));
  const stats = await leaseQueue.processDue();
  assert.equal(stats.sent, 1);
  assert.equal((await leaseQueue.getRecord("CAlease"))?.status, "sent");
});

test("blocked_window queues, then flushes when the owner messages again", async () => {
  const storage = new FakeStorage();
  const nowRef = { now: T0 + 100_000 };
  const queue = makeQueue(storage, {}, nowRef);
  await queue.claim(record({ callSid: "CAblocked", createdAt: nowRef.now }));
  const first = await queue.processDue();
  assert.equal(first.blocked, 1);
  assert.equal((await queue.getRecord("CAblocked"))?.status, "blocked_window");

  await queue.recordInbound("84900000001", nowRef.now);
  const second = await queue.processDue("owner");
  assert.equal(second.sent, 1);
  assert.equal((await queue.getRecord("CAblocked"))?.status, "sent");
});

test("prune never deletes active records; abuse caps are high and explicit", async () => {
  const store = emptyWhatsAppCallSummaryStore();
  const now = T0 + 100_000;
  for (let i = 0; i < 2500; i += 1) {
    const r = record({
      callSid: `CAterminal-${i}`, status: "sent",
      createdAt: now - 1000 + i, updatedAt: now - 1000 + i,
    });
    store.byCallSid[r.callSid] = r;
  }
  for (let i = 0; i < 100; i += 1) {
    const r = record({
      callSid: `CAactive-${i}`, status: "pending",
      createdAt: now - 500 + i, updatedAt: now - 500 + i,
    });
    store.byCallSid[r.callSid] = r;
  }
  const result = pruneWhatsAppCallSummaryStore(store, now);
  assert.equal(result.deletedCallSids.length, 500);
  assert.equal(
    Object.values(store.byCallSid)
      .filter((r) => r.status === "pending").length, 100);
  assert.equal(WHATSAPP_SUMMARY_MAX_PENDING_PER_SUB, 500);
  assert.equal(WHATSAPP_SUMMARY_MAX_PENDING_GLOBAL, 10_000);

  const storage = new FakeStorage();
  const queue = makeQueue(storage);
  const claims = await Promise.all(Array.from({ length: 50 }, () =>
    queue.claim(record({ callSid: "CAduplicate" }))));
  assert.equal(claims.filter((c) => c.claimed).length, 1);
});

test("delivery status: undelivered requeues, delivered confirms", async () => {
  const storage = new FakeStorage();
  const queue = makeQueue(storage);
  await queue.claim(record({
    callSid: "CAdelivery1", status: "sent", messageSid: "SMdelivery1",
    body: "summary", sentAt: T0,
  }));
  assert.equal(
    await queue.applyDeliveryStatus("SMdelivery1", "undelivered", "63016"),
    "requeued");
  const after = await queue.getRecord("CAdelivery1");
  assert.equal(after?.status, "pending");
  assert.equal(after?.reason, "delivery_undelivered");
  assert.equal(after?.messageSid, "");
  assert.ok((after?.nextAttemptAt ?? 0) > T0);
  // second callback for same sid is ignored (already requeued)
  assert.equal(
    await queue.applyDeliveryStatus("SMdelivery1", "undelivered"),
    "ignored");
  await queue.claim(record({
    callSid: "CAdelivery2", status: "sent", messageSid: "SMdelivery2",
    body: "summary", sentAt: T0,
  }));
  assert.equal(
    await queue.applyDeliveryStatus("SMdelivery2", "read"), "delivered");
  assert.equal((await queue.getRecord("CAdelivery2"))?.reason, "read");
});

test("3 consecutive send failures stop WhatsApp delivery for that user only; inbound message resumes", async () => {
  const storage = new FakeStorage();
  const nowRef = { now: T0 + 100_000 };
  let ownerSendOk = false;
  const sends: string[] = [];
  const queue = makeQueue(storage, {
    deliveryContexts: async (records) => new Map(records.map((r) => [
      r.callSid,
      {
        linked: true, senderConfigured: true,
        mode: "freeform" as const, confirmDelivery: true,
      },
    ])),
    send: async (r) => {
      sends.push(r.callSid);
      if (r.sub === "owner" && !ownerSendOk) {
        return { ok: false as const, error: "Twilio send failed" };
      }
      return { ok: true as const, sid: `SM${r.callSid}`, status: "queued" };
    },
  }, nowRef);
  await queue.claim(record({ callSid: "CAstop1", createdAt: nowRef.now }));
  await queue.claim(record({
    callSid: "CAqueued", createdAt: nowRef.now,
    nextAttemptAt: nowRef.now + 60 * 60_000,
  }));
  await queue.claim(record({
    callSid: "CAother", sub: "other", phone: "84900000002",
    createdAt: nowRef.now,
  }));

  await queue.processDue();
  assert.equal((await queue.getRecord("CAother"))?.status, "sent");
  assert.equal((await queue.deliveryState("owner")).consecutiveFailures, 1);
  assert.equal((await queue.deliveryState("owner")).stopped, false);

  nowRef.now += 61_000;
  await queue.processDue();
  assert.equal((await queue.deliveryState("owner")).consecutiveFailures, 2);

  nowRef.now += 5 * 60_000 + 1000;
  await queue.processDue();
  const stopped = await queue.deliveryState("owner");
  assert.equal(stopped.consecutiveFailures,
    WHATSAPP_SUMMARY_MAX_CONSECUTIVE_FAILURES);
  assert.equal(stopped.stopped, true);
  assert.equal((await queue.getRecord("CAstop1"))?.status, "skipped");
  assert.equal((await queue.getRecord("CAstop1"))?.reason,
    WHATSAPP_SUMMARY_STOPPED_REASON);
  // Queued summaries for the stopped user are canceled, not sent.
  assert.equal((await queue.getRecord("CAqueued"))?.status, "skipped");
  assert.equal((await queue.getRecord("CAqueued"))?.reason,
    WHATSAPP_SUMMARY_STOPPED_REASON);

  // New summaries are not even queued while stopped.
  const sendsBefore = sends.length;
  const claim = await queue.claim(record({
    callSid: "CAstop2", createdAt: nowRef.now,
  }));
  assert.equal(claim.reason, WHATSAPP_SUMMARY_STOPPED_REASON);
  assert.equal((await queue.getRecord("CAstop2"))?.status, "skipped");
  await queue.processDue();
  assert.equal(sends.length, sendsBefore);

  // The user messaging RoamReady on WhatsApp resumes delivery.
  await queue.recordInbound("84900000001", nowRef.now);
  assert.equal((await queue.deliveryState("owner")).stopped, false);
  assert.equal((await queue.deliveryState("owner")).consecutiveFailures, 0);
  ownerSendOk = true;
  await queue.claim(record({ callSid: "CAstop3", createdAt: nowRef.now }));
  const stats = await queue.processDue();
  assert.equal(stats.sent, 1);
  assert.equal((await queue.getRecord("CAstop3"))?.status, "sent");
});

test("undelivered callbacks count toward the stop; delivered resets the streak", async () => {
  const storage = new FakeStorage();
  const queue = makeQueue(storage);
  const sentRecord = async (n: number) => {
    await queue.claim(record({
      callSid: `CAu${n}`, status: "sent", messageSid: `SMu${n}`,
      body: "summary", sentAt: T0,
    }));
  };
  await sentRecord(1);
  assert.equal(await queue.applyDeliveryStatus("SMu1", "undelivered"),
    "requeued");
  await sentRecord(2);
  assert.equal(await queue.applyDeliveryStatus("SMu2", "failed"),
    "requeued");
  assert.equal((await queue.deliveryState("owner")).consecutiveFailures, 2);

  await sentRecord(3);
  assert.equal(await queue.applyDeliveryStatus("SMu3", "delivered"),
    "delivered");
  assert.equal((await queue.deliveryState("owner")).consecutiveFailures, 0);

  await sentRecord(4);
  assert.equal(await queue.applyDeliveryStatus("SMu4", "undelivered"),
    "requeued");
  await sentRecord(5);
  assert.equal(await queue.applyDeliveryStatus("SMu5", "undelivered"),
    "requeued");
  await sentRecord(6);
  assert.equal(await queue.applyDeliveryStatus("SMu6", "undelivered"),
    "stopped");
  assert.equal((await queue.deliveryState("owner")).stopped, true);
  assert.equal((await queue.getRecord("CAu6"))?.status, "skipped");
  assert.equal((await queue.getRecord("CAu6"))?.reason,
    WHATSAPP_SUMMARY_STOPPED_REASON);

  // Turning summaries back on clears the stop.
  await queue.setEnabled("owner", true);
  assert.equal((await queue.deliveryState("owner")).stopped, false);
});

test("unlink cancels queued summaries so nothing is sent to that user", async () => {
  const storage = new FakeStorage();
  let sends = 0;
  const queue = makeQueue(storage, {
    deliveryContexts: async (records) => new Map(records.map((r) => [
      r.callSid,
      { linked: true, senderConfigured: true, mode: "freeform" as const },
    ])),
    send: async (r) => {
      sends += 1;
      return { ok: true as const, sid: `SM${r.callSid}`, status: "queued" };
    },
  });
  await queue.claim(record({ callSid: "CAunlink1" }));
  await queue.claim(record({ callSid: "CAunlink2" }));
  assert.equal(await queue.cancelForSub("owner", "whatsapp_unlinked"), 2);
  assert.equal((await queue.getRecord("CAunlink1"))?.reason,
    "whatsapp_unlinked");
  const stats = await queue.processDue();
  assert.equal(stats.sent, 0);
  assert.equal(sends, 0);
});
