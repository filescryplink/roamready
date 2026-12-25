import {
  WHATSAPP_SUMMARY_AWAITING_REASON,
  WHATSAPP_SUMMARY_BATCH_SIZE,
  WHATSAPP_SUMMARY_GENERATING_REASON,
  WHATSAPP_SUMMARY_GENERATION_LEASE_MS,
  WHATSAPP_SUMMARY_LLM_CONCURRENCY,
  WHATSAPP_SUMMARY_MAX_PENDING_GLOBAL,
  WHATSAPP_SUMMARY_MAX_PENDING_PER_SUB,
  WHATSAPP_SUMMARY_SEND_CONCURRENCY,
  cancelPendingWhatsAppSummaries,
  classifyWhatsAppDeliveryError,
  emptyWhatsAppCallSummaryStore,
  fairSelectWhatsAppSummaries,
  globalPendingSummaryCount,
  isActiveWhatsAppSummary,
  mapWithConcurrency,
  mergeOutboundSummarySnapshot,
  nextSummaryRetryAt,
  nextTemplateRetryAt,
  outboundFinalSignalsComplete,
  parseWhatsAppCallSummaryRecord,
  parseWhatsAppCallSummaryStore,
  pendingSummaryCount,
  pruneWhatsAppCallSummaryStore,
  validWhatsAppContentSid,
  whatsappDeliveryMode,
  whatsappSummaryBacklogStats,
  whatsappWindowOpen,
  type OutboundSummarySnapshot,
  type WhatsAppCallSummaryRecord,
  type WhatsAppCallSummaryStore,
  type WhatsAppDeliveryMode,
} from "./whatsapp-call-summary";
import { normalizePhone } from "./whatsapp-link";

/**
 * Durable, bounded-parallel WhatsApp summary queue.
 *
 * Storage is one Durable Object key per record plus one meta key,
 * so a transition rewrites only the records it touched instead of
 * the whole queue. The in-memory cache is write-through; the short
 * state mutex covers claim/transition bookkeeping only. LLM
 * generation and Twilio sends run outside that mutex with bounded
 * concurrency, so one slow call summary cannot block the rest.
 */

export const WHATSAPP_SUMMARY_RECORD_PREFIX = "whatsappSummaryV2:record:";
export const WHATSAPP_SUMMARY_META_KEY = "whatsappSummaryV2:meta";
export const WHATSAPP_SUMMARY_LEGACY_KEY = "whatsappCallSummariesV1";
/** Lee 21/12/2026: stop sending WhatsApp summaries to a user
 * after this many consecutive delivery failures (send API errors
 * and Twilio undelivered/failed callbacks each count once;
 * global rate limits do not). Sending resumes when the user
 * messages RoamReady on WhatsApp, reconnects WhatsApp, turns
 * summaries back on, or a summary is confirmed delivered/read. */
export const WHATSAPP_SUMMARY_MAX_CONSECUTIVE_FAILURES = 3;
export const WHATSAPP_SUMMARY_STOPPED_REASON =
  "whatsapp_delivery_stopped_3_failures";

export interface WhatsAppSummaryQueueStorage {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  put(entries: Record<string, unknown>): Promise<void>;
  delete(key: string): Promise<unknown>;
  delete(keys: string[]): Promise<unknown>;
  list(options: { prefix: string }): Promise<Map<string, unknown>>;
}

export interface WhatsAppDeliveryFailureState {
  count: number;
  phone: string;
  stoppedAt: number;
  lastError: string;
}

export interface WhatsAppSummaryQueueMeta {
  enabledBySub: Record<string, boolean>;
  lastInboundByPhone: Record<string, number>;
  deliveryFailuresBySub: Record<string, WhatsAppDeliveryFailureState>;
  senderPauseUntil: number;
  senderPauseLevel: number;
  lastBacklogAlertAt: number;
  migratedAt: number;
}

export type WhatsAppSummaryGenerationResult =
  | { action: "ready"; body: string; contentVariables: Record<string, string> }
  | { action: "wait"; reason: string; nextAttemptAt: number }
  | { action: "skip"; reason: string };

export interface WhatsAppSummaryDeliveryContext {
  linked: boolean;
  senderConfigured: boolean;
  mode: WhatsAppDeliveryMode;
  /** True when Twilio delivery-status callbacks are configured:
   * an accepted send is not yet a success (it may still come
   * back undelivered), so the failure streak only resets on a
   * delivered/read callback. Without callbacks, acceptance is
   * the best success signal available and resets the streak. */
  confirmDelivery?: boolean;
}

export type WhatsAppSummarySendResult =
  | { ok: true; sid: string; status: string }
  | {
      ok: false;
      error: string;
      twilioCode?: number;
      notConfigured?: boolean;
    };

export interface WhatsAppSummaryQueueHooks<GenerationContext = unknown> {
  prepareGeneration?: (
    records: WhatsAppCallSummaryRecord[],
  ) => Promise<GenerationContext>;
  generate: (
    record: WhatsAppCallSummaryRecord,
    context: GenerationContext,
  ) => Promise<WhatsAppSummaryGenerationResult>;
  deliveryContexts: (
    records: WhatsAppCallSummaryRecord[],
    meta: WhatsAppSummaryQueueMeta,
  ) => Promise<Map<string, WhatsAppSummaryDeliveryContext>>;
  send: (
    record: WhatsAppCallSummaryRecord,
    mode: WhatsAppDeliveryMode,
  ) => Promise<WhatsAppSummarySendResult>;
  log?: (level: "info" | "error", message: string) => void;
  scheduleWake?: (at: number | null) => Promise<void> | void;
  now?: () => number;
  random?: () => number;
}

export interface WhatsAppSummaryProcessStats {
  processed: number;
  generated: number;
  sent: number;
  failed: number;
  blocked: number;
  skipped: number;
  rateLimited: number;
  queueDepth: number;
  oldestPendingAgeMs: number;
  batches: number;
}

