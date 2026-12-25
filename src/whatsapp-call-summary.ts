import { sanitizeTranscript, type TranscriptTurn } from "./call-summary";
import { normalizePhone, type WhatsAppLinkStore } from "./whatsapp-link";

/**
 * Call summaries (inbound and outbound) delivered to the WhatsApp
 * number linked to the owning account: the called number's owner
 * for inbound, the campaign owner for outbound.
 *
 * Both directions share one store, one CallSid claim per call, the
 * same opt-out, 24h-window queue and approved templates. A claim is
 * persisted before any send, so duplicate Relay/status events
 * cannot double-send. Outbound claims may sit in
 * "awaiting_outbound_final" briefly until both the Relay transcript
 * and the Twilio status callback have landed (or a short deadline
 * passes), so a summary is never sent early or empty.
 */

export const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
export const WHATSAPP_SUMMARY_MAX_CHARS = 1024;
/** Terminal records retained for dedupe/audit; active records are never pruned by this cap. */
export const WHATSAPP_SUMMARY_MAX_RECORDS = 2000;
export const WHATSAPP_SUMMARY_MAX_TERMINAL_RECORDS = WHATSAPP_SUMMARY_MAX_RECORDS;
/** Abuse ceilings only: normal bursts queue instead of being skipped. */
export const WHATSAPP_SUMMARY_MAX_PENDING_PER_SUB = 500;
export const WHATSAPP_SUMMARY_MAX_PENDING_GLOBAL = 10_000;
export const WHATSAPP_SUMMARY_BATCH_SIZE = 100;
export const WHATSAPP_SUMMARY_LLM_CONCURRENCY = 12;
export const WHATSAPP_SUMMARY_SEND_CONCURRENCY = 16;
export const WHATSAPP_SUMMARY_LLM_TIMEOUT_MS = 45_000;
export const WHATSAPP_SUMMARY_SEND_TIMEOUT_MS = 30_000;
export const WHATSAPP_SUMMARY_GENERATION_LEASE_MS = 45_000;
export const WHATSAPP_SUMMARY_SENDING_LEASE_MS = 2 * 60_000;
export const WHATSAPP_SUMMARY_PENDING_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const WHATSAPP_SUMMARY_MAX_ATTEMPTS = 4;
/** Template-mode send retries before only a 24h-window flush remains. */
export const WHATSAPP_SUMMARY_MAX_TEMPLATE_ATTEMPTS = 12;
/** How long an outbound claim waits for the second final signal. */
export const WHATSAPP_SUMMARY_OUTBOUND_FINALIZE_WAIT_MS = 90_000;
export const WHATSAPP_SUMMARY_AWAITING_REASON = "awaiting_outbound_final";
export const WHATSAPP_SUMMARY_GENERATING_REASON = "generating_summary";

export type WhatsAppSummaryStatus =
  | "pending"
  | "sending"
  | "sent"
  | "blocked_window"
  | "failed"
  | "skipped";

export interface OutboundSummarySnapshot {
  callSid: string;
  campaignId: string;
  campaignName: string;
  campaignPurpose: string;
  ownerSub: string;
  consentConfirmedBy: string;
  contactName: string;
  contactPhone: string;
  contactLanguage: string;
  contactPurpose: string;
  fromNumber: string;
  attempt: number;
  contactStatus: string;
  lastStatus: string;
  answeredBy: string;
  durationSeconds: number;
  startedAt: number | null;
  endedAt: number | null;
  relayEndedAt: number | null;
  statusTerminalAt: number | null;
  transcript: Array<{ speaker: string; text: string; at: number }>;
}

export interface InboundSummarySnapshot {
  callSid: string;
  from: string;
  maskedFrom: string;
  calledNumber: string;
  startedAt: number;
  endedAt: number | null;
  endReason: string;
  forwardedReason: string;
  events: Array<Record<string, unknown>>;
}

export interface WhatsAppCallSummaryRecord {
  callSid: string;
  direction: "inbound" | "outbound";
  sub: string;
  phone: string;
  status: WhatsAppSummaryStatus;
  /** Language the summary was written in; selects the template. */
  lang: "vi" | "en";
  body: string;
  contentVariables: Record<string, string>;
  attempts: number;
  createdAt: number;
  updatedAt: number;
  nextAttemptAt: number | null;
  sentAt: number | null;
  messageSid: string;
  lastError: string;
  reason: string;
  /** Outbound only, until finalized; cleared once body is built. */
  outboundSnapshot: OutboundSummarySnapshot | null;
  /** Inbound only, until the body is built; enables crash recovery. */
  inboundSnapshot: InboundSummarySnapshot | null;
  /** Token for the current generation/delivery claim, if any. */
  claimToken: string;
}

export interface WhatsAppCallSummaryStore {
  byCallSid: Record<string, WhatsAppCallSummaryRecord>;
  /** Default is ON; only an explicit false disables delivery. */
  enabledBySub: Record<string, boolean>;
  /** Digits-only WhatsApp phone -> last inbound message time. */
  lastInboundByPhone: Record<string, number>;
}

export interface SummaryUser {
  sub: string;
  email: string;
  disabled?: boolean;
}

export interface SummaryRecipient {
  sub: string;
  phone: string;
  ownerKind: "number_owner" | "admin_hotline" | "campaign_owner" | "admin_fallback";
}

const SKIP_REASONS = new Set([
  "blocked",
  "spam_cooldown",
  "rate_limited",
  "expired",
  "kyc_required",
  "numbers_disabled",
  "insufficient_credits",
  "daily_cap",
  "at_capacity",
]);

export function emptyWhatsAppCallSummaryStore(): WhatsAppCallSummaryStore {
  return { byCallSid: {}, enabledBySub: {}, lastInboundByPhone: {} };
}

function cleanText(raw: unknown, max: number): string {
  return typeof raw === "string" ? raw.slice(0, max) : "";
}

function cleanVariables(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{1,2}$/.test(key) || typeof value !== "string") continue;
    out[key] = sanitizeTemplateVariable(value, key === "4" ? 700 : 160);
  }
  return out;
}

function cleanNumber(raw: unknown): number | null {
  return Number.isFinite(raw) && Number(raw) > 0 ? Number(raw) : null;
}

