/**
 * Outbound AI calling campaigns (admin, plus regular users when the
 * admin "Show Call tab for users" toggle is on).
 *
 * Pure CSV / campaign state logic. The registry Durable Object owns
 * persistence and the queue; Twilio is only called from the Worker
 * after the campaign owner explicitly starts a campaign. Uploading
 * a CSV never dials anyone.
 */
import { phoneCountryLanguage } from "./number-prefix.js";
import { callRulesPrompt } from "./call-rules.js";

export type OutboundCampaignStatus =
  | "draft" | "running" | "paused" | "stopped" | "completed";
export type OutboundContactStatus =
  | "queued" | "dialing" | "ringing" | "in_progress" | "retry"
  | "completed" | "no_answer" | "busy" | "failed" | "canceled"
  | "voicemail" | "opted_out" | "suppressed" | "skipped";

export interface OutboundTranscriptTurn {
  speaker: "agent" | "contact";
  text: string;
  at: number;
}

export interface OutboundContact {
  id: string;
  row: number;
  name: string;
  phone: string;
  language: string;
  purpose: string;
  notes: string;
  consent: boolean | null;
  timezone: string;
  scheduledAt: number | null;
  status: OutboundContactStatus;
  attempts: number;
  nextAttemptAt: number | null;
  callSid: string;
  lastStatus: string;
  lastError: string;
  answeredBy: string;
  durationSeconds: number;
  startedAt: number | null;
  endedAt: number | null;
  /** Relay call_ended seen for the current attempt (transcript final). */
  relayEndedAt: number | null;
  /** Terminal Twilio status callback seen for the current attempt. */
  statusTerminalAt: number | null;
  transcript: OutboundTranscriptTurn[];
  /** Customer outcome classification for the results popup:
   * closed | needs_advice | refused | no_answer | wrong_number |
   * voicemail | pending | other. "" = not classified yet. */
  outcome: string;
  outcomeNote: string;
  /** Test-call contact: never dialed by the campaign queue. */
  isTest?: boolean;
  /** Auto call summary shown under Live transcript. */
  callSummary?: string;
  /** Twilio Lookup line type: mobile/landline/voip/unknown. */
  lineType?: string;
  /** Checkbox selection in Line types popup; false = do not call. */
  selectedForCall?: boolean;
  /** Attempt number already counted toward the daily
   * conversation limit, so transcript/status callbacks for the
   * same attempt count exactly once. */
  conversationCountedAttempt?: number;
}

/** Per-campaign information document the AI agent uses to advise
 * customers on THIS campaign's calls. Separate from the system
 * Knowledge documents; each campaign carries its own set. */
export interface OutboundCampaignDocument {
  id: string;
  name: string;
  text: string;
  addedAt: number;
}

export interface OutboundCampaign {
  id: string;
  /**
   * Account that created the campaign; receives its WhatsApp call
   * summaries. Empty on campaigns created before owner tracking:
   * those fall back to a configured admin only, never to a user.
   */
  ownerSub: string;
  name: string;
  fileName: string;
  purpose: string;
  fromNumber: string;
  status: OutboundCampaignStatus;
  concurrency: number;
  maxAttempts: number;
  /** Random gap between consecutive dials, seconds (min–max).
   * 0/0 = dial as soon as a slot frees. */
  delayMinSeconds: number;
  delayMaxSeconds: number;
  /** Earliest time the next dial may start (set after each dial). */
  nextDialAt: number | null;
  /** Max CONVERSATIONS per day (campaign timezone); 0 =
   * unlimited. Only a call where the contact actually speaks
   * counts — wrong-number/failed/no-answer/busy/voicemail and
   * answered-but-silent calls do not (Lee 22/12/2026). */
  dailyCallLimit: number;
  dialDayKey: string;
  /** Conversations counted on dialDayKey. */
  dialsToday: number;
  /** 3 = dialsToday counts conversations only. Older stores
   * counted every dial (v1) or answered calls (v2) and are
   * recomputed on load. */
  dialCountVersion?: number;
  windowStart: string;
  windowEnd: string;
  defaultTimezone: string;
  /** ElevenLabs voice id for this campaign's AI agent, or "" to use
   * the account/system voice. */
  voice: string;
  /** Advising language: HARD-FIXED to English (US) (Lee
   * 22/12/2026 — target customers speak English, Vietnamese is
   * only for his own testing). Stored campaigns normalize to
   * "en-US" on load; the phone prefix still distinguishes the
   * greeting (+84 Vietnamese for testing, +81 Japanese, …) and
   * the customer's actual spoken language always wins. */
  language: string;
  /** AI agent name for this campaign, or "" to use the account/
   * system agent name (Lee 21/12/2026). */
  agentName: string;
  /** Custom opening greeting spoken first, or "" for default. */
  greeting: string;
  consentConfirmedAt: number | null;
  consentConfirmedBy: string;
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  completedAt: number | null;
  contacts: OutboundContact[];
  documents: OutboundCampaignDocument[];
}

export interface OutboundStore {
  campaigns: OutboundCampaign[];
  suppression: string[];
}

export interface OutboundCsvError {
  row: number;
  phone: string;
  error: string;
}

export interface OutboundCsvPreview {
  contacts: OutboundContact[];
  errors: OutboundCsvError[];
  duplicates: OutboundCsvError[];
  totalRows: number;
  estimatedCostPerMinuteUsd: number;
  estimatedTwoMinuteCostUsd: number;
  /** Credits estimate at 20 credits/min, 2 minutes/contact. */
  estimatedTwoMinuteCredits: number;
}

export const OUTBOUND_MAX_CSV_BYTES = 512 * 1024;
export const OUTBOUND_MAX_CONTACTS = 500;
/** Per-owner campaign cap (admin and each user separately). */
export const OUTBOUND_MAX_CAMPAIGNS = 30;
/** Hard global ceiling across all owners in the DO store. */
export const OUTBOUND_MAX_CAMPAIGNS_TOTAL = 500;
export const OUTBOUND_MAX_DOCUMENTS = 10;
export const OUTBOUND_MAX_DOCUMENT_NAME_CHARS = 120;
export const OUTBOUND_MAX_DOCUMENT_CHARS = 100_000;
export const OUTBOUND_MAX_DOCUMENTS_TOTAL_CHARS = 300_000;
/** Prompt budget for campaign documents on a live call. Trimmed
 * 24k -> 23k (22/12/2026) to make room for the hard language rule
 * that must follow the documents in every prompt. */
export const OUTBOUND_DOCUMENT_PROMPT_CHARS = 23_000;

/**
 * Who may call an outbound action. Admin always; a signed-in regular
 * user only while the admin toggle (outboundForUsers) is on. The
 * toggle itself ("user-access") is admin-only regardless.
 */
export function outboundAccessAllowed(input: {
  isAdmin: boolean;
  signedIn: boolean;
  enabledForUsers: boolean;
  action: string;
}): boolean {
  if (input.isAdmin) return true;
  if (input.action === "user-access" ||
      input.action.startsWith("rules-")) return false;
  return input.signedIn && input.enabledForUsers;
}

/** Each account sees only its own campaigns — admin included
 * (Lee 21/12/2026); legacy ownerless campaigns stay admin-only. */
export function outboundCampaignVisibleTo(
  campaign: Pick<OutboundCampaign, "ownerSub">,
  isAdmin: boolean,
  sub: string,
): boolean {
  return campaign.ownerSub ? (Boolean(sub) && campaign.ownerSub === sub) : isAdmin;
}