function emptyMeta(): WhatsAppSummaryQueueMeta {
  return {
    enabledBySub: {},
    lastInboundByPhone: {},
    deliveryFailuresBySub: {},
    senderPauseUntil: 0,
    senderPauseLevel: 0,
    lastBacklogAlertAt: 0,
    migratedAt: 0,
  };
}

function parseMeta(raw: unknown): WhatsAppSummaryQueueMeta | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  const meta = emptyMeta();
  if (data.enabledBySub && typeof data.enabledBySub === "object") {
    for (const [sub, value] of Object.entries(
      data.enabledBySub as Record<string, unknown>,
    )) {
      if (sub && typeof value === "boolean") meta.enabledBySub[sub] = value;
    }
  }
  if (data.lastInboundByPhone &&
      typeof data.lastInboundByPhone === "object") {
    for (const [phone, value] of Object.entries(
      data.lastInboundByPhone as Record<string, unknown>,
    )) {
      const digits = normalizePhone(phone);
      if (digits && Number.isFinite(value) && Number(value) > 0) {
        meta.lastInboundByPhone[digits] = Number(value);
      }
    }
  }
  if (data.deliveryFailuresBySub &&
      typeof data.deliveryFailuresBySub === "object") {
    for (const [sub, value] of Object.entries(
      data.deliveryFailuresBySub as Record<string, unknown>,
    )) {
      if (!sub || !value || typeof value !== "object") continue;
      const entry = value as Record<string, unknown>;
      const count = Number.isFinite(entry.count)
        ? Math.max(0, Math.min(100, Math.floor(Number(entry.count)))) : 0;
      if (!count) continue;
      meta.deliveryFailuresBySub[sub] = {
        count,
        phone: normalizePhone(
          typeof entry.phone === "string" ? entry.phone : ""),
        stoppedAt: Number.isFinite(entry.stoppedAt)
          ? Number(entry.stoppedAt) : 0,
        lastError: typeof entry.lastError === "string"
          ? entry.lastError.slice(0, 300) : "",
      };
    }
  }
  meta.senderPauseUntil = Number.isFinite(data.senderPauseUntil)
    ? Number(data.senderPauseUntil) : 0;
  meta.senderPauseLevel = Number.isFinite(data.senderPauseLevel)
    ? Math.max(0, Math.min(10, Math.floor(Number(data.senderPauseLevel)))) : 0;
  meta.lastBacklogAlertAt = Number.isFinite(data.lastBacklogAlertAt)
    ? Number(data.lastBacklogAlertAt) : 0;
  meta.migratedAt = Number.isFinite(data.migratedAt)
    ? Number(data.migratedAt) : 0;
  return meta;
}

function recordKey(callSid: string): string {
  return WHATSAPP_SUMMARY_RECORD_PREFIX + encodeURIComponent(callSid);
}

function cloneRecord(
  record: WhatsAppCallSummaryRecord,
): WhatsAppCallSummaryRecord {
  return JSON.parse(JSON.stringify(record)) as WhatsAppCallSummaryRecord;
}

class Semaphore {
  private active = 0;
  private waiters: Array<() => void> = [];
  constructor(private limit: number) {}
  async acquire(): Promise<void> {
    if (this.active < this.limit) { this.active += 1; return; }
    await new Promise<void>((resolve) => this.waiters.push(resolve));
    this.active += 1;
  }
  release(): void {
    this.active -= 1;
    this.waiters.shift()?.();
  }
}

export class WhatsAppSummaryQueue<GenerationContext = unknown> {
  private store: WhatsAppCallSummaryStore | null = null;
  private meta: WhatsAppSummaryQueueMeta | null = null;
  private loadPromise: Promise<void> | null = null;
  private stateChain: Promise<unknown> = Promise.resolve();
  private generating = new Set<string>();
  private processing: Promise<WhatsAppSummaryProcessStats> | null = null;
  private rerunRequested = false;
  private rerunOnlySub: string | null = null;
  private tokenCounter = 0;

  constructor(
    private storage: WhatsAppSummaryQueueStorage,
    private hooks: WhatsAppSummaryQueueHooks<GenerationContext>,
  ) {}

  private now(): number {
    return this.hooks.now?.() ?? Date.now();
  }

  private random(): number {
    return this.hooks.random?.() ?? Math.random();
  }

  private log(level: "info" | "error", message: string): void {
    try {
      this.hooks.log?.(level, message);
    } catch { /* logging never blocks delivery */ }
  }

