import { countryFromE164 } from "./number-prefix.js";

/**
 * Unified Messages helpers (SMS + WhatsApp in the dashboard).
 * Pure logic, unit-tested; the registry Durable Object persists the
 * WhatsApp inbox in DO storage like the SMS inbox.
 */

/** Detect a verification/OTP code (4-8 digits) in an inbound SMS so
 * the dashboard can badge it with a copy button — e.g. the WhatsApp
 * registration code texted to the hotline. Keyword-anchored first
 * ("code", "mã", "OTP", "verify"...), then grouped formats
 * (123-456 / 123 456); a bare number only counts when it is a
 * standalone 6-digit group, so phone numbers, prices and dates in
 * ordinary messages do not get badged. Returns digits only. */
export function detectVerificationCode(body: unknown): string | null {
  if (typeof body !== "string" || !body) return null;
  const text = body.slice(0, 1600);
  const keyword =
    /(?:verification\s+code|security\s+code|one[- ]time\s+(?:code|password)|otp|code|mã\s*(?:xác\s*(?:thực|minh)|otp)?|xác\s*(?:thực|minh)|verify|passcode|pin)\b[^0-9]{0,24}?(\d{3}[- ]\d{3}|\d{4,8})\b/i;
  const anchored = text.match(keyword);
  if (anchored) return anchored[1].replace(/\D/g, "");
  // Grouped/bare candidates must stand alone — not be a slice of a
  // longer digit sequence such as a phone number (747 346 8686).
  const standalone = (index: number, length: number): boolean => {
    const before = text.slice(Math.max(0, index - 2), index);
    const after = text.slice(index + length, index + length + 2);
    return !/\d$/.test(before) && !/\d[- ]$/.test(before) &&
      !/^\d/.test(after) && !/^[- ]\d/.test(after);
  };
  for (const m of text.matchAll(/\b(\d{3})[- ](\d{3})\b/g)) {
    if (standalone(m.index, m[0].length)) return m[1] + m[2];
  }
  for (const m of text.matchAll(/\b(\d{6})\b/g)) {
    if (standalone(m.index, m[0].length)) return m[1];
  }
  return null;
}

export interface WhatsAppInboxMessage {
  /** Twilio MessageSid or Meta wamid; "" when the channel gave none. */
  id: string;
  /** RoamReady account linked to the sender, "" when unknown. */
  ownerSub: string;
  direction: "in" | "out";
  /** E.164 with '+'. */
  from: string;
  to: string;
  body: string;
  profileName: string;
  /** "twilio" | "meta" | "" for outbound. */
  channel: string;
  creditsCharged: number;
  at: number;
}

export const WHATSAPP_INBOX_CAP = 200;
/** Messages auto-delete after 30 days (Lee 17/12/2026). */
export const MESSAGE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export function withinRetention(at: number, now = Date.now()): boolean {
  return !at || now - at <= MESSAGE_RETENTION_MS;
}

export function parseWhatsAppInbox(raw: unknown): WhatsAppInboxMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: WhatsAppInboxMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const str = (v: unknown, max: number) =>
      typeof v === "string" ? v.slice(0, max) : "";
    out.push({
      id: str(r.id, 128),
      ownerSub: str(r.ownerSub, 128),
      direction: r.direction === "out" ? "out" : "in",
      from: str(r.from, 32),
      to: str(r.to, 32),
      body: str(r.body, 1600),
      profileName: str(r.profileName, 80),
      channel: str(r.channel, 16),
      creditsCharged: Math.max(0, Math.floor(Number(r.creditsCharged) || 0)),
      at: typeof r.at === "number" ? r.at : 0,
    });
    if (!withinRetention(out[out.length - 1].at)) { out.pop(); continue; }
    if (out.length >= WHATSAPP_INBOX_CAP) break;
  }
  return out;
}

/** Prepend a message, deduping by channel message id (webhook
 * retries must not duplicate rows). Returns the new inbox, or null
 * when the message is a duplicate. */
export function appendWhatsAppMessage(
  inbox: WhatsAppInboxMessage[],
  message: WhatsAppInboxMessage,
): WhatsAppInboxMessage[] | null {
  if (message.id && inbox.some((m) => m.id === message.id)) return null;
  return [message, ...inbox].slice(0, WHATSAPP_INBOX_CAP);
}

/** Delete SMS inbox entries in the caller's scope: their own entries,
 * plus unowned entries for admin (mirrors the inbox view filter).
 * Other users' entries always stay; WhatsApp inbox is separate
 * storage and untouched. Idempotent — a second call deletes 0. */