export function visibleOutboundCampaigns(
  campaigns: OutboundCampaign[],
  isAdmin: boolean,
  sub: string,
): OutboundCampaign[] {
  return campaigns.filter((c) => outboundCampaignVisibleTo(c, isAdmin, sub));
}

/**
 * Keep the newest `perOwner` campaigns per owner (legacy ownerless
 * campaigns share one bucket) so one user's campaigns can never
 * slice away another owner's, with a hard global ceiling.
 * Input order is newest-first, as stored.
 */
/**
 * Caller-number scoping: each account may only call from its own
 * purchased numbers. Admin: hotline/setup + admin-owned numbers,
 * never a user-owned number. User: only numbers recorded under
 * their own account.
 */
export function outboundCallerAllowed(input: {
  isAdmin: boolean;
  from: string;
  adminNumbers: string[];
  userOwnedNumbers: string[];
  ownNumbers: string[];
}): boolean {
  if (!input.from) return false;
  if (input.isAdmin) {
    return input.adminNumbers.includes(input.from) &&
      !input.userOwnedNumbers.includes(input.from);
  }
  return input.ownNumbers.includes(input.from);
}

export function sliceOutboundCampaigns(
  campaigns: OutboundCampaign[],
  perOwner: number = OUTBOUND_MAX_CAMPAIGNS,
  total: number = OUTBOUND_MAX_CAMPAIGNS_TOTAL,
): OutboundCampaign[] {
  const counts = new Map<string, number>();
  const kept: OutboundCampaign[] = [];
  for (const campaign of campaigns) {
    const owner = campaign.ownerSub || "";
    const count = counts.get(owner) ?? 0;
    if (count >= perOwner) continue;
    counts.set(owner, count + 1);
    kept.push(campaign);
    if (kept.length >= total) break;
  }
  return kept;
}


const HEADER_ALIASES: Record<string, string> = {
  name: "name", full_name: "name", fullname: "name", customer: "name",
  customer_name: "name", contact: "name", contact_name: "name",
  "họ tên": "name", "ho ten": "name", "tên": "name", ten: "name",
  phone: "phone", phone_number: "phone", phonenumber: "phone",
  mobile: "phone", telephone: "phone", number: "phone",
  "số điện thoại": "phone", "so dien thoai": "phone", sdt: "phone",
  language: "language", lang: "language", "ngôn ngữ": "language",
  "ngon ngu": "language",
  purpose: "purpose", reason: "purpose", goal: "purpose",
  "mục đích": "purpose", "muc dich": "purpose",
  notes: "notes", note: "notes", context: "notes",
  "ghi chú": "notes", "ghi chu": "notes",
  consent: "consent", consented: "consent", opt_in: "consent",
  optin: "consent", permission: "consent",
  "đồng ý": "consent", "dong y": "consent",
  timezone: "timezone", time_zone: "timezone", tz: "timezone",
  "múi giờ": "timezone", "mui gio": "timezone",
  scheduled_at: "scheduledAt", schedule: "scheduledAt",
  scheduled: "scheduledAt", call_at: "scheduledAt",
  appointment_at: "scheduledAt", "lịch gọi": "scheduledAt",
  "lich goi": "scheduledAt",
};

function cleanText(raw: unknown, max: number): string {
  return typeof raw === "string"
    ? raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

function cleanDocumentText(raw: unknown): string {
  return typeof raw === "string"
    ? raw.replace(/\r\n?/g, "\n")
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
      .trim()
    : "";
}

export type OutboundDocumentsResult =
  | { ok: true; documents: OutboundCampaignDocument[] }
  | { ok: false; error: string };

/**
 * Validate a full document set for a campaign (create / docs-add
 * after appending). Strict: any cap violation rejects the whole set
 * with a clear error so nothing is silently truncated on save.
 */
export function normalizeOutboundDocuments(
  raw: unknown,
  opts: { now?: number } = {},
): OutboundDocumentsResult {
  if (raw === undefined || raw === null) return { ok: true, documents: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Documents must be a list." };
  }
  if (raw.length > OUTBOUND_MAX_DOCUMENTS) {
    return { ok: false,
      error: `Too many documents: max ${OUTBOUND_MAX_DOCUMENTS} per campaign.` };
  }
  const now = opts.now ?? Date.now();
  const documents: OutboundCampaignDocument[] = [];
  let total = 0;
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i] as Partial<OutboundCampaignDocument> | null;
    if (!entry || typeof entry !== "object") {
      return { ok: false, error: "Each document needs a name and text." };
    }
    const name = cleanText(entry.name, OUTBOUND_MAX_DOCUMENT_NAME_CHARS);
    const text = cleanDocumentText(entry.text);
    if (!name || !text) {
      return { ok: false, error: "Each document needs a name and text." };
    }
    if (text.length > OUTBOUND_MAX_DOCUMENT_CHARS) {
      return { ok: false,
        error: `Document "${name}" is too large: max ` +
          `${OUTBOUND_MAX_DOCUMENT_CHARS.toLocaleString()} characters per document.` };
    }
    total += text.length;
    if (total > OUTBOUND_MAX_DOCUMENTS_TOTAL_CHARS) {
      return { ok: false,
        error: `Documents are too large together: max ` +
          `${OUTBOUND_MAX_DOCUMENTS_TOTAL_CHARS.toLocaleString()} characters per campaign.` };
    }
    documents.push({
      id: cleanText(entry.id, 80) || `doc-${now}-${i}`,
      name,
      text,
      addedAt: Number.isFinite(entry.addedAt) && Number(entry.addedAt) > 0
        ? Number(entry.addedAt) : now,
    });
  }
  // Duplicate ids would break delete-by-id; make them unique.
  const seen = new Set<string>();
  for (const doc of documents) {
    let id = doc.id;
    let n = 2;
    while (seen.has(id)) id = `${doc.id}-${n++}`;
    doc.id = id;
    seen.add(id);
  }
  return { ok: true, documents };
}

/** Lenient parse for stored documents: keep the valid prefix within
 * caps instead of dropping everything on a legacy/oversized entry. */
function parseOutboundDocuments(raw: unknown): OutboundCampaignDocument[] {
  if (!Array.isArray(raw)) return [];
  const documents: OutboundCampaignDocument[] = [];
  let total = 0;
  for (const entry of raw.slice(0, OUTBOUND_MAX_DOCUMENTS)) {
    if (!entry || typeof entry !== "object") continue;
    const x = entry as Partial<OutboundCampaignDocument>;
    const name = cleanText(x.name, OUTBOUND_MAX_DOCUMENT_NAME_CHARS);
    const text = cleanDocumentText(x.text)
      .slice(0, OUTBOUND_MAX_DOCUMENT_CHARS);
    if (!name || !text) continue;
    const room = OUTBOUND_MAX_DOCUMENTS_TOTAL_CHARS - total;
    if (room <= 0) break;
    const kept = text.slice(0, room);
    total += kept.length;
    documents.push({
      id: cleanText(x.id, 80) || `doc-${documents.length}`,
      name,
      text: kept,
      addedAt: Number.isFinite(x.addedAt) ? Number(x.addedAt) : 0,
    });
  }
  return documents;
}

/** Metadata-only view for state payloads (full text stays server-side). */
export function outboundDocumentMeta(doc: OutboundCampaignDocument) {
  return {
    id: doc.id,
    name: doc.name,
    chars: doc.text.length,
    addedAt: doc.addedAt,
    preview: doc.text.replace(/\s+/g, " ").trim().slice(0, 200),
  };
}