export function cleanOutboundSummarySnapshot(
  raw: unknown,
): OutboundSummarySnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const callSid = cleanText(r.callSid, 128);
  if (!callSid) return null;
  const transcript = Array.isArray(r.transcript)
    ? r.transcript.slice(-80).flatMap((turn) => {
        if (!turn || typeof turn !== "object") return [];
        const t = turn as Record<string, unknown>;
        const text = cleanText(t.text, 500).trim();
        return text ? [{
          speaker: t.speaker === "contact" ? "contact" : "agent",
          text,
          at: Number.isFinite(t.at) ? Number(t.at) : 0,
        }] : [];
      })
    : [];
  return {
    callSid,
    campaignId: cleanText(r.campaignId, 80),
    campaignName: cleanText(r.campaignName, 120),
    campaignPurpose: cleanText(r.campaignPurpose, 500),
    ownerSub: cleanText(r.ownerSub, 160),
    consentConfirmedBy: cleanText(r.consentConfirmedBy, 200),
    contactName: cleanText(r.contactName, 120),
    contactPhone: cleanText(r.contactPhone, 32),
    contactLanguage: cleanText(r.contactLanguage, 20),
    contactPurpose: cleanText(r.contactPurpose, 500),
    fromNumber: cleanText(r.fromNumber, 32),
    attempt: Number.isFinite(r.attempt)
      ? Math.max(0, Math.min(10, Math.floor(Number(r.attempt)))) : 0,
    contactStatus: cleanText(r.contactStatus, 40),
    lastStatus: cleanText(r.lastStatus, 40),
    answeredBy: cleanText(r.answeredBy, 80),
    durationSeconds: Number.isFinite(r.durationSeconds)
      ? Math.max(0, Math.floor(Number(r.durationSeconds))) : 0,
    startedAt: cleanNumber(r.startedAt),
    endedAt: cleanNumber(r.endedAt),
    relayEndedAt: cleanNumber(r.relayEndedAt),
    statusTerminalAt: cleanNumber(r.statusTerminalAt),
    transcript,
  };
}

export function cleanInboundSummarySnapshot(
  raw: unknown,
): InboundSummarySnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const callSid = cleanText(r.callSid, 128);
  if (!callSid) return null;
  const events = Array.isArray(r.events)
    ? r.events.slice(-80).flatMap((event) => {
        if (!event || typeof event !== "object" || Array.isArray(event)) return [];
        const e = event as Record<string, unknown>;
        if (e.kind !== "transcript" || e.partial) return [];
        const text = cleanText(e.text, 500).trim();
        if (!text) return [];
        return [{
          kind: "transcript",
          speaker: cleanText(e.speaker, 40),
          text,
          partial: false,
        } as Record<string, unknown>];
      })
    : [];
  return {
    callSid,
    from: cleanText(r.from, 32),
    maskedFrom: cleanText(r.maskedFrom, 32),
    calledNumber: cleanText(r.calledNumber, 32),
    startedAt: Number.isFinite(r.startedAt) ? Number(r.startedAt) : 0,
    endedAt: cleanNumber(r.endedAt),
    endReason: cleanText(r.endReason, 120),
    forwardedReason: cleanText(r.forwardedReason, 120),
    events,
  };
}

export function parseWhatsAppCallSummaryRecord(
  raw: unknown,
  callSidHint = "",
): WhatsAppCallSummaryRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const callSid = cleanText(r.callSid, 128) || callSidHint.slice(0, 128);
  const status = cleanText(r.status, 32) as WhatsAppSummaryStatus;
  if (!callSid || !["pending", "sending", "sent", "blocked_window", "failed", "skipped"]
    .includes(status)) return null;
  return {
    callSid,
    direction: r.direction === "outbound" ? "outbound" : "inbound",
    sub: cleanText(r.sub, 160),
    phone: normalizePhone(cleanText(r.phone, 32)),
    status,
    lang: r.lang === "vi" || r.lang === "en" ? r.lang
      : cleanText(r.body, 64).includes("Tóm tắt") ? "vi" : "en",
    body: cleanText(r.body, WHATSAPP_SUMMARY_MAX_CHARS),
    contentVariables: cleanVariables(r.contentVariables),
    attempts: Number.isFinite(r.attempts)
      ? Math.max(0, Math.min(100, Math.floor(Number(r.attempts)))) : 0,
    createdAt: Number.isFinite(r.createdAt) ? Number(r.createdAt) : 0,
    updatedAt: Number.isFinite(r.updatedAt) ? Number(r.updatedAt) : 0,
    nextAttemptAt: Number.isFinite(r.nextAttemptAt)
      ? Number(r.nextAttemptAt) : null,
    sentAt: Number.isFinite(r.sentAt) ? Number(r.sentAt) : null,
    messageSid: cleanText(r.messageSid, 80),
    lastError: cleanText(r.lastError, 300),
    reason: cleanText(r.reason, 120),
    outboundSnapshot: cleanOutboundSummarySnapshot(r.outboundSnapshot),
    inboundSnapshot: cleanInboundSummarySnapshot(r.inboundSnapshot),
    claimToken: cleanText(r.claimToken, 80),
  };
}

export function parseWhatsAppCallSummaryStore(
  raw: unknown,
): WhatsAppCallSummaryStore {
  const store = emptyWhatsAppCallSummaryStore();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return store;
  const data = raw as Record<string, unknown>;
  if (data.byCallSid && typeof data.byCallSid === "object") {
    for (const [callSid, value] of Object.entries(
      data.byCallSid as Record<string, unknown>,
    )) {
      const record = parseWhatsAppCallSummaryRecord(value, callSid);
      if (record) store.byCallSid[record.callSid] = record;
    }
  }
  if (data.enabledBySub && typeof data.enabledBySub === "object") {
    for (const [sub, value] of Object.entries(
      data.enabledBySub as Record<string, unknown>,
    )) {
      if (sub && typeof value === "boolean") store.enabledBySub[sub] = value;
    }
  }
  if (data.lastInboundByPhone && typeof data.lastInboundByPhone === "object") {
    for (const [phone, value] of Object.entries(
      data.lastInboundByPhone as Record<string, unknown>,
    )) {
      const digits = normalizePhone(phone);
      if (digits && Number.isFinite(value) && Number(value) > 0) {
        store.lastInboundByPhone[digits] = Number(value);
      }
    }
  }
  pruneWhatsAppCallSummaryStore(store, Date.now());
  return store;
}

