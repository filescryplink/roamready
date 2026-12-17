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