/** Full-text view for the envelope popup (Lee 23/12/2026): fetched on
 * demand for one document, or every document of the campaign when no
 * docId is given. Caller must have passed the ownership check
 * (outboundCampaignVisibleTo) before calling this. */
export function outboundDocumentsForView(
  campaign: Pick<OutboundCampaign, "documents">,
  docId?: unknown,
): { ok: true; documents: Array<{
  id: string; name: string; text: string; chars: number; addedAt: number;
}> } | { ok: false; error: string } {
  const docs = campaign.documents ?? [];
  const wanted = typeof docId === "string" && docId ? docId : "";
  const picked = wanted ? docs.filter((d) => d.id === wanted) : docs;
  if (wanted && !picked.length) {
    return { ok: false, error: "Document not found." };
  }
  return {
    ok: true,
    documents: picked.map((d) => ({
      id: d.id, name: d.name, text: d.text,
      chars: d.text.length, addedAt: d.addedAt,
    })),
  };
}

export function normalizeOutboundPhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let value = raw.trim().replace(/[\s().-]/g, "");
  if (value.startsWith("00")) value = "+" + value.slice(2);
  return /^\+[1-9]\d{6,14}$/.test(value) ? value : null;
}

export function normalizeOutboundLanguage(raw: unknown): string {
  const value = cleanText(raw, 20).replace("_", "-");
  const lower = value.toLowerCase();
  const map: Record<string, string> = {
    vi: "vi-VN", vietnamese: "vi-VN", "tiếng việt": "vi-VN",
    en: "en-US", english: "en-US", "en-us": "en-US", "en-gb": "en-GB",
    "en-au": "en-AU", "en-ca": "en-CA", fr: "fr-FR", es: "es-ES",
    de: "de-DE", ja: "ja-JP", ko: "ko-KR", zh: "zh-CN",
    pt: "pt-BR", hi: "hi-IN",
  };
  if (map[lower]) return map[lower];
  return /^[a-z]{2,3}-[A-Z]{2}$/.test(value) ? value : "";
}

/** Language the agent advises this contact in: the phone prefix
 * always wins (Lee 22/12/2026: target customers speak English,
 * Vietnamese is only for his own testing). +1 is always English
 * even if campaign/contact/profile say Vietnamese; +84 is
 * Vietnamese for testing. Unknown prefix defaults to English.
 * `fallback` is kept for call-site compatibility only. */
export const OUTBOUND_ADVISING_LANGUAGE = "en-US";

export function outboundContactLanguage(
  contact: Pick<OutboundContact, "language"> &
    Partial<Pick<OutboundContact, "phone">>,
  campaign: Pick<OutboundCampaign, "language">,
  fallback = "",
): string {
  void contact.language; void campaign; void fallback;
  return phoneCountryLanguage(contact.phone || "") ||
    OUTBOUND_ADVISING_LANGUAGE;
}

export function validOutboundTimezone(raw: unknown): string {
  const value = cleanText(raw, 80);
  if (!value) return "";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return "";
  }
}

/** Campaign voice must be one of the dashboard voices (ElevenLabs
 * ids with -v4) or "" for the account/system default. */
export const OUTBOUND_VOICES = [
  "cgSgspJ2msm6clMCkdW9-v4", "21m00Tcm4TlvDq8ikWAM-v4",
  "EXAVITQu4vr4xnSDxMaL-v4", "ZF6FPAbjXT4488VcRRnw-v4",
  "ErXwobaYiN019PkySvjV-v4", "pNInz6obpgDQGcFmaJgB-v4",
  "TxGEqnHWrfWFTfGW9XjX-v4", "foH7s9fX31wFFH2yqrFa-v4",
] as const;
export function validOutboundVoice(raw: unknown): string {
  return typeof raw === "string" &&
    (OUTBOUND_VOICES as readonly string[]).includes(raw.trim())
    ? raw.trim() : "";
}

export function parseConsent(raw: unknown): boolean | null {
  const value = cleanText(raw, 30).toLowerCase();
  if (!value) return null;
  if (["yes", "y", "true", "1", "ok", "consented", "opt-in", "opt in",
    "đồng ý", "dong y", "có", "co"].includes(value)) return true;
  if (["no", "n", "false", "0", "opt-out", "opt out", "refused",
    "không", "khong", "từ chối", "tu choi"].includes(value)) return false;
  return null;
}

/** Small RFC4180-style CSV parser: quotes, escaped quotes, CRLF, BOM. */
export function parseCsvRows(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.replace(/\r$/, ""));
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.replace(/\r$/, ""));
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

export function estimatedOutboundCostPerMinute(phone: string): number {
  // Twilio voice leg + Conversation Relay ($0.07) + LLM reserve
  // ($0.01). Vietnam uses the high end checked in Lee's account.
  if (/^\+1\d{10}$/.test(phone)) return 0.094;
  if (phone.startsWith("+84")) return 0.288;
  if (phone.startsWith("+44")) return 0.111;
  if (phone.startsWith("+61")) return 0.155;
  return 0.18;
}

export function previewOutboundCsv(
  csvText: unknown,
  opts: { suppression?: string[]; idPrefix?: string } = {},
): { ok: true; preview: OutboundCsvPreview } | { ok: false; error: string } {
  if (typeof csvText !== "string" || !csvText.trim()) {
    return { ok: false, error: "CSV file is empty." };
  }
  if (new TextEncoder().encode(csvText).length > OUTBOUND_MAX_CSV_BYTES) {
    return { ok: false, error: "CSV file is larger than 512 KB." };
  }
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return { ok: false, error: "CSV needs a header row and at least one contact." };
  }
  const headers = rows[0].map((h) => {
    const key = h.trim().toLowerCase().replace(/[\s-]+/g, "_");
    return HEADER_ALIASES[key] ?? HEADER_ALIASES[h.trim().toLowerCase()] ?? "";
  });
  if (!headers.includes("phone")) {
    return {
      ok: false,
      error: "CSV must include a phone column. Supported: name, phone, language, purpose, notes, consent, timezone, scheduled_at.",
    };
  }
  if (rows.length - 1 > OUTBOUND_MAX_CONTACTS) {
    return { ok: false, error: `CSV is limited to ${OUTBOUND_MAX_CONTACTS} contacts.` };
  }
  const suppression = new Set((opts.suppression ?? []).map((n) => normalizeOutboundPhone(n)).filter(Boolean));
  const seen = new Map<string, number>();
  const contacts: OutboundContact[] = [];
  const errors: OutboundCsvError[] = [];
  const duplicates: OutboundCsvError[] = [];
  const prefix = cleanText(opts.idPrefix, 40) || "contact";

  rows.slice(1).forEach((cells, index) => {
    const rowNumber = index + 2;
    const get = (field: string): string => {
      const at = headers.indexOf(field);
      return at >= 0 ? cleanText(cells[at] ?? "", field === "notes" || field === "purpose" ? 1000 : 200) : "";
    };
    const rawPhone = get("phone");
    const phone = normalizeOutboundPhone(rawPhone);
    if (!phone) {
      errors.push({
        row: rowNumber, phone: rawPhone,
        error: "Invalid phone. Use international E.164 format, e.g. +14155550123 or +84912345678.",
      });
      return;
    }
    if (seen.has(phone)) {
      duplicates.push({
        row: rowNumber, phone,
        error: `Duplicate of row ${seen.get(phone)}.`,
      });
      return;
    }
    seen.set(phone, rowNumber);
    const consent = parseConsent(get("consent"));
    if (consent === false) {
      errors.push({ row: rowNumber, phone, error: "Consent is marked no/opt-out." });
      return;
    }
    if (suppression.has(phone)) {
      errors.push({ row: rowNumber, phone, error: "Number is on the suppression/opt-out list." });
      return;
    }
    const rawTimezone = get("timezone");
    const timezone = validOutboundTimezone(rawTimezone);
    if (rawTimezone && !timezone) {
      errors.push({ row: rowNumber, phone, error: `Invalid timezone: ${rawTimezone}` });
      return;
    }
    const rawScheduled = get("scheduledAt");
    let scheduledAt: number | null = null;
    if (rawScheduled) {
      const parsed = Date.parse(rawScheduled);
      if (!Number.isFinite(parsed)) {
        errors.push({ row: rowNumber, phone, error: `Invalid scheduled_at: ${rawScheduled}` });
        return;
      }
      scheduledAt = parsed;
    }
    contacts.push({
      id: `${prefix}-${rowNumber}-${phone.replace(/\D/g, "").slice(-6)}`,
      row: rowNumber,
      name: get("name"),
      phone,
      language: normalizeOutboundLanguage(get("language")),
      purpose: get("purpose"),
      notes: get("notes"),
      consent,
      timezone,
      scheduledAt,
      status: "queued",
      attempts: 0,
      nextAttemptAt: scheduledAt,
      callSid: "",
      lastStatus: "",
      lastError: "",
      answeredBy: "",
      durationSeconds: 0,
      startedAt: null,
      endedAt: null,
      relayEndedAt: null,
      statusTerminalAt: null,
      transcript: [],
      outcome: "",
      outcomeNote: "",
    });
  });

  const perMinute = contacts.reduce(
    (sum, c) => sum + estimatedOutboundCostPerMinute(c.phone), 0);
  return {
    ok: true,
    preview: {
      contacts,
      errors,
      duplicates,
      totalRows: rows.length - 1,
      estimatedCostPerMinuteUsd: Number(perMinute.toFixed(4)),
      estimatedTwoMinuteCostUsd: Number((perMinute * 2).toFixed(4)),
      estimatedTwoMinuteCredits: contacts.length * 2 * 20,
    },
  };
}