  /** Short mutex: claim/transition bookkeeping only, never I/O waits. */
  private withStateLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.stateChain.then(fn, fn);
    this.stateChain = run.catch(() => undefined);
    return run;
  }

  async ensureLoaded(): Promise<{
    store: WhatsAppCallSummaryStore;
    meta: WhatsAppSummaryQueueMeta;
  }> {
    if (this.store && this.meta) {
      return { store: this.store, meta: this.meta };
    }
    if (!this.loadPromise) {
      this.loadPromise = this.load().catch((err) => {
        this.loadPromise = null;
        throw err;
      });
    }
    await this.loadPromise;
    return { store: this.store!, meta: this.meta! };
  }

  private async load(): Promise<void> {
    const meta = parseMeta(await this.storage.get(WHATSAPP_SUMMARY_META_KEY));
    if (meta) {
      const store = emptyWhatsAppCallSummaryStore();
      store.enabledBySub = meta.enabledBySub;
      store.lastInboundByPhone = meta.lastInboundByPhone;
      const entries = await this.storage.list({
        prefix: WHATSAPP_SUMMARY_RECORD_PREFIX,
      });
      for (const [key, value] of entries) {
        const hint = decodeURIComponent(
          key.slice(WHATSAPP_SUMMARY_RECORD_PREFIX.length));
        const record = parseWhatsAppCallSummaryRecord(value, hint);
        if (record) store.byCallSid[record.callSid] = record;
      }
      this.store = store;
      this.meta = meta;
      // A crash after writing meta but before deleting the legacy
      // key must not resurrect stale V1 state.
      await this.storage.delete(WHATSAPP_SUMMARY_LEGACY_KEY)
        .catch(() => undefined);
      await this.pruneAndPersist();
      return;
    }

    // First V2 load: migrate the legacy single-key store. Records
    // are written first and meta last as the commit marker; a crash
    // before meta simply re-runs this idempotent migration.
    const legacy = parseWhatsAppCallSummaryStore(
      await this.storage.get(WHATSAPP_SUMMARY_LEGACY_KEY));
    const migratedMeta = emptyMeta();
    migratedMeta.enabledBySub = legacy.enabledBySub;
    migratedMeta.lastInboundByPhone = legacy.lastInboundByPhone;
    migratedMeta.migratedAt = this.now();
    this.store = legacy;
    this.meta = migratedMeta;
    await this.persistRecords(Object.values(legacy.byCallSid));
    await this.persistMeta();
    await this.storage.delete(WHATSAPP_SUMMARY_LEGACY_KEY)
      .catch(() => undefined);
    await this.pruneAndPersist();
  }

  private async persistRecords(
    records: WhatsAppCallSummaryRecord[],
  ): Promise<void> {
    const unique = [...new Map(records.map((r) => [r.callSid, r])).values()];
    for (let i = 0; i < unique.length; i += 100) {
      const entries: Record<string, unknown> = {};
      for (const record of unique.slice(i, i + 100)) {
        entries[recordKey(record.callSid)] = cloneRecord(record);
      }
      if (Object.keys(entries).length) await this.storage.put(entries);
    }
  }

  private async deleteRecords(callSids: string[]): Promise<void> {
    for (let i = 0; i < callSids.length; i += 100) {
      await this.storage.delete(
        callSids.slice(i, i + 100).map(recordKey));
    }
  }

  private async persistMeta(): Promise<void> {
    if (!this.meta || !this.store) return;
    this.meta.enabledBySub = this.store.enabledBySub;
    this.meta.lastInboundByPhone = this.store.lastInboundByPhone;
    await this.storage.put(WHATSAPP_SUMMARY_META_KEY, {
      ...this.meta,
      enabledBySub: { ...this.meta.enabledBySub },
      lastInboundByPhone: { ...this.meta.lastInboundByPhone },
      deliveryFailuresBySub: Object.fromEntries(
        Object.entries(this.meta.deliveryFailuresBySub)
          .map(([sub, entry]) => [sub, { ...entry }])),
    });
  }

  private async pruneAndPersist(): Promise<void> {
    if (!this.store) return;
    const result = pruneWhatsAppCallSummaryStore(this.store, this.now());
    if (result.changed.length) await this.persistRecords(result.changed);
    if (result.deletedCallSids.length) {
      await this.deleteRecords(result.deletedCallSids);
    }
  }

  private async scheduleWake(): Promise<void> {
    if (!this.store || !this.meta || !this.hooks.scheduleWake) return;
    const now = this.now();
    const candidates: number[] = [];
    if (this.meta.senderPauseUntil > now) {
      candidates.push(this.meta.senderPauseUntil);
    }
    for (const record of Object.values(this.store.byCallSid)) {
      if (!isActiveWhatsAppSummary(record)) continue;
      if (record.nextAttemptAt) candidates.push(record.nextAttemptAt);
      else if (record.status === "pending" && record.body) {
        candidates.push(now + 1000);
      }
    }
    const next = candidates.length ? Math.min(...candidates) : null;
    await this.hooks.scheduleWake(next);
  }

  /** Consecutive-failure state for one account. A streak recorded
   * against a different WhatsApp number does not apply: linking a
   * new number starts fresh. */
  private failureState(
    sub: string, phone = "",
  ): WhatsAppDeliveryFailureState | null {
    if (!sub || !this.meta) return null;
    const entry = this.meta.deliveryFailuresBySub[sub];
    if (!entry) return null;
    if (phone && entry.phone && entry.phone !== normalizePhone(phone)) {
      return null;
    }
    return entry;
  }

  private deliveryStopped(sub: string, phone = ""): boolean {
    const entry = this.failureState(sub, phone);
    return Boolean(entry &&
      entry.count >= WHATSAPP_SUMMARY_MAX_CONSECUTIVE_FAILURES);
  }

  /** Count one consecutive delivery failure for this account.
   * Returns true when this failure reaches the stop limit, in
   * which case every other queued summary for the account is
   * canceled too. Caller persists records + meta. */
  private noteDeliveryFailure(
    record: WhatsAppCallSummaryRecord, error: string,
  ): { count: number; stopped: boolean; canceled: WhatsAppCallSummaryRecord[] } {
    const now = this.now();
    const previous = this.failureState(record.sub, record.phone);
    const count = (previous?.count ?? 0) + 1;
    const stopped = count >= WHATSAPP_SUMMARY_MAX_CONSECUTIVE_FAILURES;
    this.meta!.deliveryFailuresBySub[record.sub] = {
      count,
      phone: normalizePhone(record.phone),
      stoppedAt: stopped ? now : (previous?.stoppedAt ?? 0),
      lastError: error.slice(0, 300),
    };
    let canceled: WhatsAppCallSummaryRecord[] = [];
    if (stopped) {
      canceled = cancelPendingWhatsAppSummaries(
        this.store!, record.sub, now, WHATSAPP_SUMMARY_STOPPED_REASON)
        .filter((r) => r.callSid !== record.callSid);
      this.log("error",
        `WhatsApp summary delivery stopped for account ` +
        `${record.sub.slice(-6)} after ${count} consecutive ` +
        `failures; canceled ${canceled.length} queued ` +
        `summar${canceled.length === 1 ? "y" : "ies"}. ` +
        `Resumes when the user messages RoamReady on WhatsApp, ` +
        `reconnects, or turns summaries back on.`);
    }
    return { count, stopped, canceled };
  }

  private clearFailureState(sub: string): boolean {
    if (!sub || !this.meta?.deliveryFailuresBySub[sub]) return false;
    delete this.meta.deliveryFailuresBySub[sub];
    return true;
  }

  /** Public state for the dashboard popup. */
  async deliveryState(sub: string): Promise<{
    consecutiveFailures: number;
    stopped: boolean;
    stoppedAt: number;
  }> {
    await this.ensureLoaded();
    const entry = this.failureState(sub);
    return {
      consecutiveFailures: entry?.count ?? 0,
      stopped: this.deliveryStopped(sub),
      stoppedAt: entry?.stoppedAt ?? 0,
    };
  }

  /** Reset the failure streak (WhatsApp reconnected/unlinked). */
  async clearDeliveryFailures(sub: string): Promise<void> {
    await this.ensureLoaded();
    await this.withStateLock(async () => {
      if (this.clearFailureState(sub)) await this.persistMeta();
    });
  }

  /** Cancel every queued summary for an account (e.g. WhatsApp
   * unlinked: nothing may be sent to that user anymore). */
  async cancelForSub(sub: string, reason: string): Promise<number> {
    await this.ensureLoaded();
    return this.withStateLock(async () => {
      const canceled = cancelPendingWhatsAppSummaries(
        this.store!, sub, this.now(), reason);
      if (canceled.length) await this.persistRecords(canceled);
      await this.scheduleWake();
      return canceled.length;
    });
  }

  /**
   * Claim one CallSid. Duplicate triggers return the existing
   * record. Extreme abuse ceilings convert the new record to a
   * terminal skip; normal bursts (<=500/account, <=10k global)
   * always queue.
   */
  async claim(record: WhatsAppCallSummaryRecord): Promise<{
    claimed: boolean;
    existing: WhatsAppCallSummaryRecord | null;
    reason: string;
  }> {
    await this.ensureLoaded();
    return this.withStateLock(async () => {
      const store = this.store!;
      const existing = store.byCallSid[record.callSid] ?? null;
      if (existing) return { claimed: false, existing, reason: "duplicate" };
      if (isActiveWhatsAppSummary(record) && record.sub &&
          this.deliveryStopped(record.sub, record.phone)) {
        // 3 consecutive failures: do not even queue/generate a
        // summary for this user until they reconnect, message
        // RoamReady on WhatsApp, or turn summaries back on.
        record.status = "skipped";
        record.reason = WHATSAPP_SUMMARY_STOPPED_REASON;
        record.body = "";
        record.contentVariables = {};
        record.inboundSnapshot = null;
        record.outboundSnapshot = null;
        record.nextAttemptAt = null;
      } else if (isActiveWhatsAppSummary(record) && record.sub) {
        if (pendingSummaryCount(store, record.sub) >=
            WHATSAPP_SUMMARY_MAX_PENDING_PER_SUB) {
          record.status = "skipped";
          record.reason = "pending_cap_per_account";
          record.body = "";
          record.contentVariables = {};
          record.inboundSnapshot = null;
          record.outboundSnapshot = null;
          record.nextAttemptAt = null;
        } else if (globalPendingSummaryCount(store) >=
            WHATSAPP_SUMMARY_MAX_PENDING_GLOBAL) {
          record.status = "skipped";
          record.reason = "pending_cap_global";
          record.body = "";
          record.contentVariables = {};
          record.inboundSnapshot = null;
          record.outboundSnapshot = null;
          record.nextAttemptAt = null;
        }
      }
      store.byCallSid[record.callSid] = record;
      await this.persistRecords([record]);
      await this.scheduleWake();
      return {
        claimed: true,
        existing: null,
        reason: record.reason,
      };
    });
  }

  async getRecord(
    callSid: string,
  ): Promise<WhatsAppCallSummaryRecord | null> {
    const { store } = await this.ensureLoaded();
    return store.byCallSid[callSid] ?? null;
  }

  /** Twilio delivery status callback (Lee 21/12/2026): a summary
   * Twilio accepted but could not deliver (undelivered/failed,
   * e.g. Meta 24h window closed) returns to the queue instead of
   * staying falsely "sent"; delivered/read confirms delivery. */
  async applyDeliveryStatus(
    messageSid: string, status: string, errorCode = "",
  ): Promise<"requeued" | "delivered" | "stopped" | "ignored"> {
    if (!messageSid) return "ignored";
    await this.ensureLoaded();
    return this.withStateLock(async () => {
      const record = Object.values(this.store!.byCallSid)
        .find((r) => r.messageSid === messageSid);
      if (!record) return "ignored" as const;
      const now = this.now();
      if (status === "delivered" || status === "read") {
        // Confirmed delivery breaks the consecutive-failure streak.
        const cleared = this.clearFailureState(record.sub);
        if (record.status === "sent") {
          record.reason = status;
          record.updatedAt = now;
          await this.persistRecords([record]);
        }
        if (cleared) await this.persistMeta();
        return "delivered" as const;
      }
      if (status !== "undelivered" && status !== "failed") {
        return "ignored" as const;
      }
      if (record.status !== "sent") return "ignored" as const;
      record.attempts += 1;
      record.lastError = errorCode
        ? `Twilio delivery ${status} (${errorCode})`
        : `Twilio delivery ${status}`;
      record.sentAt = null;
      record.messageSid = "";
      record.updatedAt = now;
      const failure = this.noteDeliveryFailure(record, record.lastError);
      if (failure.stopped) {
        record.status = "skipped";
        record.reason = WHATSAPP_SUMMARY_STOPPED_REASON;
        record.body = "";
        record.contentVariables = {};
        record.inboundSnapshot = null;
        record.outboundSnapshot = null;
        record.nextAttemptAt = null;
        await this.persistRecords([record, ...failure.canceled]);
        await this.persistMeta();
        await this.scheduleWake();
        return "stopped" as const;
      }
      record.status = "pending";
      record.reason = `delivery_${status}`;
      // Retry soon; delivery-mode check will hold it as
      // blocked_window/template until the 24h window reopens.
      record.nextAttemptAt = now + 5 * 60_000;
      await this.persistRecords([record]);
      await this.persistMeta();
      this.log("error",
        `Summary ${record.callSid.slice(-6)} delivery ${status}; ` +
        `requeued (attempt ${record.attempts}, consecutive ` +
        `failures ${failure.count}/` +
        `${WHATSAPP_SUMMARY_MAX_CONSECUTIVE_FAILURES}).`);
      return "requeued" as const;
    });
  }

  /** Merge a second outbound final signal into a waiting claim. */
  async updateAwaitingOutbound(
    snapshot: OutboundSummarySnapshot,
  ): Promise<boolean> {
    await this.ensureLoaded();
    return this.withStateLock(async () => {
      const record = this.store!.byCallSid[snapshot.callSid];
      if (!record || record.direction !== "outbound" ||
          record.status !== "pending" ||
          record.reason !== WHATSAPP_SUMMARY_AWAITING_REASON ||
          !record.outboundSnapshot) {
        return false;
      }
      record.outboundSnapshot = mergeOutboundSummarySnapshot(
        record.outboundSnapshot, snapshot);
      record.updatedAt = this.now();
      if (outboundFinalSignalsComplete(record.outboundSnapshot)) {
        record.nextAttemptAt = this.now();
      }
      await this.persistRecords([record]);
      await this.scheduleWake();
      return true;
    });
  }

  async setEnabled(sub: string, enabled: boolean): Promise<number> {
    await this.ensureLoaded();
    return this.withStateLock(async () => {
      const store = this.store!;
      store.enabledBySub[sub] = enabled;
      // Turning summaries back on is the user asking to resume:
      // it also clears a 3-failure delivery stop.
      if (enabled) this.clearFailureState(sub);
      const canceled = enabled
        ? []
        : cancelPendingWhatsAppSummaries(store, sub, this.now());
      if (canceled.length) await this.persistRecords(canceled);
      await this.persistMeta();
      await this.scheduleWake();
      return canceled.length;
    });
  }

  async recordInbound(phone: string, at = this.now()): Promise<void> {
    const digits = normalizePhone(phone);
    if (!digits) return;
    await this.ensureLoaded();
    await this.withStateLock(async () => {
      this.store!.lastInboundByPhone[digits] = at;
      // The user messaging RoamReady on WhatsApp reopens the 24h
      // window and proves the number works: clear any
      // consecutive-failure stop recorded against this number.
      for (const [sub, entry] of Object.entries(
        this.meta!.deliveryFailuresBySub)) {
        if (entry.phone === digits) {
          delete this.meta!.deliveryFailuresBySub[sub];
        }
      }
      await this.persistMeta();
    });
  }

  private isGenerationDue(
    record: WhatsAppCallSummaryRecord,
    now: number,
  ): boolean {
    if (record.status !== "pending") return false;
    if (record.reason !== WHATSAPP_SUMMARY_GENERATING_REASON &&
        record.reason !== WHATSAPP_SUMMARY_AWAITING_REASON) return false;
    if (!record.inboundSnapshot && !record.outboundSnapshot) return false;
    if (this.generating.has(record.callSid)) return false;
    return !record.nextAttemptAt || record.nextAttemptAt <= now;
  }

  private isDeliveryDue(
    record: WhatsAppCallSummaryRecord,
    now: number,
  ): boolean {
    if (!record.body) return false;
    if (this.meta!.senderPauseUntil > now) return false;
    const windowOpen = whatsappWindowOpen(
      this.store!.lastInboundByPhone[record.phone], now);
    if (record.status === "pending") {
      return !record.nextAttemptAt || record.nextAttemptAt <= now;
    }
    if (record.status === "blocked_window") {
      if (windowOpen) return true;
      // Template mode is decided in deliveryContexts; a due
      // blocked record gets one bounded template retry.
      return !record.nextAttemptAt || record.nextAttemptAt <= now;
    }
    if (record.status === "failed") {
      if (record.nextAttemptAt && record.nextAttemptAt <= now) return true;
      const lastInbound = this.store!.lastInboundByPhone[record.phone];
      return Boolean(windowOpen && lastInbound &&
        record.updatedAt < lastInbound);
    }
    return false;
  }

  /**
   * Drain due work in fair batches. Concurrent callers coalesce:
   * a request arriving mid-run sets a rerun flag instead of
   * queueing behind a second full drain or being lost.
   */
  async processDue(
    onlySub = "",
    maxBatch = WHATSAPP_SUMMARY_BATCH_SIZE,
  ): Promise<WhatsAppSummaryProcessStats> {
    await this.ensureLoaded();
    if (this.processing) {
      this.rerunRequested = true;
      if (!onlySub) this.rerunOnlySub = "";
      else if (this.rerunOnlySub !== "") this.rerunOnlySub = onlySub;
      return this.processing;
    }
    const run = (async (): Promise<WhatsAppSummaryProcessStats> => {
      const total: WhatsAppSummaryProcessStats = {
        processed: 0, generated: 0, sent: 0, failed: 0, blocked: 0,
        skipped: 0, rateLimited: 0, queueDepth: 0,
        oldestPendingAgeMs: 0, batches: 0,
      };
      let scope = onlySub;
      for (let batch = 0; batch < 20; batch += 1) {
        const stats = await this.processBatch(scope, maxBatch);
        total.processed += stats.processed;
        total.generated += stats.generated;
        total.sent += stats.sent;
        total.failed += stats.failed;
        total.blocked += stats.blocked;
        total.skipped += stats.skipped;
        total.rateLimited += stats.rateLimited;
        total.batches += stats.batches;
        if (this.rerunRequested) {
          scope = this.rerunOnlySub ?? "";
          this.rerunRequested = false;
          this.rerunOnlySub = null;
          continue;
        }
        if (stats.processed === 0) break;
      }
      const backlog = whatsappSummaryBacklogStats(this.store!, this.now());
      total.queueDepth = backlog.queueDepth;
      total.oldestPendingAgeMs = backlog.oldestPendingAgeMs;
      await this.withStateLock(async () => {
        await this.scheduleWake();
      });
      return total;
    })();
    this.processing = run;
    try {
      return await run;
    } finally {
      if (this.processing === run) this.processing = null;
    }
  }

  private nextToken(): string {
    this.tokenCounter += 1;
    return `${this.now().toString(36)}-${this.tokenCounter.toString(36)}-${
      Math.floor(this.random() * 1e9).toString(36)}`;
  }

  private async processBatch(
    onlySub: string,
    maxBatch: number,
  ): Promise<WhatsAppSummaryProcessStats> {
    const stats: WhatsAppSummaryProcessStats = {
      processed: 0, generated: 0, sent: 0, failed: 0, blocked: 0,
      skipped: 0, rateLimited: 0, queueDepth: 0,
      oldestPendingAgeMs: 0, batches: 1,
    };
    await this.withStateLock(async () => {
      await this.pruneAndPersist();
    });
    const now = this.now();
    const due = Object.values(this.store!.byCallSid).filter((record) => {
      if (onlySub && record.sub !== onlySub) return false;
      if (this.store!.enabledBySub[record.sub] === false) return false;
      return this.isGenerationDue(record, now) ||
        this.isDeliveryDue(record, now);
    });
    const selected = fairSelectWhatsAppSummaries(due, maxBatch);
    if (!selected.length) {
      const backlog = whatsappSummaryBacklogStats(this.store!, now);
      stats.queueDepth = backlog.queueDepth;
      stats.oldestPendingAgeMs = backlog.oldestPendingAgeMs;
      return stats;
    }
    stats.processed = selected.length;

    const generationRecords = selected.filter((r) =>
      this.isGenerationDue(r, now));
    const deliveryRecords = selected.filter((r) =>
      !generationRecords.includes(r) && this.isDeliveryDue(r, now));

    // Pipeline: a record whose generation finishes goes straight
    // to delivery; one slow LLM call never holds back summaries
    // that are already ready. Send concurrency is one shared gate.
    const sendGate = new Semaphore(WHATSAPP_SUMMARY_SEND_CONCURRENCY);
    const deliveryTasks: Array<Promise<void>> = [];
    const startDelivery = (records: WhatsAppCallSummaryRecord[]) => {
      deliveryTasks.push(this.runDelivery(records, stats, sendGate));
    };
    if (deliveryRecords.length) startDelivery(deliveryRecords);
    if (generationRecords.length) {
      await this.runGeneration(generationRecords, stats, (record) => {
        if (this.meta!.senderPauseUntil <= this.now()) {
          startDelivery([record]);
        }
      });
    }
    await Promise.all(deliveryTasks);

    const backlog = whatsappSummaryBacklogStats(this.store!, this.now());
    stats.queueDepth = backlog.queueDepth;
    stats.oldestPendingAgeMs = backlog.oldestPendingAgeMs;
    this.log("info",
      `WhatsApp summary queue batch: processed=${stats.processed} ` +
      `generated=${stats.generated} sent=${stats.sent} ` +
      `failed=${stats.failed} blocked=${stats.blocked} ` +
      `skipped=${stats.skipped} rateLimited=${stats.rateLimited} ` +
      `queueDepth=${backlog.queueDepth} ` +
      `oldestPendingAgeSec=${Math.round(backlog.oldestPendingAgeMs / 1000)}`);
    if ((backlog.queueDepth >= 500 ||
         backlog.oldestPendingAgeMs >= 15 * 60_000) &&
        this.now() - this.meta!.lastBacklogAlertAt >= 60 * 60_000) {
      await this.withStateLock(async () => {
        this.meta!.lastBacklogAlertAt = this.now();
        await this.persistMeta();
      });
      this.log("error",
        `WhatsApp summary backlog alert: queueDepth=${backlog.queueDepth} ` +
        `oldestPendingAgeSec=${Math.round(backlog.oldestPendingAgeMs / 1000)} ` +
        `pending=${backlog.pending} sending=${backlog.sending} ` +
        `blocked=${backlog.blockedWindow} failed=${backlog.failed}`);
    }
    return stats;
  }

  private async runGeneration(
    records: WhatsAppCallSummaryRecord[],
    stats: WhatsAppSummaryProcessStats,
    onReady: (record: WhatsAppCallSummaryRecord) => void,
  ): Promise<void> {
    const claimed: Array<{
      record: WhatsAppCallSummaryRecord; token: string;
    }> = [];
    await this.withStateLock(async () => {
      const now = this.now();
      for (const record of records) {
        if (!this.isGenerationDue(record, now)) continue;
        const token = this.nextToken();
        record.claimToken = token;
        record.reason = WHATSAPP_SUMMARY_GENERATING_REASON;
        record.nextAttemptAt = now + WHATSAPP_SUMMARY_GENERATION_LEASE_MS;
        record.updatedAt = now;
        this.generating.add(record.callSid);
        claimed.push({ record, token });
      }
      if (claimed.length) {
        await this.persistRecords(claimed.map((c) => c.record));
      }
    });
    if (!claimed.length) return;
    let context: GenerationContext;
    try {
      context = this.hooks.prepareGeneration
        ? await this.hooks.prepareGeneration(claimed.map((c) => c.record))
        : (undefined as GenerationContext);
    } catch {
      context = undefined as GenerationContext;
    }
    await mapWithConcurrency(
      claimed,
      WHATSAPP_SUMMARY_LLM_CONCURRENCY,
      async ({ record, token }) => {
        let result: WhatsAppSummaryGenerationResult;
        try {
          result = await this.hooks.generate(cloneRecord(record), context);
        } catch (err) {
          this.log("error",
            `Summary generation failed for ${record.callSid.slice(-6)}: ${
              err instanceof Error ? err.message : "unknown"}`);
          result = {
            action: "wait",
            reason: WHATSAPP_SUMMARY_GENERATING_REASON,
            nextAttemptAt: this.now() + 60_000,
          };
        }
        // Transition this record immediately on completion instead
        // of waiting for the whole generation batch.
        let ready: WhatsAppCallSummaryRecord | null = null;
        await this.withStateLock(async () => {
          this.generating.delete(record.callSid);
          const current = this.store!.byCallSid[record.callSid];
          if (!current || current.claimToken !== token) return;
          current.claimToken = "";
          current.updatedAt = this.now();
          if (this.store!.enabledBySub[current.sub] === false) {
            current.status = "skipped";
            current.reason = "opted_out";
            current.body = "";
            current.contentVariables = {};
            current.inboundSnapshot = null;
            current.outboundSnapshot = null;
            current.nextAttemptAt = null;
            stats.skipped += 1;
          } else if (this.deliveryStopped(current.sub, current.phone)) {
            current.status = "skipped";
            current.reason = WHATSAPP_SUMMARY_STOPPED_REASON;
            current.body = "";
            current.contentVariables = {};
            current.inboundSnapshot = null;
            current.outboundSnapshot = null;
            current.nextAttemptAt = null;
            stats.skipped += 1;
          } else if (result.action === "ready") {
            current.status = "pending";
            current.reason = "";
            current.body = result.body;
            current.contentVariables = result.contentVariables;
            current.inboundSnapshot = null;
            current.outboundSnapshot = null;
            current.nextAttemptAt = null;
            stats.generated += 1;
            ready = current;
          } else if (result.action === "wait") {
            current.status = "pending";
            current.reason = result.reason;
            current.nextAttemptAt = result.nextAttemptAt;
          } else {
            current.status = "skipped";
            current.reason = result.reason;
            current.body = "";
            current.contentVariables = {};
            current.inboundSnapshot = null;
            current.outboundSnapshot = null;
            current.nextAttemptAt = null;
            stats.skipped += 1;
          }
          await this.persistRecords([current]);
        });
        if (ready) onReady(ready);
      },
    );
  }

  private async runDelivery(
    records: WhatsAppCallSummaryRecord[],
    stats: WhatsAppSummaryProcessStats,
    sendGate: Semaphore,
  ): Promise<void> {
    const contexts = await this.hooks.deliveryContexts(records, this.meta!)
      .catch(() => new Map<string, WhatsAppSummaryDeliveryContext>());
    await Promise.all(records.map(async (record) => {
      await sendGate.acquire();
      try {
        await this.deliverOne(record, contexts.get(record.callSid), stats);
      } finally {
        sendGate.release();
      }
    }));
  }

  private async deliverOne(
    record: WhatsAppCallSummaryRecord,
    context: WhatsAppSummaryDeliveryContext | undefined,
    stats: WhatsAppSummaryProcessStats,
  ): Promise<void> {
    if (!context) return;
    let claimed: {
      token: string; mode: WhatsAppDeliveryMode; confirmDelivery: boolean;
    } | null = null;
    await this.withStateLock(async () => {
      const now = this.now();
      if (!this.isDeliveryDue(record, now)) return;
      if (this.store!.enabledBySub[record.sub] === false) {
        record.status = "skipped";
        record.reason = "opted_out";
        record.nextAttemptAt = null;
        record.updatedAt = now;
        stats.skipped += 1;
        await this.persistRecords([record]);
        return;
      }
      if (this.deliveryStopped(record.sub, record.phone)) {
        record.status = "skipped";
        record.reason = WHATSAPP_SUMMARY_STOPPED_REASON;
        record.body = "";
        record.contentVariables = {};
        record.nextAttemptAt = null;
        record.updatedAt = now;
        stats.skipped += 1;
        await this.persistRecords([record]);
        return;
      }
      if (!record.body) {
        record.status = "skipped";
        record.reason = "summary_body_missing";
        record.nextAttemptAt = null;
        record.updatedAt = now;
        stats.skipped += 1;
        await this.persistRecords([record]);
        return;
      }
      if (!context.linked) {
        record.status = "skipped";
        record.reason = "whatsapp_unlinked_or_changed";
        record.nextAttemptAt = null;
        record.updatedAt = now;
        stats.skipped += 1;
        await this.persistRecords([record]);
        return;
      }
      if (context.mode === "blocked_window") {
        if (record.status !== "blocked_window" ||
            record.reason !== "outside_24h_no_template" ||
            !record.nextAttemptAt) {
          record.status = "blocked_window";
          record.reason = "outside_24h_no_template";
          // Re-check periodically for template approval; an
          // inbound WhatsApp message flushes immediately via
          // the window-open path regardless of this timer.
          record.nextAttemptAt = now + 15 * 60_000;
          record.updatedAt = now;
          record.lastError =
            "Outside Meta 24h window and no approved template is usable yet.";
          await this.persistRecords([record]);
        }
        stats.blocked += 1;
        return;
      }
      if (!context.senderConfigured) {
        record.status = "pending";
        record.reason = "sender_not_configured";
        record.nextAttemptAt = now + 5 * 60_000;
        record.updatedAt = now;
        record.lastError = "WhatsApp sender is not configured.";
        stats.failed += 1;
        await this.persistRecords([record]);
        return;
      }
      const token = this.nextToken();
      record.status = "sending";
      record.claimToken = token;
      record.updatedAt = now;
      claimed = {
        token, mode: context.mode,
        confirmDelivery: context.confirmDelivery === true,
      };
      await this.persistRecords([record]);
    });
    if (!claimed) return;
    const { token, mode, confirmDelivery } = claimed;

    // Opt-out / rate-limit pause that began while this record
    // waited for a send slot stops the not-yet-started send.
    if (this.store!.enabledBySub[record.sub] === false ||
        this.meta!.senderPauseUntil > this.now()) {
      await this.withStateLock(async () => {
        const current = this.store!.byCallSid[record.callSid];
        if (!current || current.status !== "sending" ||
            current.claimToken !== token) return;
        current.claimToken = "";
        current.updatedAt = this.now();
        if (this.store!.enabledBySub[current.sub] === false) {
          current.status = "skipped";
          current.reason = "opted_out";
          current.nextAttemptAt = null;
          stats.skipped += 1;
        } else {
          current.status = "pending";
          current.reason = "rate_limited_pause";
          current.nextAttemptAt = Math.max(
            this.meta!.senderPauseUntil, this.now() + 1000);
        }
        await this.persistRecords([current]);
      });
      return;
    }

    let result: WhatsAppSummarySendResult;
    try {
      result = await this.hooks.send(cloneRecord(record), mode);
    } catch (err) {
      result = {
        ok: false,
        error: err instanceof Error ? err.message : "unknown",
      };
    }

    await this.withStateLock(async () => {
      const current = this.store!.byCallSid[record.callSid];
      if (!current || current.status !== "sending" ||
          current.claimToken !== token) return;
      const now = this.now();
      current.updatedAt = now;
      current.claimToken = "";
      let metaChanged = false;
      let extraCanceled: WhatsAppCallSummaryRecord[] = [];
      if (result.ok) {
        current.status = "sent";
        current.sentAt = now;
        current.messageSid = result.sid;
        current.nextAttemptAt = null;
        current.lastError = "";
        current.reason = mode;
        if (this.meta!.senderPauseLevel !== 0) {
          this.meta!.senderPauseLevel = 0;
          metaChanged = true;
        }
        // With delivery callbacks configured, acceptance alone is
        // not success: the streak resets on delivered/read (or
        // grows on undelivered/failed) in applyDeliveryStatus.
        if (!confirmDelivery && this.clearFailureState(current.sub)) {
          metaChanged = true;
        }
        stats.sent += 1;
      } else {
        const classified = classifyWhatsAppDeliveryError({
          mode,
          twilioCode: result.twilioCode,
          error: result.error,
        });
        current.lastError = result.error.slice(0, 300);
        if (classified === "rate_limited") {
          // Global sender pause with exponential backoff + jitter;
          // rate limits do not burn the record's retry budget.
          const level = Math.min(this.meta!.senderPauseLevel + 1, 5);
          this.meta!.senderPauseLevel = level;
          const pauseMs = Math.round(
            Math.min(15 * 60_000, 60_000 * 2 ** (level - 1)) *
            (1 + this.random() * 0.2));
          this.meta!.senderPauseUntil = Math.max(
            this.meta!.senderPauseUntil, now + pauseMs);
          metaChanged = true;
          current.status = mode === "template"
            ? "blocked_window" : "failed";
          current.reason = "rate_limited";
          current.nextAttemptAt = this.meta!.senderPauseUntil +
            Math.floor(this.random() * 30_000);
          stats.rateLimited += 1;
          if (current.status === "blocked_window") stats.blocked += 1;
          else stats.failed += 1;
          this.log("error",
            `WhatsApp summary sender rate-limited; pausing queue ` +
            `until ${new Date(this.meta!.senderPauseUntil).toISOString()}.`);
        } else {
          // Every non-rate-limit send failure counts toward the
          // account's consecutive-failure stop (Lee 21/12/2026).
          current.attempts += 1;
          const failure = this.noteDeliveryFailure(
            current, result.error);
          metaChanged = true;
          extraCanceled = failure.canceled;
          if (failure.stopped) {
            current.status = "skipped";
            current.reason = WHATSAPP_SUMMARY_STOPPED_REASON;
            current.body = "";
            current.contentVariables = {};
            current.nextAttemptAt = null;
            stats.skipped += 1;
          } else if (classified === "permanent") {
            current.status = "skipped";
            current.reason = "permanent_delivery_error";
            current.nextAttemptAt = null;
            stats.skipped += 1;
          } else if (classified === "blocked_window") {
            current.status = "blocked_window";
            current.reason = result.twilioCode === 63016
              ? "twilio_63016_outside_24h" : "template_send_queued";
            current.nextAttemptAt = mode === "template"
              ? nextTemplateRetryAt(current.attempts, now, () => this.random())
              : null;
            stats.blocked += 1;
          } else {
            current.status = "failed";
            current.reason = "send_failed";
            current.nextAttemptAt = nextSummaryRetryAt(
              current.attempts, now, () => this.random());
            stats.failed += 1;
          }
        }
        this.log("error",
          `Summary ${current.callSid.slice(-6)} ${current.status} ` +
          `(${current.reason}): ${result.error.slice(0, 160)}`);
      }
      await this.persistRecords([current, ...extraCanceled]);
      if (metaChanged) await this.persistMeta();
    });
  }

}

export function whatsappSummaryDeliveryModeFor(
  record: WhatsAppCallSummaryRecord,
  meta: WhatsAppSummaryQueueMeta,
  contentSid: string | undefined,
  now: number,
): WhatsAppDeliveryMode {
  return whatsappDeliveryMode({
    lastInboundAt: meta.lastInboundByPhone[record.phone],
    now,
    contentSid: validWhatsAppContentSid(contentSid)
      ? contentSid : undefined,
  });
}