export interface WhatsAppSummaryPruneResult {
  changed: WhatsAppCallSummaryRecord[];
  deletedCallSids: string[];
}

export function isActiveWhatsAppSummary(
  record: WhatsAppCallSummaryRecord,
): boolean {
  return ["pending", "sending", "blocked_window", "failed"]
    .includes(record.status);
}

/**
 * Retention must never make room by deleting queued work. Active
 * records survive regardless of total record count until their
 * 7-day TTL; only terminal sent/skipped records are capped.
 */
export function pruneWhatsAppCallSummaryStore(
  store: WhatsAppCallSummaryStore,
  now: number,
): WhatsAppSummaryPruneResult {
  const changed: WhatsAppCallSummaryRecord[] = [];
  const deletedCallSids: string[] = [];
  for (const record of Object.values(store.byCallSid)) {
    let dirty = false;
    if ((record.status === "pending" || record.status === "blocked_window" ||
         record.status === "failed") &&
        now - record.createdAt > WHATSAPP_SUMMARY_PENDING_TTL_MS) {
      record.status = "skipped";
      record.reason = "pending_expired";
      record.nextAttemptAt = null;
      record.updatedAt = now;
      record.body = "";
      record.contentVariables = {};
      record.outboundSnapshot = null;
      record.inboundSnapshot = null;
      record.claimToken = "";
      dirty = true;
    }
    // A process that died after claiming "sending" must not wedge
    // the summary forever; retry it after the delivery lease.
    if (record.status === "sending" &&
        now - record.updatedAt > WHATSAPP_SUMMARY_SENDING_LEASE_MS) {
      record.status = "failed";
      record.nextAttemptAt = now;
      record.lastError = "Delivery lease expired before completion.";
      record.updatedAt = now;
      record.claimToken = "";
      dirty = true;
    }
    if (dirty) changed.push(record);
  }
  const terminal = Object.values(store.byCallSid)
    .filter((record) => !isActiveWhatsAppSummary(record))
    .sort((a, b) => (b.updatedAt || b.createdAt) -
      (a.updatedAt || a.createdAt));
  for (const record of terminal.slice(WHATSAPP_SUMMARY_MAX_TERMINAL_RECORDS)) {
    delete store.byCallSid[record.callSid];
    deletedCallSids.push(record.callSid);
  }
  const inbound = Object.entries(store.lastInboundByPhone)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5000);
  store.lastInboundByPhone = Object.fromEntries(inbound);
  return { changed, deletedCallSids };
}

export function cancelPendingWhatsAppSummaries(
  store: WhatsAppCallSummaryStore,
  sub: string,
  now: number,
  reason = "opted_out",
): WhatsAppCallSummaryRecord[] {
  const canceled: WhatsAppCallSummaryRecord[] = [];
  for (const record of Object.values(store.byCallSid)) {
    if (record.sub !== sub) continue;
    if (!["pending", "blocked_window", "failed"].includes(record.status)) continue;
    record.status = "skipped";
    record.reason = reason;
    record.nextAttemptAt = null;
    record.updatedAt = now;
    record.body = "";
    record.contentVariables = {};
    record.outboundSnapshot = null;
    record.inboundSnapshot = null;
    record.claimToken = "";
    canceled.push(record);
  }
  return canceled;
}

export function pendingSummaryCount(
  store: WhatsAppCallSummaryStore,
  sub: string,
): number {
  return Object.values(store.byCallSid).filter((r) =>
    r.sub === sub && isActiveWhatsAppSummary(r),
  ).length;
}

export function globalPendingSummaryCount(
  store: WhatsAppCallSummaryStore,
): number {
  return Object.values(store.byCallSid)
    .filter(isActiveWhatsAppSummary).length;
}

export interface WhatsAppSummaryBacklogStats {
  queueDepth: number;
  oldestPendingAgeMs: number;
  pending: number;
  sending: number;
  blockedWindow: number;
  failed: number;
}

export function whatsappSummaryBacklogStats(
  store: WhatsAppCallSummaryStore,
  now: number,
): WhatsAppSummaryBacklogStats {
  const stats: WhatsAppSummaryBacklogStats = {
    queueDepth: 0, oldestPendingAgeMs: 0,
    pending: 0, sending: 0, blockedWindow: 0, failed: 0,
  };
  for (const record of Object.values(store.byCallSid)) {
    if (!isActiveWhatsAppSummary(record)) continue;
    stats.queueDepth += 1;
    stats.oldestPendingAgeMs = Math.max(
      stats.oldestPendingAgeMs, Math.max(0, now - record.createdAt));
    if (record.status === "pending") stats.pending += 1;
    else if (record.status === "sending") stats.sending += 1;
    else if (record.status === "blocked_window") stats.blockedWindow += 1;
    else if (record.status === "failed") stats.failed += 1;
  }
  return stats;
}

/**
 * Round-robin by account, oldest first inside each account. One
 * bursting account gets one slot per round, so other accounts in
 * the same batch are not starved.
 */
export function fairSelectWhatsAppSummaries<T extends {
  sub: string; createdAt: number; callSid: string;
}>(records: T[], max: number): T[] {
  if (max <= 0) return [];
  const groups = new Map<string, T[]>();
  for (const record of [...records].sort((a, b) =>
    a.createdAt - b.createdAt || a.callSid.localeCompare(b.callSid))) {
    const group = groups.get(record.sub) ?? [];
    group.push(record);
    groups.set(record.sub, group);
  }
  const queues = [...groups.values()]
    .sort((a, b) => a[0]!.createdAt - b[0]!.createdAt);
  const selected: T[] = [];
  for (let round = 0; selected.length < max; round += 1) {
    let progressed = false;
    for (const queue of queues) {
      const record = queue[round];
      if (!record) continue;
      progressed = true;
      selected.push(record);
      if (selected.length >= max) break;
    }
    if (!progressed) break;
  }
  return selected;
}