function intInRange(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

function validWindowTime(raw: unknown, fallback: string): string {
  return typeof raw === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw)
    ? raw : fallback;
}

export function normalizeOutboundDelay(
  minRaw?: unknown, maxRaw?: unknown,
): { delayMinSeconds: number; delayMaxSeconds: number } {
  const min = intInRange(minRaw, 45, 0, 3600);
  let max = intInRange(maxRaw, 120, 0, 3600);
  // Lee (21/12/2026): max may only be adjusted upward from 120s.
  if (max < 120) max = 120;
  return {
    delayMinSeconds: Math.min(min, max),
    delayMaxSeconds: Math.max(min, max),
  };
}

/** Random gap (ms) before the next dial, within the campaign's
 * configured min–max seconds. 0 when no delay is configured. */
export function outboundRandomDelayMs(
  campaign: Pick<OutboundCampaign, "delayMinSeconds" | "delayMaxSeconds">,
  random: () => number = Math.random,
): number {
  const min = campaign.delayMinSeconds ?? 0;
  const max = campaign.delayMaxSeconds ?? 0;
  if (max <= 0) return 0;
  const lo = Math.min(min, max);
  return Math.round((lo + random() * (max - lo)) * 1000);
}

export function createOutboundCampaign(input: {
  id: string;
  ownerSub?: unknown;
  name?: unknown;
  fileName?: unknown;
  purpose?: unknown;
  fromNumber?: unknown;
  concurrency?: unknown;
  maxAttempts?: unknown;
  delayMinSeconds?: unknown;
  delayMaxSeconds?: unknown;
  dailyCallLimit?: unknown;
  windowStart?: unknown;
  windowEnd?: unknown;
  defaultTimezone?: unknown;
  voice?: unknown;
  language?: unknown;
  agentName?: unknown;
  greeting?: unknown;
  contacts: OutboundContact[];
  documents?: unknown;
  now?: number;
}): OutboundCampaign {
  const now = input.now ?? Date.now();
  const fromNumber = normalizeOutboundPhone(
    typeof input.fromNumber === "string" ? input.fromNumber : "",
  ) ?? "";
  return {
    id: input.id,
    ownerSub: cleanText(input.ownerSub, 160),
    name: cleanText(input.name, 120) || "Outbound call campaign",
    fileName: cleanText(input.fileName, 200),
    purpose: cleanText(input.purpose, 1000),
    fromNumber,
    status: "draft",
    concurrency: intInRange(input.concurrency, 1, 1, 3),
    maxAttempts: intInRange(input.maxAttempts, 2, 1, 3),
    ...normalizeOutboundDelay(input.delayMinSeconds, input.delayMaxSeconds),
    nextDialAt: null,
    dailyCallLimit: intInRange(input.dailyCallLimit, 100, 0, 500),
    dialDayKey: "",
    dialsToday: 0,
    dialCountVersion: 3,
    windowStart: validWindowTime(input.windowStart, "08:00"),
    windowEnd: validWindowTime(input.windowEnd, "17:00"),
    defaultTimezone: validOutboundTimezone(input.defaultTimezone) || "Asia/Ho_Chi_Minh",
    voice: validOutboundVoice(input.voice),
    language: OUTBOUND_ADVISING_LANGUAGE,
    agentName: cleanText(input.agentName, 60),
    greeting: cleanText(input.greeting, 600),
    consentConfirmedAt: null,
    consentConfirmedBy: "",
    createdAt: now,
    updatedAt: now,
    startedAt: null,
    completedAt: null,
    contacts: input.contacts,
    documents: (() => {
      const result = normalizeOutboundDocuments(input.documents, { now });
      return result.ok ? result.documents : [];
    })(),
  };
}

/** Edit a saved campaign's settings (not contacts/documents/status).
 * Same normalization as create; caller-number ownership is checked
 * by the caller before applying. */
export function applyOutboundCampaignSettings(
  campaign: OutboundCampaign,
  input: {
    name?: unknown; purpose?: unknown; fromNumber?: unknown;
    concurrency?: unknown; maxAttempts?: unknown;
    delayMinSeconds?: unknown; delayMaxSeconds?: unknown;
    dailyCallLimit?: unknown;
    windowStart?: unknown; windowEnd?: unknown;
    defaultTimezone?: unknown; voice?: unknown; language?: unknown;
    agentName?: unknown; greeting?: unknown;
  },
  now = Date.now(),
): OutboundCampaign {
  campaign.name = cleanText(input.name, 120) || campaign.name;
  campaign.purpose = cleanText(input.purpose, 1000);
  const fromNumber = normalizeOutboundPhone(
    typeof input.fromNumber === "string" ? input.fromNumber : "");
  if (fromNumber) campaign.fromNumber = fromNumber;
  campaign.concurrency = intInRange(input.concurrency, campaign.concurrency, 1, 3);
  campaign.maxAttempts = intInRange(input.maxAttempts, campaign.maxAttempts, 1, 3);
  if (input.dailyCallLimit !== undefined) {
    campaign.dailyCallLimit = intInRange(input.dailyCallLimit, campaign.dailyCallLimit ?? 100, 0, 500);
  }
  if (input.delayMinSeconds !== undefined ||
      input.delayMaxSeconds !== undefined) {
    Object.assign(campaign, normalizeOutboundDelay(
      input.delayMinSeconds ?? campaign.delayMinSeconds,
      input.delayMaxSeconds ?? campaign.delayMaxSeconds));
  }
  campaign.windowStart = validWindowTime(input.windowStart, campaign.windowStart);
  campaign.windowEnd = validWindowTime(input.windowEnd, campaign.windowEnd);
  campaign.defaultTimezone = validOutboundTimezone(input.defaultTimezone) ||
    campaign.defaultTimezone;
  if (input.voice !== undefined) {
    campaign.voice = validOutboundVoice(input.voice);
  if (input.agentName !== undefined) {
    campaign.agentName = cleanText(input.agentName, 60);
  }
  if (input.greeting !== undefined) {
    campaign.greeting = cleanText(input.greeting, 600);
  }
  }
  // Advising language is hard-fixed to English (US): any value
  // sent by an old client is ignored.
  campaign.language = OUTBOUND_ADVISING_LANGUAGE;
  campaign.updatedAt = now;
  return campaign;
}

