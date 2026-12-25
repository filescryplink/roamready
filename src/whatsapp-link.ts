/**
 * WhatsApp account linking for the Romy Copilot popup (16/12/2026).
 *
 * Flow: a signed-in user opens the popup, the server mints a
 * single-use LINK-XXXXXXXX code (10 minute expiry) and the popup shows a
 * QR encoding https://wa.me/<sender>?text=LINK-XXXXXXXX. The user scans
 * it, WhatsApp opens with the code prefilled, they press Send, and
 * the Twilio webhook redeems the code: that WhatsApp number becomes
 * linked to the RoamReady account. No WhatsApp-specific secret is
 * involved — Twilio signs the webhook and the Vercel proxy verifies
 * it with the existing TWILIO_AUTH_TOKEN before forwarding here.
 */

export interface WhatsAppLink {
  /** E.164 without '+', digits only. */
  phone: string;
  linkedAt: number;
}

export interface WhatsAppLinkCode {
  sub: string;
  expiresAt: number;
}

export interface WhatsAppLinkStore {
  /** sub -> linked WhatsApp number. */
  bySub: Record<string, WhatsAppLink>;
  /** "LINK-XXXXXXXX" -> pending code. */
  codes: Record<string, WhatsAppLinkCode>;
}

export const LINK_CODE_TTL_MS = 10 * 60 * 1000;
/** Twilio WhatsApp Sandbox sender; override with WHATSAPP_SENDER_NUMBER. */
export const DEFAULT_WHATSAPP_SENDER = "14155238886";

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function emptyWhatsAppLinkStore(): WhatsAppLinkStore {
  return { bySub: {}, codes: {} };
}

export function parseWhatsAppLinkStore(raw: unknown): WhatsAppLinkStore {
  const store = emptyWhatsAppLinkStore();
  if (!raw || typeof raw !== "object") return store;
  const data = raw as Record<string, unknown>;
  if (data.bySub && typeof data.bySub === "object") {
    for (const [sub, value] of Object.entries(
      data.bySub as Record<string, unknown>,
    )) {
      if (!value || typeof value !== "object") continue;
      const link = value as Record<string, unknown>;
      const phone = normalizePhone(link.phone);
      if (!phone) continue;
      store.bySub[sub] = {
        phone,
        linkedAt: typeof link.linkedAt === "number" ? link.linkedAt : 0,
      };
    }
  }
  if (data.codes && typeof data.codes === "object") {
    for (const [code, value] of Object.entries(
      data.codes as Record<string, unknown>,
    )) {
      if (!value || typeof value !== "object") continue;
      const entry = value as Record<string, unknown>;
      if (typeof entry.sub !== "string" || !entry.sub) continue;
      if (typeof entry.expiresAt !== "number") continue;
      store.codes[code] = { sub: entry.sub, expiresAt: entry.expiresAt };
    }
  }
  return store;
}

/** Digits-only E.164 from a Twilio From value ("whatsapp:+84..."). */
export function normalizePhone(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const digits = raw.replace(/^whatsapp:/i, "").replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? digits : "";
}

export function maskPhone(phone: string): string {
  if (phone.length <= 5) return phone;
  return "+" + phone.slice(0, 2) + " ••• ••• " + phone.slice(-3);
}

/** Mint a fresh code for `sub`, replacing any pending code of theirs. */
export function mintLinkCode(
  store: WhatsAppLinkStore,
  sub: string,
  now: number,
  random: () => number = () => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  },
): { code: string; expiresAt: number } {
  pruneExpiredCodes(store, now);
  for (const [code, entry] of Object.entries(store.codes)) {
    if (entry.sub === sub) delete store.codes[code];
  }
  let code = "";
  do {
    let suffix = "";
    for (let i = 0; i < 8; i++) {
      suffix += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
    }
    code = "LINK-" + suffix;
  } while (store.codes[code]);
  const expiresAt = now + LINK_CODE_TTL_MS;
  store.codes[code] = { sub, expiresAt };
  return { code, expiresAt };
}

export function pruneExpiredCodes(store: WhatsAppLinkStore, now: number): void {
  for (const [code, entry] of Object.entries(store.codes)) {
    if (entry.expiresAt <= now) delete store.codes[code];
  }
}

/** Extract a LINK-XXXXXXXX code from an inbound WhatsApp message body. */
export function extractLinkCode(body: string): string {
  const match = body.toUpperCase().match(/LINK-[A-Z0-9]{8}/);
  return match ? match[0] : "";
}

export type RedeemResult =
  | { ok: true; sub: string; phone: string }
  | { ok: false; reason: "unknown_code" | "expired_code" | "bad_phone" };

/**
 * Redeem a code from an inbound WhatsApp message. Single-use: the
 * code is consumed whether it succeeds or has expired. One WhatsApp
 * number links to exactly one account — relinking moves it.
 */
export function redeemLinkCode(
  store: WhatsAppLinkStore,
  code: string,
  rawPhone: string,
  now: number,
): RedeemResult {
  const phone = normalizePhone(rawPhone);
  if (!phone) return { ok: false, reason: "bad_phone" };
  const entry = store.codes[code];
  if (!entry) return { ok: false, reason: "unknown_code" };
  delete store.codes[code];
  if (entry.expiresAt <= now) return { ok: false, reason: "expired_code" };
  for (const [sub, link] of Object.entries(store.bySub)) {
    if (link.phone === phone && sub !== entry.sub) delete store.bySub[sub];
  }
  store.bySub[entry.sub] = { phone, linkedAt: now };
  return { ok: true, sub: entry.sub, phone };
}

export function subForPhone(
  store: WhatsAppLinkStore,
  rawPhone: string,
): string {
  const phone = normalizePhone(rawPhone);
  if (!phone) return "";
  for (const [sub, link] of Object.entries(store.bySub)) {
    if (link.phone === phone) return sub;
  }
  return "";
}

export function waMeUrl(sender: string, code: string): string {
  const digits = normalizePhone(sender) || DEFAULT_WHATSAPP_SENDER;
  return `https://wa.me/${digits}?text=${encodeURIComponent(code)}`;
}