export function deleteSmsInboxEntries<T extends { ownerSub?: unknown }>(
  inbox: T[],
  ownerSub: string,
  isAdmin: boolean,
): { inbox: T[]; deleted: number } {
  const remaining = inbox.filter(
    (r) => !(r.ownerSub === ownerSub || (isAdmin && !r.ownerSub)));
  return { inbox: remaining, deleted: inbox.length - remaining.length };
}

/** A WhatsApp sender counts as configured only when explicitly set
 * (WHATSAPP_SENDER_NUMBER) — the Twilio sandbox default used for
 * Copilot linking must not enable dashboard sending to customers. */
export function configuredWhatsAppSender(
  envValue: string | undefined,
): string {
  const digits = String(envValue || "").replace(/\D/g, "");
  // Twilio sandbox sender (Copilot linking) is not a customer sender.
  if (digits === "14155238886") return "";
  return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : "";
}

export interface WhatsAppContact {
  /** Latest WhatsApp profile name seen, "" when the channel gave none. */
  name: string;
  /** E.164 with '+'. */
  phone: string;
  /** ISO country from the calling code, "" when unrecognised. */
  country: string;
  callingCode: string;
  firstAt: number;
  lastAt: number;
  messageCount: number;
  /** RoamReady numbers this customer messaged (consult/Copilot). */
  lines: string[];
}

/** Exportable WhatsApp customer contacts (Lee 22/12/2026: name +
 * number + country): inbound senders deduped by number, newest
 * profile name kept, sorted by most recent message. Message bodies
 * are deliberately not included in the export. */
export function whatsappContacts(
  inbox: WhatsAppInboxMessage[],
): WhatsAppContact[] {
  const byPhone = new Map<string, WhatsAppContact>();
  // Oldest first so the latest profile name wins.
  const inbound = inbox
    .filter((m) => m.direction !== "out" && /^\+\d{7,15}$/.test(m.from))
    .sort((a, b) => (a.at || 0) - (b.at || 0));
  for (const m of inbound) {
    const found = countryFromE164(m.from);
    const existing = byPhone.get(m.from);
    if (!existing) {
      byPhone.set(m.from, {
        name: m.profileName || "",
        phone: m.from,
        country: found?.country ?? "",
        callingCode: found?.callingCode ?? "",
        firstAt: m.at || 0,
        lastAt: m.at || 0,
        messageCount: 1,
        lines: m.to ? [m.to] : [],
      });
    } else {
      if (m.profileName) existing.name = m.profileName;
      existing.lastAt = Math.max(existing.lastAt, m.at || 0);
      existing.messageCount += 1;
      if (m.to && !existing.lines.includes(m.to)) existing.lines.push(m.to);
    }
  }
  return [...byPhone.values()].sort((a, b) => b.lastAt - a.lastAt);
}

/* --- WhatsApp consult (6868) customers + history (Lee 23/12/2026).
   Setting > Chat tab 2 lists guests who chatted with the consult
   line: left sidebar customers, right pane history. Customer
   messages live in whatsappInbox (to = consult number, timestamped);
   Romy replies historically only lived in the 12-turn prompt history
   (no timestamps), so going forward each saved consult turn also
   appends timestamped turns (cap 200/customer) plus a small customer
   index so the list survives the 200-row/30-day inbox cap. --- */

export interface ConsultCustomer {
  phone: string;
  name: string;
  messageCount: number;
  firstAt: number;
  lastAt: number;
  lastPreview: string;
}

export interface ConsultTurn {
  role: "user" | "assistant";
  content: string;
  /** Epoch ms; 0 when unknown (legacy prompt-history turns). */
  at: number;
}

export const CONSULT_TURNS_CAP = 200;

const digitsOf = (v: unknown): string =>
  typeof v === "string" ? v.replace(/\D/g, "") : "";

/** Group consult-line inbound messages into customers, newest first.
 * Only messages TO the consult number count — Copilot-line (8686)
 * chats and outbound rows never appear. */