export function parseOutboundStore(raw: unknown): OutboundStore {
  if (!raw || typeof raw !== "object") return { campaigns: [], suppression: [] };
  const obj = raw as Record<string, unknown>;
  const campaigns: OutboundCampaign[] = [];
  if (Array.isArray(obj.campaigns)) {
    for (const entry of obj.campaigns.slice(0, OUTBOUND_MAX_CAMPAIGNS_TOTAL)) {
      if (!entry || typeof entry !== "object") continue;
      const c = entry as Partial<OutboundCampaign>;
      if (!c.id || !Array.isArray(c.contacts)) continue;
      campaigns.push({
        id: String(c.id).slice(0, 80),
        ownerSub: cleanText(c.ownerSub, 160),
        name: cleanText(c.name, 120) || "Outbound call campaign",
        fileName: cleanText(c.fileName, 200),
        purpose: cleanText(c.purpose, 1000),
        fromNumber: normalizeOutboundPhone(c.fromNumber ?? "") ?? "",
        status: ["draft", "running", "paused", "stopped", "completed"].includes(String(c.status))
          ? c.status as OutboundCampaignStatus : "draft",
        concurrency: intInRange(c.concurrency, 1, 1, 3),
        maxAttempts: intInRange(c.maxAttempts, 2, 1, 3),
        ...normalizeOutboundDelay(c.delayMinSeconds, c.delayMaxSeconds),
        nextDialAt: Number.isFinite(c.nextDialAt) ? Number(c.nextDialAt) : null,
        dailyCallLimit: intInRange(c.dailyCallLimit, 100, 0, 500),
        dialDayKey: cleanText(c.dialDayKey, 20),
        dialsToday: intInRange(c.dialsToday, 0, 0, 100000),
        dialCountVersion: intInRange(c.dialCountVersion, 1, 1, 3),
        windowStart: validWindowTime(c.windowStart, "08:00"),
        windowEnd: validWindowTime(c.windowEnd, "17:00"),
        defaultTimezone: validOutboundTimezone(c.defaultTimezone) || "Asia/Ho_Chi_Minh",
        voice: validOutboundVoice(c.voice),
        language: OUTBOUND_ADVISING_LANGUAGE,
        agentName: cleanText(c.agentName, 60),
        greeting: cleanText(c.greeting, 600),
        consentConfirmedAt: Number.isFinite(c.consentConfirmedAt) ? Number(c.consentConfirmedAt) : null,
        consentConfirmedBy: cleanText(c.consentConfirmedBy, 200),
        createdAt: Number.isFinite(c.createdAt) ? Number(c.createdAt) : 0,
        updatedAt: Number.isFinite(c.updatedAt) ? Number(c.updatedAt) : 0,
        startedAt: Number.isFinite(c.startedAt) ? Number(c.startedAt) : null,
        completedAt: Number.isFinite(c.completedAt) ? Number(c.completedAt) : null,
        contacts: c.contacts.slice(0, 1000).flatMap((rawContact) => {
          if (!rawContact || typeof rawContact !== "object") return [];
          const x = rawContact as Partial<OutboundContact>;
          const phone = normalizeOutboundPhone(x.phone ?? "");
          if (!phone || !x.id) return [];
          return [{
            id: String(x.id).slice(0, 100),
            row: Number.isFinite(x.row) ? Number(x.row) : 0,
            name: cleanText(x.name, 200),
            phone,
            language: normalizeOutboundLanguage(x.language),
            purpose: cleanText(x.purpose, 1000),
            notes: cleanText(x.notes, 1000),
            consent: typeof x.consent === "boolean" ? x.consent : null,
            timezone: validOutboundTimezone(x.timezone),
            scheduledAt: Number.isFinite(x.scheduledAt) ? Number(x.scheduledAt) : null,
            status: (x.status ?? "queued") as OutboundContactStatus,
            attempts: intInRange(x.attempts, 0, 0, 10),
            nextAttemptAt: Number.isFinite(x.nextAttemptAt) ? Number(x.nextAttemptAt) : null,
            callSid: cleanText(x.callSid, 80),
            lastStatus: cleanText(x.lastStatus, 80),
            lastError: cleanText(x.lastError, 500),
            answeredBy: cleanText(x.answeredBy, 80),
            durationSeconds: Math.max(0, Math.floor(Number(x.durationSeconds) || 0)),
            startedAt: Number.isFinite(x.startedAt) ? Number(x.startedAt) : null,
            endedAt: Number.isFinite(x.endedAt) ? Number(x.endedAt) : null,
            relayEndedAt: Number.isFinite(x.relayEndedAt) ? Number(x.relayEndedAt) : null,
            statusTerminalAt: Number.isFinite(x.statusTerminalAt) ? Number(x.statusTerminalAt) : null,
            transcript: Array.isArray(x.transcript)
              ? x.transcript.slice(-200).flatMap((turn) => {
                  if (!turn || typeof turn !== "object") return [];
                  const t = turn as Partial<OutboundTranscriptTurn>;
                  const text = cleanText(t.text, 4000);
                  return text ? [{
                    speaker: t.speaker === "contact" ? "contact" as const : "agent" as const,
                    text,
                    at: Number.isFinite(t.at) ? Number(t.at) : 0,
                  }] : [];
                })
              : [],
            outcome: validOutboundOutcome(x.outcome),
            outcomeNote: cleanText(x.outcomeNote, 300),
            isTest: x.isTest === true || x.name === "Test",
            callSummary: cleanText(x.callSummary, 2000),
            lineType: cleanText(x.lineType, 30),
            selectedForCall: x.selectedForCall !== false,
            conversationCountedAttempt: intInRange(
              x.conversationCountedAttempt, 0, 0, 10),
          }];
        }),
        documents: parseOutboundDocuments(c.documents),
      });
      const parsed = campaigns[campaigns.length - 1];
      if (parsed.dialCountVersion !== 3) {
        // Older stores counted every dial (v1) or answered calls
        // incl. voicemail (v2) toward the daily limit. Recompute
        // today as conversations only: contact actually spoke.
        const counted = parsed.dialDayKey
          ? parsed.contacts.filter((contact) =>
              !contact.isTest && contact.name !== "Test" &&
              ["completed", "opted_out"].includes(contact.status) &&
              outboundHasConversation(contact) &&
              contact.endedAt !== null &&
              outboundDayKey(contact.endedAt,
                parsed.defaultTimezone) === parsed.dialDayKey)
          : [];
        parsed.dialsToday = counted.length;
        for (const contact of counted) {
          contact.conversationCountedAttempt = contact.attempts;
        }
        parsed.dialCountVersion = 3;
      }
    }
  }
  const suppression = Array.isArray(obj.suppression)
    ? [...new Set(obj.suppression.map((n) => normalizeOutboundPhone(n)).filter(Boolean) as string[])].slice(0, 5000)
    : [];
  return { campaigns, suppression };
}