/** Bounded parallel map; a slow item occupies only its own slot. */
export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
  shouldStop?: () => boolean,
): Promise<Array<R | undefined>> {
  const results: Array<R | undefined> = new Array(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.max(1, Math.min(concurrency, items.length || 1)) },
    async () => {
      for (;;) {
        if (shouldStop?.()) return;
        const index = next;
        next += 1;
        if (index >= items.length) return;
        results[index] = await fn(items[index]!, index);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

function samePhone(a: unknown, b: unknown): boolean {
  const left = normalizePhone(typeof a === "string" ? a : "");
  const right = normalizePhone(typeof b === "string" ? b : "");
  return Boolean(left && right && left === right);
}

/**
 * Resolve exactly one recipient. A purchased number always belongs
 * to its owner. For the unowned/admin hotline, choose the first
 * configured admin (in ADMIN_EMAILS order) who exists and has a
 * linked WhatsApp; never broadcast to every admin.
 */
export function resolveWhatsAppSummaryRecipient(input: {
  calledNumber?: string;
  userNumbers: Record<string, Array<{ phoneNumber?: string }>>;
  users: SummaryUser[];
  adminEmailsCsv: string;
  links: WhatsAppLinkStore;
}): SummaryRecipient | null {
  const calledNumber = input.calledNumber ?? "";
  if (!calledNumber) return null;
  const adminEmails = input.adminEmailsCsv.split(",")
    .map((email) => email.trim().toLowerCase()).filter(Boolean);
  for (const [sub, numbers] of Object.entries(input.userNumbers)) {
    if (!numbers.some((n) => samePhone(n.phoneNumber, calledNumber))) continue;
    const phone = input.links.bySub[sub]?.phone ?? "";
    if (phone) return { sub, phone, ownerKind: "number_owner" };
    const owner = input.users.find((u) => u.sub === sub);
    const ownerIsAdmin = Boolean(owner &&
      adminEmails.includes(owner.email.trim().toLowerCase()));
    // A regular user's summary must never fall through to admin.
    // The system hotline may be recorded under an admin who has no
    // WhatsApp link; then another configured admin may receive it.
    if (!ownerIsAdmin) return null;
    break;
  }
  for (const email of adminEmails) {
    const user = input.users.find((u) =>
      !u.disabled && u.email.trim().toLowerCase() === email);
    if (!user) continue;
    const phone = input.links.bySub[user.sub]?.phone ?? "";
    if (phone) return { sub: user.sub, phone, ownerKind: "admin_hotline" };
  }
  return null;
}

/**
 * Resolve exactly one recipient for an outbound campaign summary.
 * A campaign with a known owner goes to that owner only: no link
 * means no summary, never a fall-through to admin or another user.
 * Legacy campaigns without ownerSub (outbound is admin-only today)
 * fall back to one configured admin with a linked WhatsApp,
 * preferring the admin who confirmed consent/started the campaign
 * when that admin is configured and linked. Never broadcast.
 */
export function resolveOutboundWhatsAppSummaryRecipient(input: {
  ownerSub?: string;
  consentConfirmedBy?: string;
  users: SummaryUser[];
  adminEmailsCsv: string;
  links: WhatsAppLinkStore;
}): SummaryRecipient | null {
  const ownerSub = (input.ownerSub ?? "").trim();
  if (ownerSub) {
    const owner = input.users.find((u) => u.sub === ownerSub);
    if (!owner || owner.disabled) return null;
    const phone = input.links.bySub[ownerSub]?.phone ?? "";
    return phone ? { sub: ownerSub, phone, ownerKind: "campaign_owner" } : null;
  }
  const adminEmails = input.adminEmailsCsv.split(",")
    .map((email) => email.trim().toLowerCase()).filter(Boolean);
  const preferred = (input.consentConfirmedBy ?? "").trim().toLowerCase();
  const ordered = preferred && adminEmails.includes(preferred)
    ? [preferred, ...adminEmails.filter((email) => email !== preferred)]
    : adminEmails;
  for (const email of ordered) {
    const user = input.users.find((u) =>
      !u.disabled && u.email.trim().toLowerCase() === email);
    if (!user) continue;
    const phone = input.links.bySub[user.sub]?.phone ?? "";
    if (phone) return { sub: user.sub, phone, ownerKind: "admin_fallback" };
  }
  return null;
}

/**
 * Summary language for outbound: the owner's WhatsApp language
 * first, then the contact/campaign language, then the contact's
 * country. Templates and bodies only exist in vi/en.
 */
export function outboundSummaryLanguage(input: {
  whatsappLang?: string;
  contactLanguage?: string;
  contactPhone?: string;
}): "vi" | "en" {
  const contact = (input.contactLanguage ?? "").toLowerCase();
  if (contact.startsWith("vi")) return "vi";
  if (contact.startsWith("en")) return "en";
  if (input.whatsappLang === "vi" || input.whatsappLang === "en") {
    return input.whatsappLang;
  }
  if (contact) return "en";
  return normalizePhone(input.contactPhone ?? "").startsWith("84") ? "vi" : "en";
}

const OUTBOUND_TERMINAL_STATUSES = new Set([
  "completed", "busy", "no_answer", "failed", "canceled", "cancelled",
]);
const OUTBOUND_SKIP_STATUSES = new Set([
  "busy", "no_answer", "failed", "canceled", "cancelled",
  "suppressed", "skipped",
]);

function normalizedCallStatus(raw: string): string {
  return raw.trim().toLowerCase().replace(/-/g, "_");
}

export function outboundContactTurns(
  snapshot: OutboundSummarySnapshot,
): Array<{ speaker: string; text: string; at: number }> {
  return snapshot.transcript.filter((turn) =>
    turn.speaker === "contact" && turn.text.trim().length > 0);
}

export function isMachineAnsweredBy(answeredBy: string): boolean {
  return /machine|fax/i.test(answeredBy);
}

export type OutboundSummaryDecision =
  | { action: "send"; kind: "conversation" | "voicemail"; reason: string }
  | { action: "skip"; reason: string }
  | { action: "wait"; reason: string };

/**
 * Decide whether an outbound attempt earns a WhatsApp summary.
 * `finalize` is true once both final signals landed (Relay
 * call_ended + terminal status callback) or the short wait
 * deadline passed; before that, inconclusive attempts wait instead
 * of sending early/empty or skipping a conversation whose final
 * transcript is still in flight.
 */
export function classifyOutboundWhatsAppSummary(
  snapshot: OutboundSummarySnapshot,
  finalize: boolean,
): OutboundSummaryDecision {
  if (!snapshot.callSid) return { action: "skip", reason: "no_call_sid" };
  const lastStatus = normalizedCallStatus(snapshot.lastStatus);
  const contactStatus = normalizedCallStatus(snapshot.contactStatus);
  const machine = isMachineAnsweredBy(snapshot.answeredBy);
  const contactTurns = outboundContactTurns(snapshot);
  const ended = Boolean(snapshot.relayEndedAt || snapshot.statusTerminalAt ||
    OUTBOUND_TERMINAL_STATUSES.has(lastStatus) ||
    ["completed", "voicemail", "opted_out"].includes(contactStatus));
  // A real conversation always wins over a stray terminal status.
  if (contactTurns.length > 0 && !machine) {
    return ended
      ? { action: "send", kind: "conversation", reason: "answered_conversation" }
      : { action: "wait", reason: "conversation_not_ended" };
  }
  if (machine) {
    return ended
      ? { action: "send", kind: "voicemail", reason: "voicemail_amd" }
      : { action: "wait", reason: "voicemail_not_ended" };
  }
  if (contactStatus === "opted_out") {
    return { action: "send", kind: "conversation", reason: "opted_out" };
  }
  if (OUTBOUND_SKIP_STATUSES.has(lastStatus) ||
      OUTBOUND_SKIP_STATUSES.has(contactStatus)) {
    // busy / no-answer / failed / canceled never answered: the
    // retry attempt, if it answers, sends its own summary.
    return { action: "skip", reason: `outbound_${lastStatus || contactStatus}` };
  }
  if (!ended) return { action: "wait", reason: "not_ended" };
  // Answered (human or unknown) but the contact never spoke in the
  // final transcript. A sustained answered call still earns a short
  // fallback; a near-instant hangup is not a conversation.
  if (snapshot.durationSeconds >= 15) {
    return finalize
      ? { action: "send", kind: "conversation", reason: "answered_no_transcript" }
      : { action: "wait", reason: "awaiting_final_transcript" };
  }
  return finalize
    ? { action: "skip", reason: "no_conversation" }
    : { action: "wait", reason: "awaiting_final_signals" };
}

/** True once Relay and the status callback have both reported. */
export function outboundFinalSignalsComplete(
  snapshot: OutboundSummarySnapshot,
): boolean {
  return Boolean(snapshot.relayEndedAt &&
    (snapshot.statusTerminalAt ||
      OUTBOUND_TERMINAL_STATUSES.has(normalizedCallStatus(snapshot.lastStatus))));
}

/**
 * Merge a stored claim snapshot with the freshest campaign/contact
 * state for the same CallSid. Fresh data wins; duration/transcript
 * only grow. A fresh snapshot for a different attempt is ignored,
 * so a retry can never rewrite the previous attempt's summary.
 */
export function mergeOutboundSummarySnapshot(
  stored: OutboundSummarySnapshot,
  fresh: OutboundSummarySnapshot | null,
): OutboundSummarySnapshot {
  if (!fresh || fresh.callSid !== stored.callSid) return stored;
  return {
    ...stored,
    ...fresh,
    ownerSub: fresh.ownerSub || stored.ownerSub,
    consentConfirmedBy: fresh.consentConfirmedBy || stored.consentConfirmedBy,
    answeredBy: fresh.answeredBy || stored.answeredBy,
    durationSeconds: Math.max(stored.durationSeconds, fresh.durationSeconds),
    startedAt: stored.startedAt ?? fresh.startedAt,
    endedAt: fresh.endedAt ?? stored.endedAt,
    relayEndedAt: fresh.relayEndedAt ?? stored.relayEndedAt,
    statusTerminalAt: fresh.statusTerminalAt ?? stored.statusTerminalAt,
    transcript: fresh.transcript.length >= stored.transcript.length
      ? fresh.transcript : stored.transcript,
  };
}

export interface SummarySessionLike {
  callSid: string;
  from?: string;
  maskedFrom?: string;
  calledNumber?: string;
  startedAt: number;
  endedAt?: number | null;
  endReason?: string;
  forwardedReason?: string;
  events: Array<Record<string, unknown>>;
}

export function finalTranscriptTurns(
  record: SummarySessionLike,
): TranscriptTurn[] {
  return sanitizeTranscript(record.events
    .filter((event) => event.kind === "transcript" && !event.partial)
    .map((event) => ({ speaker: event.speaker, text: event.text })));
}

export function hasCallerInteraction(record: SummarySessionLike): boolean {
  return finalTranscriptTurns(record)
    .some((turn) => turn.speaker === "Customer" && turn.text.trim().length > 0);
}

export function shouldSkipWhatsAppSummary(
  record: SummarySessionLike,
  endReason: string,
): string {
  const reason = (endReason || record.endReason || "").trim();
  if (SKIP_REASONS.has(reason) && !hasCallerInteraction(record)) {
    return reason;
  }
  return "";
}

export function summaryLanguage(input: {
  whatsappLang?: string;
  caller?: string;
}): "vi" | "en" {
  if (input.whatsappLang === "vi" || input.whatsappLang === "en") {
    return input.whatsappLang;
  }
  return normalizePhone(input.caller ?? "").startsWith("84") ? "vi" : "en";
}

export function whatsappSummaryPrompt(
  turns: TranscriptTurn[],
  lang: "vi" | "en",
): string {
  const transcript = turns.slice(-80)
    .map((turn) => `${turn.speaker}: ${turn.text.slice(0, 500)}`)
    .join("\n").slice(0, 9000);
  return [
    "Summarize this inbound call for the business owner.",
    "Write the summary in the exact language the customer spoke " +
    "in the transcript (Lee 21/12/2026); if the customer mixed " +
    "languages, use their main language. Do not translate it.",
    "Use 2-4 very short bullet lines. Cover only facts in the transcript:",
    "what the caller needs, any decision/promise, and the next action.",
    "Never invent names, prices, dates, phone numbers or facts.",
    "Do not include the caller/called number or call time; RoamReady adds those.",
    "",
    "Transcript:",
    transcript,
  ].join("\n");
}

function durationText(seconds: number, lang: "vi" | "en"): string {
  const safe = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  if (minutes === 0) return lang === "vi" ? `${rest} giây` : `${rest}s`;
  return lang === "vi"
    ? `${minutes} phút ${rest} giây`
    : `${minutes}m ${rest}s`;
}

function timeText(startedAt: number, lang: "vi" | "en"): string {
  const date = new Date(startedAt);
  if (!Number.isFinite(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-GB", {
      timeZone: lang === "vi" ? "Asia/Ho_Chi_Minh" : "UTC",
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit", hour12: false,
    }).format(date) + (lang === "vi" ? " (giờ VN)" : " UTC");
  } catch {
    return date.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  }
}

function outcomeText(record: SummarySessionLike, lang: "vi" | "en"): string {
  const reason = record.forwardedReason || record.endReason || "";
  if (record.forwardedReason || reason.startsWith("forward_")) {
    return lang === "vi"
      ? "Đã chuyển cho nhân viên/người thật."
      : "Forwarded to staff/a human.";
  }
  if (reason === "voicemail_after_hours") {
    return lang === "vi" ? "Ngoài giờ; khách được mời để lại lời nhắn."
      : "After hours; caller was offered voicemail.";
  }
  if (reason === "after_hours_message") {
    return lang === "vi" ? "Ngoài giờ; đã phát thông báo cho khách."
      : "After hours; caller heard the configured message.";
  }
  if (reason === "max_duration") {
    return lang === "vi" ? "Cuộc gọi kết thúc khi chạm giới hạn thời lượng."
      : "Call ended at the duration limit.";
  }
  return "";
}

export function fallbackCallSummary(
  record: SummarySessionLike,
  lang: "vi" | "en",
): string {
  const turns = finalTranscriptTurns(record);
  const callerTurns = turns.filter((turn) => turn.speaker === "Customer");
  if (callerTurns.length) {
    const ask = callerTurns.map((turn) => turn.text.trim()).join(" ")
      .replace(/\s+/g, " ").slice(0, 180);
    return lang === "vi"
      ? `• Khách nói: ${ask}\n• Việc tiếp theo: kiểm tra transcript trong dashboard và gọi lại nếu cần.`
      : `• Caller said: ${ask}\n• Next: check the dashboard transcript and call back if needed.`;
  }
  const reason = record.endReason || "";
  if (reason === "forward_after_hours" || record.forwardedReason) {
    return lang === "vi"
      ? "• Cuộc gọi được chuyển máy; chưa có transcript từ AI.\n• Việc tiếp theo: kiểm tra với nhân viên đã nhận cuộc gọi."
      : "• The call was forwarded; there is no AI transcript.\n• Next: check with the staff member who received it.";
  }
  if (reason.includes("voicemail") || reason.includes("after_hours")) {
    return lang === "vi"
      ? "• Cuộc gọi ngoài giờ, chưa có transcript.\n• Việc tiếp theo: kiểm tra hộp thư thoại/dashboard và gọi lại khách."
      : "• After-hours call with no transcript.\n• Next: check voicemail/dashboard and call the customer back.";
  }
  return lang === "vi"
    ? "• Cuộc gọi ngắn hoặc khách chưa nói rõ nhu cầu; chưa có transcript đủ để tóm tắt.\n• Việc tiếp theo: gọi lại nếu cần."
    : "• Short call or the caller did not state a clear need; no usable transcript.\n• Next: call back if needed.";
}

/**
 * Shared generic format for both directions, matching the approved
 * Utility templates (roamready_call_summary, vi/en):
 *   1 contact, 2 RoamReady number, 3 time + duration,
 *   4 direction + outcome + summary/next action (one line, <=700).
 * The template body itself never says inbound/outbound; direction
 * travels in variable 4 and in the free-form body.
 */
function formatGenericCallSummary(input: {
  lang: "vi" | "en";
  contact: string;
  roamreadyNumber: string;
  startedAt: number;
  durationSeconds: number;
  direction: "inbound" | "outbound";
  outcome: string;
  campaignName?: string;
  purpose?: string;
  summary: string;
}): { body: string; contentVariables: Record<string, string> } {
  const { lang } = input;
  const when = timeText(input.startedAt, lang);
  const duration = durationText(input.durationSeconds, lang);
  const directionText = input.direction === "outbound"
    ? (lang === "vi" ? "Cuộc gọi đi" : "Outbound call")
    : (lang === "vi" ? "Cuộc gọi đến" : "Inbound call");
  const campaign = (input.campaignName ?? "").trim().slice(0, 80);
  const purpose = (input.purpose ?? "").trim().slice(0, 160);
  const summary = input.summary.replace(/\r\n/g, "\n").trim().slice(0, 650);
  const outcomeLine = [directionText, input.outcome].filter(Boolean).join(" · ");
  const head = lang === "vi"
    ? [
        "📞 Tóm tắt cuộc gọi RoamReady",
        `Liên hệ: ${input.contact}`,
        `Số RoamReady: ${input.roamreadyNumber}`,
        `Thời gian: ${when} · ${duration}`,
        ...(campaign ? [`Chiến dịch: ${campaign}`] : []),
        ...(purpose ? [`Mục đích: ${purpose}`] : []),
        `Kết quả: ${outcomeLine}`,
      ]
    : [
        "📞 RoamReady call summary",
        `Contact: ${input.contact}`,
        `RoamReady number: ${input.roamreadyNumber}`,
        `Time: ${when} · ${duration}`,
        ...(campaign ? [`Campaign: ${campaign}`] : []),
        ...(purpose ? [`Purpose: ${purpose}`] : []),
        `Outcome: ${outcomeLine}`,
      ];
  const footer = lang === "vi"
    ? "Nhắn “tắt tóm tắt cuộc gọi” để dừng nhận."
    : "Reply “turn off call summaries” to stop these.";
  // Fit the summary inside the body cap without losing the footer.
  const budget = Math.max(120, WHATSAPP_SUMMARY_MAX_CHARS -
    head.join("\n").length - footer.length - 2);
  const bodySummary = summary.length > budget
    ? summary.slice(0, budget - 1).trimEnd() + "…" : summary;
  let body = [...head, bodySummary, footer].join("\n");
  if (body.length > WHATSAPP_SUMMARY_MAX_CHARS) {
    body = body.slice(0, WHATSAPP_SUMMARY_MAX_CHARS - 1).trimEnd() + "…";
  }
  // Variable 4 keeps direction/campaign/outcome even when the
  // summary itself has to be truncated to the 700-char cap.
  const prefix = sanitizeTemplateVariable(
    [directionText, campaign, input.outcome].filter(Boolean).join(" · "), 300);
  const flatSummary = sanitizeTemplateVariable(summary, 700);
  const room = Math.max(0, 700 - prefix.length - 3);
  const variable4 = sanitizeTemplateVariable(
    [prefix, flatSummary.slice(0, room)].filter(Boolean).join(" · "), 700);
  return {
    body,
    contentVariables: {
      "1": sanitizeTemplateVariable(input.contact, 160),
      "2": sanitizeTemplateVariable(input.roamreadyNumber, 40),
      "3": sanitizeTemplateVariable(`${when} · ${duration}`, 100),
      "4": variable4,
    },
  };
}

export function formatWhatsAppCallSummary(input: {
  record: SummarySessionLike;
  summary: string;
  lang: "vi" | "en";
}): { body: string; contentVariables: Record<string, string> } {
  const { record, lang } = input;
  const endedAt = record.endedAt ?? record.startedAt;
  return formatGenericCallSummary({
    lang,
    contact: record.from || record.maskedFrom ||
      (lang === "vi" ? "Không rõ" : "Unknown"),
    roamreadyNumber: record.calledNumber ||
      (lang === "vi" ? "Không rõ" : "Unknown"),
    startedAt: record.startedAt,
    durationSeconds: Math.max(0, (endedAt - record.startedAt) / 1000),
    direction: "inbound",
    outcome: outcomeText(record, lang),
    summary: input.summary,
  });
}

export function outboundOutcomeText(
  snapshot: OutboundSummarySnapshot,
  lang: "vi" | "en",
): string {
  if (isMachineAnsweredBy(snapshot.answeredBy) ||
      normalizedCallStatus(snapshot.contactStatus) === "voicemail") {
    return lang === "vi"
      ? "Vào hộp thư thoại/máy trả lời (AMD), chưa gặp người thật."
      : "Reached voicemail/an answering machine (AMD); no human conversation.";
  }
  if (normalizedCallStatus(snapshot.contactStatus) === "opted_out") {
    return lang === "vi"
      ? "Liên hệ yêu cầu ngừng gọi; đã đưa vào danh sách không gọi lại."
      : "Contact asked to stop calling; added to the do-not-call list.";
  }
  if (outboundContactTurns(snapshot).length > 0) {
    return lang === "vi" ? "Đã bắt máy và trò chuyện."
      : "Answered and had a conversation.";
  }
  if (/human/i.test(snapshot.answeredBy)) {
    return lang === "vi"
      ? "Đã bắt máy nhưng chưa có transcript rõ."
      : "Answered, but no clear transcript.";
  }
  return lang === "vi"
    ? "Đã bắt máy nhưng chưa rõ người hay máy trả lời."
    : "Answered, but unclear whether a human or a machine picked up.";
}

export function whatsappOutboundSummaryPrompt(
  snapshot: OutboundSummarySnapshot,
  lang: "vi" | "en",
): string {
  const transcript = snapshot.transcript.slice(-80)
    .map((turn) =>
      `${turn.speaker === "contact" ? "Contact" : "Agent"}: ${turn.text.slice(0, 500)}`)
    .join("\n").slice(0, 9000);
  const purpose = snapshot.contactPurpose || snapshot.campaignPurpose;
  return [
    "Summarize this outbound call for the campaign owner.",
    "Write the summary in the exact language the contact spoke " +
    "in the transcript (Lee 21/12/2026); if the contact mixed " +
    "languages, use their main language. Do not translate it.",
    "RoamReady placed the call; the contact did not call in.",
    purpose ? `Call purpose: ${purpose.slice(0, 300)}` : "",
    "Use 2-4 very short bullet lines. Cover only facts in the transcript:",
    "what the contact said/decided, any promise, and the next action.",
    "Never invent names, prices, dates, phone numbers or facts.",
    "Do not include the contact/RoamReady number, campaign or call time; RoamReady adds those.",
    "",
    "Transcript:",
    transcript,
  ].filter(Boolean).join("\n");
}

export function fallbackOutboundCallSummary(
  snapshot: OutboundSummarySnapshot,
  lang: "vi" | "en",
): string {
  if (isMachineAnsweredBy(snapshot.answeredBy) ||
      normalizedCallStatus(snapshot.contactStatus) === "voicemail") {
    return lang === "vi"
      ? "• Chưa gặp được người thật; cuộc gọi vào hộp thư thoại.\n• Việc tiếp theo: gọi lại sau hoặc nhắn tin cho liên hệ nếu phù hợp."
      : "• No human reached; the call went to voicemail.\n• Next: call back later or message the contact if appropriate.";
  }
  if (normalizedCallStatus(snapshot.contactStatus) === "opted_out") {
    return lang === "vi"
      ? "• Liên hệ yêu cầu ngừng gọi.\n• Việc tiếp theo: không gọi lại số này."
      : "• The contact asked to stop calling.\n• Next: do not call this number again.";
  }
  const contactTurns = outboundContactTurns(snapshot);
  if (contactTurns.length) {
    const said = contactTurns.map((turn) => turn.text.trim()).join(" ")
      .replace(/\s+/g, " ").slice(0, 180);
    return lang === "vi"
      ? `• Liên hệ nói: ${said}\n• Việc tiếp theo: kiểm tra transcript trong dashboard và xử lý/gọi lại nếu cần.`
      : `• Contact said: ${said}\n• Next: check the dashboard transcript and follow up/call back if needed.`;
  }
  return lang === "vi"
    ? "• Cuộc gọi đã bắt máy nhưng transcript chưa đủ rõ để tóm tắt.\n• Việc tiếp theo: kiểm tra transcript trong dashboard và gọi lại nếu cần."
    : "• The call was answered but the transcript is not clear enough to summarize.\n• Next: check the dashboard transcript and call back if needed.";
}

export function formatOutboundWhatsAppCallSummary(input: {
  snapshot: OutboundSummarySnapshot;
  summary: string;
  lang: "vi" | "en";
}): { body: string; contentVariables: Record<string, string> } {
  const { snapshot, lang } = input;
  // Cap the name so the full number always fits variable 1.
  const contact = [snapshot.contactName.trim().slice(0, 90),
    snapshot.contactPhone]
    .filter(Boolean).join(" ") || (lang === "vi" ? "Không rõ" : "Unknown");
  const startedAt = snapshot.startedAt ??
    ((snapshot.endedAt ?? Date.now()) - snapshot.durationSeconds * 1000);
  const durationSeconds = snapshot.durationSeconds > 0
    ? snapshot.durationSeconds
    : Math.max(0, ((snapshot.endedAt ?? startedAt) - startedAt) / 1000);
  return formatGenericCallSummary({
    lang,
    contact,
    roamreadyNumber: snapshot.fromNumber ||
      (lang === "vi" ? "Không rõ" : "Unknown"),
    startedAt,
    durationSeconds,
    direction: "outbound",
    outcome: outboundOutcomeText(snapshot, lang),
    campaignName: snapshot.campaignName,
    purpose: snapshot.contactPurpose || snapshot.campaignPurpose,
    summary: input.summary,
  });
}

export function sanitizeTemplateVariable(raw: string, max = 700): string {
  return raw.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ")
    .trim().slice(0, max);
}

export function whatsappWindowOpen(
  lastInboundAt: number | undefined,
  now: number,
): boolean {
  return Boolean(lastInboundAt && now - lastInboundAt < WHATSAPP_WINDOW_MS &&
    lastInboundAt <= now);
}

export type WhatsAppDeliveryMode = "freeform" | "template" | "blocked_window";

export function whatsappDeliveryMode(input: {
  lastInboundAt?: number;
  now: number;
  contentSid?: string;
}): WhatsAppDeliveryMode {
  if (whatsappWindowOpen(input.lastInboundAt, input.now)) return "freeform";
  return validWhatsAppContentSid(input.contentSid) ? "template" : "blocked_window";
}

export function validWhatsAppContentSid(raw: unknown): boolean {
  return typeof raw === "string" && /^HX[0-9a-fA-F]{32}$/.test(raw.trim());
}

/**
 * Pick the approved template for the summary's language. The legacy
 * var holds the Vietnamese template; English summaries use the _EN
 * var when configured and fall back to the legacy one otherwise, so
 * delivery never regresses while only one template exists.
 */
export function selectWhatsAppSummaryContentSid(
  lang: "vi" | "en",
  sids: { legacy?: string; en?: string },
): string | undefined {
  const legacy = sids.legacy?.trim() || undefined;
  const en = sids.en?.trim() || undefined;
  return lang === "en" ? (en ?? legacy) : legacy;
}

export function parseCallSummaryCommand(
  text: string,
): "enable" | "disable" | null {
  const normalized = text.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  // The verb must lead the command: "bat tom tat..." contains the
  // word "tat" inside "tom tat" and must not parse as disable.
  if (/^(tat|dung|ngung|stop|disable|turn off|opt out)\b/.test(normalized) &&
      /(tom tat cuoc goi|call summar)/.test(normalized)) {
    return "disable";
  }
  if (/^(bat|mo|enable|turn on|opt in|resume)\b/.test(normalized) &&
      /(tom tat cuoc goi|call summar)/.test(normalized)) {
    return "enable";
  }
  return null;
}

function jitteredDelay(delay: number, random: () => number): number {
  const ratio = Math.max(0, Math.min(1, random()));
  return Math.round(delay * (1 + ratio * 0.2));
}

export function nextSummaryRetryAt(
  attempts: number,
  now: number,
  random: () => number = () => 0,
): number | null {
  if (attempts >= WHATSAPP_SUMMARY_MAX_ATTEMPTS) return null;
  const delays = [60_000, 5 * 60_000, 30 * 60_000];
  return now + jitteredDelay(
    delays[Math.min(Math.max(attempts - 1, 0), delays.length - 1)]!, random);
}

/**
 * Where a failed send goes next. 63016 (outside the 24h window)
 * and any template-mode failure (template pending/rejected, bad
 * variables, Meta rejection) queue as blocked_window: bounded
 * template retries with backoff, and still deliverable free-form
 * the moment the owner next messages RoamReady. A queued summary
 * is never reported as sent. Other free-form failures keep the
 * short bounded retry schedule.
 */
const WHATSAPP_RATE_LIMIT_CODES = new Set([
  20429, // Twilio API rate limit
  63018, // WhatsApp rate limit exceeded
  63038, // WhatsApp daily limit reached
  130429, 131048, 131056, 131057, // Meta throttling / pair / account limits
]);
const WHATSAPP_PERMANENT_CODES = new Set([
  21211, // invalid phone number
  21614, // not a mobile number
  63003, // channel not found
  63024, // invalid WhatsApp recipient
]);

export function isWhatsAppRateLimitError(input: {
  twilioCode?: number;
  error?: string;
}): boolean {
  if (input.twilioCode && WHATSAPP_RATE_LIMIT_CODES.has(input.twilioCode)) {
    return true;
  }
  return /\b429\b|rate.?limit|too many requests|throttl|messaging limit|pair rate/i
    .test(input.error ?? "");
}

export function classifyWhatsAppDeliveryError(input: {
  mode: WhatsAppDeliveryMode;
  twilioCode?: number;
  error?: string;
}): "blocked_window" | "failed" | "rate_limited" | "permanent" {
  if (isWhatsAppRateLimitError(input)) return "rate_limited";
  if (input.twilioCode && WHATSAPP_PERMANENT_CODES.has(input.twilioCode)) {
    return "permanent";
  }
  if (input.twilioCode === 63016) return "blocked_window";
  if (input.mode === "template") return "blocked_window";
  return "failed";
}

export function nextTemplateRetryAt(
  attempts: number,
  now: number,
  random: () => number = () => 0,
): number | null {
  if (attempts >= WHATSAPP_SUMMARY_MAX_TEMPLATE_ATTEMPTS) return null;
  const delays = [
    5 * 60_000, 15 * 60_000, 60 * 60_000, 3 * 60 * 60_000,
    6 * 60 * 60_000, 12 * 60 * 60_000, 24 * 60 * 60_000,
  ];
  return now + jitteredDelay(
    delays[Math.min(Math.max(attempts - 1, 0), delays.length - 1)]!, random);
}