export function consultCustomers(
  inbox: WhatsAppInboxMessage[],
  consultDigits: string,
  index?: Record<string, Partial<ConsultCustomer>> | null,
): ConsultCustomer[] {
  const byPhone = new Map<string, ConsultCustomer>();
  const inbound = inbox
    .filter((m) => m.direction !== "out" &&
      digitsOf(m.to) === consultDigits &&
      /^\+\d{7,15}$/.test(m.from))
    .sort((a, b) => (a.at || 0) - (b.at || 0));
  for (const m of inbound) {
    const existing = byPhone.get(m.from);
    if (!existing) {
      byPhone.set(m.from, {
        phone: m.from,
        name: m.profileName || "",
        messageCount: 1,
        firstAt: m.at || 0,
        lastAt: m.at || 0,
        lastPreview: m.body.slice(0, 120),
      });
    } else {
      if (m.profileName) existing.name = m.profileName;
      existing.messageCount += 1;
      if ((m.at || 0) >= existing.lastAt) {
        existing.lastAt = m.at || 0;
        existing.lastPreview = m.body.slice(0, 120);
      }
    }
  }
  // Merge the persisted index (customers whose inbox rows aged out).
  if (index && typeof index === "object") {
    for (const [digits, raw] of Object.entries(index)) {
      if (!/^\d{7,15}$/.test(digits) || !raw || typeof raw !== "object") {
        continue;
      }
      const phone = `+${digits}`;
      const existing = byPhone.get(phone);
      const idx: ConsultCustomer = {
        phone,
        name: typeof raw.name === "string" ? raw.name.slice(0, 80) : "",
        messageCount: Math.max(0, Math.floor(Number(raw.messageCount) || 0)),
        firstAt: Number(raw.firstAt) || 0,
        lastAt: Number(raw.lastAt) || 0,
        lastPreview: typeof raw.lastPreview === "string"
          ? raw.lastPreview.slice(0, 120) : "",
      };
      if (!existing) {
        byPhone.set(phone, idx);
      } else {
        if (!existing.name && idx.name) existing.name = idx.name;
        existing.messageCount =
          Math.max(existing.messageCount, idx.messageCount);
        existing.firstAt = existing.firstAt && idx.firstAt
          ? Math.min(existing.firstAt, idx.firstAt)
          : existing.firstAt || idx.firstAt;
        if (idx.lastAt > existing.lastAt) {
          existing.lastAt = idx.lastAt;
          if (idx.lastPreview) existing.lastPreview = idx.lastPreview;
        }
      }
    }
  }
  return [...byPhone.values()].sort((a, b) => b.lastAt - a.lastAt);
}

export function parseConsultTurns(raw: unknown): ConsultTurn[] {
  if (!Array.isArray(raw)) return [];
  const out: ConsultTurn[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (r.role !== "user" && r.role !== "assistant") continue;
    const content = typeof r.content === "string"
      ? r.content.slice(0, 1600) : "";
    if (!content.trim()) continue;
    out.push({
      role: r.role,
      content,
      at: typeof r.at === "number" && r.at > 0 ? r.at : 0,
    });
  }
  return out.slice(-CONSULT_TURNS_CAP);
}

/** Append one exchange as timestamped turns, capped per customer. */
export function appendConsultTurns(
  existing: ConsultTurn[],
  userText: string,
  reply: string,
  userAt: number,
  replyAt: number,
): ConsultTurn[] {
  return [...existing,
    { role: "user" as const, content: userText.slice(0, 1600), at: userAt },
    { role: "assistant" as const, content: reply.slice(0, 1600), at: replyAt },
  ].slice(-CONSULT_TURNS_CAP);
}

/** Update the persisted customer index for one saved exchange. */
export function updateConsultIndex(
  index: Record<string, ConsultCustomer> | null | undefined,
  digits: string,
  name: string,
  userText: string,
  at: number,
): Record<string, ConsultCustomer> {
  const next = { ...(index ?? {}) };
  const existing = next[digits];
  next[digits] = {
    phone: `+${digits}`,
    name: name.slice(0, 80) || existing?.name || "",
    messageCount: (existing?.messageCount ?? 0) + 1,
    firstAt: existing?.firstAt || at,
    lastAt: Math.max(existing?.lastAt ?? 0, at),
    lastPreview: userText.slice(0, 120),
  };
  return next;
}

const sameTurnContent = (a: string, b: string): boolean => {
  const x = a.trim();
  const y = b.trim();
  // Prompt history truncates to 800 chars, so a stored prefix matches.
  return x === y || x.startsWith(y) || y.startsWith(x);
};

/** Merge the three history sources without duplicating turns:
 * timestamped turns are exact; legacy prompt-history turns (no
 * timestamps) sit right before them; inbox customer messages not
 * covered by either (older than the 12-turn window, rate-capped…)
 * keep their timestamps and come first. Day chunking below
 * normalizes this into day order for display. */