/** Only one campaign may run at a time per owner: returns the
 * other running campaign blocking a start, or null. */
export function outboundBlockingRunningCampaign(
  store: OutboundStore, ownerSub: string, excludeId: string,
): OutboundCampaign | null {
  return store.campaigns.find((c) => c.id !== excludeId &&
    c.status === "running" &&
    (ownerSub ? c.ownerSub === ownerSub : !c.ownerSub)) ?? null;
}

/** Colour group for a called number in Calls & transcript:
 * advised (green), no-answer (yellow), wrong/failed (red),
 * live (blue), queued (grey). */
export function outboundContactColorGroup(status: string): string {
  if (status === "completed") return "advised";
  if (["no_answer", "busy", "voicemail", "retry"].includes(status)) return "noanswer";
  if (["failed", "canceled", "opted_out", "suppressed", "skipped"].includes(status)) return "wrong";
  if (["dialing", "ringing", "in_progress"].includes(status)) return "live";
  return "queued";
}

export const OUTBOUND_OUTCOMES = ["closed", "needs_advice", "refused",
  "no_answer", "wrong_number", "voicemail", "pending", "other"] as const;
export function validOutboundOutcome(raw: unknown): string {
  return typeof raw === "string" &&
    (OUTBOUND_OUTCOMES as readonly string[]).includes(raw.trim())
    ? raw.trim() : "";
}
/** Outcome from call status alone; completed conversations return
 * "" so the LLM classifies them from the transcript. */
export function outboundOutcomeFromStatus(
  contact: Pick<OutboundContact, "status" | "transcript">,
): string {
  switch (contact.status) {
    case "queued": case "retry": case "dialing": case "ringing":
    case "in_progress": return "pending";
    case "no_answer": case "busy": return "no_answer";
    case "failed": case "canceled": case "suppressed":
    case "skipped": return "wrong_number";
    case "voicemail": return "voicemail";
    case "opted_out": return "refused";
    case "completed":
      return contact.transcript?.some((t) => t.speaker === "contact")
        ? "" : "needs_advice";
    default: return "other";
  }
}
export function outboundClassifyPrompt(
  items: Array<{ id: string; name: string; transcript: string }>,
): string {
  return [
    "Classify each outbound sales call customer into exactly one outcome:",
    "- closed: agreed to buy/use, booked, asked how to sign up/pay, confirmed deal",
    "- needs_advice: interested or undecided, asked questions, wants more info, callback, or follow-up",
    "- refused: not interested, said no, asked not to call, hung up rejecting",
    "- other: unclear or none of the above",
    "Reply ONLY a JSON array, no markdown: [{\"id\":\"...\",\"outcome\":\"closed|needs_advice|refused|other\",\"note\":\"short reason in the customer's language, max 12 words\"}]",
    "",
    ...items.map((item) =>
      `--- id=${item.id} name=${item.name}\n${item.transcript}`),
  ].join("\n");
}
export function parseOutboundClassification(
  raw: string,
): Array<{ id: string; outcome: string; note: string }> {
  const match = raw.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[0]) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const e = entry as Record<string, unknown>;
      const outcome = validOutboundOutcome(e.outcome);
      return typeof e.id === "string" && outcome
        ? [{ id: e.id, outcome, note: cleanText(e.note, 300) }] : [];
    });
  } catch { return []; }
}

export function outboundCampaignSummary(campaign: OutboundCampaign) {
  const counts: Record<string, number> = {};
  for (const contact of campaign.contacts) {
    counts[contact.status] = (counts[contact.status] ?? 0) + 1;
  }
  const perMinute = campaign.contacts.reduce(
    (sum, c) => sum + estimatedOutboundCostPerMinute(c.phone), 0);
  return {
    id: campaign.id,
    name: campaign.name,
    fileName: campaign.fileName,
    purpose: campaign.purpose,
    fromNumber: campaign.fromNumber,
    status: campaign.status,
    concurrency: campaign.concurrency,
    maxAttempts: campaign.maxAttempts,
    delayMinSeconds: campaign.delayMinSeconds ?? 0,
    delayMaxSeconds: campaign.delayMaxSeconds ?? 0,
    dailyCallLimit: campaign.dailyCallLimit ?? 100,
    dialsToday: campaign.dialsToday ?? 0,
    dialDayKey: campaign.dialDayKey ?? "",
    windowStart: campaign.windowStart,
    windowEnd: campaign.windowEnd,
    defaultTimezone: campaign.defaultTimezone,
    voice: campaign.voice ?? "",
    language: campaign.language ?? "",
    agentName: campaign.agentName ?? "",
    greeting: campaign.greeting ?? "",
    consentConfirmedAt: campaign.consentConfirmedAt,
    createdAt: campaign.createdAt,
    updatedAt: campaign.updatedAt,
    startedAt: campaign.startedAt,
    completedAt: campaign.completedAt,
    totalContacts: campaign.contacts.length,
    documents: (campaign.documents ?? []).map(outboundDocumentMeta),
    documentCount: (campaign.documents ?? []).length,
    counts,
    estimatedCostPerMinuteUsd: Number(perMinute.toFixed(4)),
    estimatedTwoMinuteCostUsd: Number((perMinute * 2).toFixed(4)),
    estimatedTwoMinuteCredits: campaign.contacts.length * 2 * 20,
  };
}

/** Timezone the agent calls this contact in: the CSV row timezone
 * wins; otherwise the campaign timezone — the timezone of the
 * country/numbers being called (chosen in Campaign setup), NOT the
 * user's own timezone. Country-prefix inference is only a fallback
 * when the campaign timezone is missing/invalid. */
export function outboundContactTimezone(
  contact: Pick<OutboundContact, "phone" | "timezone">,
  campaign: Pick<OutboundCampaign, "defaultTimezone">,
): string {
  return validOutboundTimezone(contact.timezone) ||
    validOutboundTimezone(campaign.defaultTimezone) ||
    inferredTimezone(contact.phone, campaign.defaultTimezone);
}

export function inferredTimezone(phone: string, fallback: string): string {
  if (phone.startsWith("+84")) return "Asia/Ho_Chi_Minh";
  if (phone.startsWith("+44")) return "Europe/London";
  if (phone.startsWith("+61")) return "Australia/Sydney";
  if (phone.startsWith("+64")) return "Pacific/Auckland";
  if (phone.startsWith("+65")) return "Asia/Singapore";
  if (phone.startsWith("+353")) return "Europe/Dublin";
  return validOutboundTimezone(fallback) || "Asia/Ho_Chi_Minh";
}

function localMinutes(now: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(new Date(now));
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

function windowMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

export function outboundDayKey(now: number, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: validOutboundTimezone(timezone) || "Asia/Ho_Chi_Minh",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(now));
}

/** True when the campaign already reached its daily
 * CONVERSATION limit today (day boundary in campaign timezone). */
export function outboundDailyLimitReached(
  campaign: OutboundCampaign, now: number,
): boolean {
  const limit = campaign.dailyCallLimit ?? 100;
  if (limit <= 0) return false;
  return campaign.dialDayKey ===
    outboundDayKey(now, campaign.defaultTimezone) &&
    (campaign.dialsToday ?? 0) >= limit;
}

/** Count one conversation toward the daily limit. */
export function recordOutboundConversation(
  campaign: OutboundCampaign, now: number,
): void {
  const key = outboundDayKey(now, campaign.defaultTimezone);
  if (campaign.dialDayKey !== key) {
    campaign.dialDayKey = key;
    campaign.dialsToday = 0;
  }
  campaign.dialsToday = (campaign.dialsToday ?? 0) + 1;
}