export function mergeConsultHistory(
  inboxMessages: WhatsAppInboxMessage[],
  promptHistory: ConsultTurn[],
  timestamped: ConsultTurn[],
): ConsultTurn[] {
  const stamped = [...timestamped].sort((a, b) => a.at - b.at);
  // Remove prompt turns already covered by timestamped turns
  // (multiset match from the end, where overlap lives).
  const stampedPool = [...stamped];
  const legacy: ConsultTurn[] = [];
  for (let i = promptHistory.length - 1; i >= 0; i--) {
    const turn = promptHistory[i];
    const hit = stampedPool.findIndex((s) =>
      s.role === turn.role && sameTurnContent(s.content, turn.content));
    if (hit >= 0) stampedPool.splice(hit, 1);
    else legacy.unshift({ ...turn, at: 0 });
  }
  // Inbox customer messages covered by neither source.
  const covered = [...legacy, ...stamped].filter((t) => t.role === "user");
  const older: ConsultTurn[] = [];
  const sortedInbox = [...inboxMessages]
    .filter((m) => m.direction !== "out" && m.body.trim())
    .sort((a, b) => (a.at || 0) - (b.at || 0));
  for (const m of sortedInbox) {
    const hit = covered.findIndex((t) => sameTurnContent(t.content, m.body));
    if (hit >= 0) covered.splice(hit, 1);
    else older.push({ role: "user", content: m.body, at: m.at || 0 });
  }
  return [...older, ...legacy, ...stamped];
}

/* Day-based lazy history (Lee 23/12/2026): the right pane loads
   TODAY first (Asia/Ho_Chi_Minh, the dashboard timezone; Vietnam
   has no DST so fixed +07:00 math is exact), older chat only when
   admin scrolls up — one previous day per chunk, capped so a huge
   day still arrives in bounded batches. Untimestamped legacy turns
   form their own older segment. */
const VN_OFFSET_MS = 7 * 3600_000;
const DAY_MS = 24 * 3600_000;
export const CONSULT_CHUNK_LIMIT = 30;
export const CONSULT_TODAY_LIMIT = 60;

export function consultDayKey(at: number): number {
  return at > 0 ? Math.floor((at + VN_OFFSET_MS) / DAY_MS) : 0;
}

export function vnTodayStart(now: number): number {
  return Math.floor((now + VN_OFFSET_MS) / DAY_MS) * DAY_MS - VN_OFFSET_MS;
}

export interface ConsultHistoryChunk {
  turns: ConsultTurn[];
  /** Index of turns[0] in the full merged history. */
  start: number;
  total: number;
  hasOlder: boolean;
  olderCount: number;
}

export function consultHistoryChunk(
  input: ConsultTurn[],
  opts: { before?: number | null; todayStart: number },
): ConsultHistoryChunk {
  // Normalize into day order first (stable within a day): the
  // merged history is NOT chronological — uncovered inbox messages
  // come first whatever their date, then untimestamped legacy
  // turns, then stamped turns. Without this, a today inbox message
  // sitting before the legacy segment made the initial chunk slice
  // the "Earlier" legacy bubbles in with today (live 23/12/2026).
  // Legacy (at=0, day key 0) is the oldest segment. Cursor indexes
  // refer to this normalized order, deterministic across calls.
  const turns = input
    .map((turn, seq) => ({ turn, seq }))
    .sort((a, b) =>
      consultDayKey(a.turn.at) - consultDayKey(b.turn.at) ||
      a.seq - b.seq)
    .map((x) => x.turn);
  const total = turns.length;
  let start: number;
  let end: number;
  if (opts.before === undefined || opts.before === null) {
    // Initial load: today only (latest CONSULT_TODAY_LIMIT of it).
    // Scan the today suffix from the end: a today timestamp early
    // in the list must never pull older/legacy turns after it
    // into the initial chunk.
    end = total;
    start = end;
    while (start > 0 && turns[start - 1].at >= opts.todayStart &&
        end - start < CONSULT_TODAY_LIMIT) {
      start -= 1;
    }
  } else {
    // Scroll-up: previous contiguous day segment, bounded batch.
    end = Math.max(0, Math.min(total, Math.floor(opts.before)));
    start = end;
    if (end > 0) {
      const key = consultDayKey(turns[end - 1].at);
      while (start > 0 && end - start < CONSULT_CHUNK_LIMIT &&
          consultDayKey(turns[start - 1].at) === key) {
        start -= 1;
      }
    }
  }
  return {
    turns: turns.slice(start, end),
    start,
    total,
    hasOlder: start > 0,
    olderCount: start,
  };
}