export function outboundContactDue(
  campaign: OutboundCampaign,
  contact: OutboundContact,
  now: number,
  suppression: string[] = [],
): boolean {
  if (campaign.status !== "running") return false;
  if (contact.isTest || contact.name === "Test") return false;
  if (contact.selectedForCall === false) return false;
  if (contact.status !== "queued" && contact.status !== "retry") return false;
  if (contact.attempts >= campaign.maxAttempts) return false;
  if (suppression.includes(contact.phone)) return false;
  const dueAt = Math.max(contact.scheduledAt ?? 0, contact.nextAttemptAt ?? 0);
  if (dueAt > now) return false;
  const timezone = outboundContactTimezone(contact, campaign);
  const local = localMinutes(now, timezone);
  const start = windowMinutes(campaign.windowStart);
  const end = windowMinutes(campaign.windowEnd);
  if (start === end) return true;
  return start < end ? local >= start && local < end : local >= start || local < end;
}

export function nextOutboundWakeAt(store: OutboundStore, now: number): number | null {
  let next: number | null = null;
  for (const campaign of store.campaigns) {
    if (campaign.status !== "running") continue;
    if (outboundDailyLimitReached(campaign, now)) {
      const candidate = now + 3600_000;
      if (next === null || candidate < next) next = candidate;
      continue;
    }
    if (campaign.nextDialAt && campaign.nextDialAt > now &&
        (next === null || campaign.nextDialAt < next)) {
      next = campaign.nextDialAt;
    }
    for (const contact of campaign.contacts) {
      if (contact.status !== "queued" && contact.status !== "retry") continue;
      const dueAt = Math.max(contact.scheduledAt ?? 0, contact.nextAttemptAt ?? 0);
      const candidate = dueAt > now ? dueAt : now + 60_000;
      if (next === null || candidate < next) next = candidate;
    }
  }
  return next;
}

export function refreshOutboundCampaignStatus(
  campaign: OutboundCampaign,
  now: number,
): void {
  campaign.updatedAt = now;
  if (campaign.status !== "running") return;
  const active = campaign.contacts.some((c) =>
    ["queued", "retry", "dialing", "ringing", "in_progress"].includes(c.status));
  if (!active) {
    campaign.status = "completed";
    campaign.completedAt = now;
  }
}

/** A conversation means the contact actually spoke: at least
 * one non-empty contact transcript turn. Voicemail/machine,
 * answered-but-silent, wrong-number, failed, busy and
 * no-answer calls are not conversations. */
export function outboundHasConversation(
  contact: Pick<OutboundContact, "transcript" | "answeredBy">,
): boolean {
  if (/machine|fax/i.test(contact.answeredBy)) return false;
  return contact.transcript.some((turn) =>
    turn.speaker === "contact" && turn.text.trim().length > 0);
}

/** Conversation-only daily counting (Lee 22/12/2026): counts
 * exactly once per attempt, only when the contact has spoken. */
export function countOutboundConversationOnce(
  campaign: OutboundCampaign, contact: OutboundContact, now: number,
): void {
  if (contact.isTest || contact.name === "Test") return;
  if (contact.conversationCountedAttempt === contact.attempts) return;
  if (!outboundHasConversation(contact)) return;
  contact.conversationCountedAttempt = contact.attempts;
  recordOutboundConversation(campaign, now);
}

export function applyOutboundStatus(
  campaign: OutboundCampaign,
  contact: OutboundContact,
  input: {
    status: string;
    durationSeconds?: number;
    answeredBy?: string;
    error?: string;
    now?: number;
  },
): { terminal: boolean; retryAt: number | null } {
  const now = input.now ?? Date.now();
  const status = cleanText(input.status, 40).toLowerCase().replace(/-/g, "_");
  contact.lastStatus = status;
  if (input.answeredBy) contact.answeredBy = cleanText(input.answeredBy, 80);
  if (input.error) contact.lastError = cleanText(input.error, 500);
  if (Number.isFinite(input.durationSeconds)) {
    // Monotonic per attempt (reset when dialing): an answered
    // callback carrying 0 must not erase the Relay-measured length.
    contact.durationSeconds = Math.max(contact.durationSeconds,
      Math.max(0, Math.floor(Number(input.durationSeconds))));
  }
  if (status === "initiated" || status === "queued") {
    contact.status = "dialing";
    return { terminal: false, retryAt: null };
  }
  if (status === "ringing") {
    contact.status = "ringing";
    return { terminal: false, retryAt: null };
  }
  if (status === "answered" || status === "in_progress") {
    contact.status = "in_progress";
    if (!contact.startedAt) contact.startedAt = now;
    return { terminal: false, retryAt: null };
  }
  const terminalStatuses = ["completed", "busy", "no_answer", "failed", "canceled", "cancelled"];
  if (!terminalStatuses.includes(status)) return { terminal: false, retryAt: null };
  contact.endedAt = now;
  const machine = /machine|fax/i.test(contact.answeredBy);
  if (machine) {
    contact.status = "voicemail";
    contact.nextAttemptAt = null;
    refreshOutboundCampaignStatus(campaign, now);
    return { terminal: true, retryAt: null };
  }
  if (status === "completed" && (contact.durationSeconds > 0 || contact.transcript.length > 0)) {
    countOutboundConversationOnce(campaign, contact, now);
    contact.status = "completed";
    contact.nextAttemptAt = null;
    refreshOutboundCampaignStatus(campaign, now);
    return { terminal: true, retryAt: null };
  }
  // Permanent provider blocks (geo permissions, account not
  // allowed/authorized, blacklisted, invalid number) will fail
  // identically on retry — retrying only burns the daily dial
  // limit (Campaign 2, 22/12/2026: 38 geo-blocked numbers × 2
  // attempts = 76 of the 100 daily dials).
  const permanentFailure = status === "failed" &&
    /not allowed to call|not authorized to call|geo permission|blacklisted|invalid.*(phone|number)|number.*invalid/i
      .test(contact.lastError);
  const retryable = !permanentFailure &&
    (["busy", "no_answer", "failed"].includes(status) ||
    (status === "completed" && contact.durationSeconds === 0));
  if (retryable && campaign.status === "running" &&
      contact.attempts < campaign.maxAttempts) {
    const delay = contact.attempts <= 1 ? 15 * 60_000 : 2 * 60 * 60_000;
    contact.status = "retry";
    contact.nextAttemptAt = now + delay;
    refreshOutboundCampaignStatus(campaign, now);
    return { terminal: true, retryAt: contact.nextAttemptAt };
  }
  contact.status = status === "no_answer" ? "no_answer"
    : status === "busy" ? "busy"
    : status === "canceled" || status === "cancelled" ? "canceled"
    : status === "completed" ? "completed" : "failed";
  contact.nextAttemptAt = null;
  refreshOutboundCampaignStatus(campaign, now);
  return { terminal: true, retryAt: null };
}

/**
 * Was this attempt answered (human or voicemail/AMD) and so
 * billable at 20 credits/started minute? Busy/no-answer/failed/
 * canceled/unanswered attempts are never billable. Relay
 * call_ended / a transcript / startedAt prove an answer even
 * when Twilio reports a 0-second duration.
 */
export function outboundCallAnswered(contact: OutboundContact): boolean {
  if (/machine|fax/i.test(contact.answeredBy)) return true;
  if (contact.status === "voicemail" || contact.status === "opted_out") {
    return true;
  }
  if (["busy", "no_answer", "failed", "canceled", "suppressed",
    "skipped", "queued", "retry", "dialing", "ringing"]
    .includes(contact.status)) {
    // A retry status after an answered attempt cannot happen:
    // answered attempts end completed/voicemail/opted_out.
    return false;
  }
  return contact.status === "completed" &&
    (contact.durationSeconds > 0 || contact.transcript.length > 0 ||
      contact.startedAt !== null || contact.relayEndedAt !== null ||
      /human/i.test(contact.answeredBy));
}

export function isOutboundOptOut(text: string): boolean {
  return /\b(stop calling|do not call|don't call|remove me|unsubscribe|opt out)\b|đừng gọi|không gọi nữa|ngừng gọi|xoá số|xóa số|không liên hệ/i
    .test(text);
}

function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return `"${text.replace(/"/g, '""')}"`;
}

export function exportOutboundCampaignCsv(campaign: OutboundCampaign): string {
  const header = [
    "name", "phone", "language", "purpose", "notes", "consent", "timezone",
    "scheduled_at", "status", "attempts", "duration_seconds", "call_sid",
    "answered_by", "last_error", "transcript",
  ];
  const lines = [header.join(",")];
  for (const c of campaign.contacts) {
    lines.push([
      c.name, c.phone, c.language, c.purpose || campaign.purpose, c.notes,
      c.consent === null ? "" : c.consent ? "yes" : "no",
      outboundContactTimezone(c, campaign),
      c.scheduledAt ? new Date(c.scheduledAt).toISOString() : "",
      c.status, c.attempts, c.durationSeconds, c.callSid, c.answeredBy,
      c.lastError,
      c.transcript.map((t) => `${t.speaker}: ${t.text}`).join("\n"),
    ].map(csvCell).join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function outboundGreeting(input: {
  agentName: string;
  companyName: string;
  contactName: string;
  purpose: string;
  language: string;
}): string {
  const agent = cleanText(input.agentName, 60) || "Romy";
  const company = cleanText(input.companyName, 120) || "RoamReady";
  const rawName = cleanText(input.contactName, 80);
  const name = rawName.toLowerCase() === "test" ? "" : rawName;
  // Natural opening (Lee 22/12/2026): warm hello, who is calling
  // and from where, the reason for the call, then ask for a minute.
  // No opt-out line in the greeting — if the contact asks to stop,
  // the prompt rules already confirm, suppress and end the call.
  // No AI self-introduction either (Lee 22/12/2026): name + company
  // only, like real staff; honest only if directly asked.
  const rawPurpose = cleanText(input.purpose, 500).replace(/[.!?;:]+$/, "");
  const purpose = /^[A-ZÀ-Ỹ][a-zà-ỹ]/.test(rawPurpose)
    ? rawPurpose.charAt(0).toLowerCase() + rawPurpose.slice(1)
    : rawPurpose;
  if (input.language.startsWith("vi")) {
    const verbPurpose = /^(giới thiệu|nhắc|xác nhận|tư vấn|chia sẻ|trao đổi|mời|hỏi|hỗ trợ|thông báo|đặt|hẹn|cập nhật|báo|gửi|kiểm tra|cảm ơn)\b/i
      .test(purpose);
    const reason = purpose
      ? verbPurpose ? `Em gọi để ${purpose}.` : `Em gọi về việc ${purpose}.`
      : "Em gọi để hỗ trợ anh/chị về dịch vụ của bên em.";
    if (name) {
      return `Dạ cho em hỏi, đây có phải ${name} không ạ? ` +
        `Em là ${agent} đến từ ${company} ạ.`;
    }
    return `Dạ em chào anh/chị ạ, em là ${agent} đến từ ${company}. ` +
      `${reason} Anh/chị có tiện trao đổi với em một phút không ạ?`;
  }
  const verbPurpose = /^(introduce|share|tell|remind|confirm|follow up|discuss|offer|invite|check|ask|help|present|explain|talk|speak|update|schedule|book|welcome|thank|let you know|see if)\b/i
    .test(purpose);
  const reason = purpose
    ? verbPurpose ? `I'm calling to ${purpose}.` : `I'm calling about ${purpose}.`
    : "I'm calling to share a quick update about your service with us.";
  if (name) {
    return `Hi, is this ${name}? This is ${agent} calling from ${company}.`;
  }
  return `Hi there, this is ${agent} calling from ${company}. ` +
    `I hope I'm not catching you at a bad time. ${reason} ` +
    "Do you have a quick minute to chat?";
}

export function outboundPromptContext(input: {
  campaignPurpose: string;
  contact: OutboundContact;
  fromNumber?: string;
  /** Resolved call language (prefix/contact/campaign, default en). */
  language?: string;
  documents?: Array<Pick<OutboundCampaignDocument, "name" | "text">>;
}): string {
  const docs = (input.documents ?? []).filter((d) => d && d.text);
  let documentsSection = "";
  if (docs.length) {
    const parts = [
      "CAMPAIGN DOCUMENTS — information for THIS campaign only. " +
      "Advise from them; campaign documents win over general " +
      "knowledge ON FACTS ONLY, never on language: translate " +
      "Vietnamese documents and reply only in English to an " +
      "English-speaking contact. " +
      "Do not invent beyond them.",
    ];
    let budget = OUTBOUND_DOCUMENT_PROMPT_CHARS;
    for (const doc of docs) {
      if (budget <= 0) break;
      const header = `--- Document: ${cleanText(doc.name, 120) || "Untitled"} ---`;
      const room = Math.max(0, budget - header.length - 1);
      const text = cleanDocumentText(doc.text);
      const kept = text.slice(0, room);
      parts.push(header + "\n" + kept +
        (kept.length < text.length ? "\n[document truncated]" : ""));
      budget -= header.length + 1 + kept.length;
    }
    documentsSection = parts.join("\n");
  }
  return [
    "OUTBOUND CALL CONTEXT:",
    "You placed this call; the contact did not call you.",
    input.fromNumber
      ? `Calling from: ${input.fromNumber}. If asked for a callback ` +
        "number, give exactly this, digit by digit per the rules."
      : "",
    "Never introduce yourself as AI/a virtual assistant/a bot; you are simply staff by name. If directly asked if you are AI, answer honestly and briefly, then carry on.",
    `Campaign purpose: ${cleanText(input.campaignPurpose, 1000) || "service follow-up"}`,
    `Call language: ${input.language || "en-US"} by default (English default by phone prefix). Contact's spoken language always wins: English-speaking contact = English-only replies, never Vietnamese. A short "Hello?" keeps this language.`,
    input.contact.name ? `Contact name: ${input.contact.name}` : "",
    input.contact.purpose ? `Contact purpose: ${input.contact.purpose}` : "",
    input.contact.notes ? `Contact notes: ${input.contact.notes}` : "",
    "Opening: greeting asks if this is the contact. Yes: continue, state purpose, ask for a minute. No/wrong person: apologize, say you're calling to introduce the purpose, ask who best to speak with; don't pitch to the wrong name. Stay on purpose, no unrelated pitch.",
    callRulesPrompt(),
    "Time discipline: short business call, aim ~2 minutes. Off-topic/stalling: steer back politely once; second time, thank them, offer info/callback, goodbye and end. Interested caller: answer from documents, move to next step, do not repeat pitch over twice. Repeated silence/one-word answers: ask if bad time, offer callback, end politely.",
    "If the contact asks you to stop calling, confirm politely and end the call.",
    "Answer company/product questions only from the knowledge documents above.",
    documentsSection,
  ].filter(Boolean).join("\n");
}
