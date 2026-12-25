import type { Config } from "./config";

/**
 * Phone-number setup managed from the dashboard (Google admin only).
 * Pure logic, unit-tested; the registry Durable Object persists it
 * (DO storage + Turso `settings` best-effort). Saving a number here
 * does NOT provision anything at Twilio — the number only starts
 * working after the admin buys it with the promo balance and points
 * its Voice webhook at /twiml in the Twilio Console.
 *
 * Voice IDs are ElevenLabs voices for Conversation Relay, verified
 * against Twilio's voice-configuration docs (2026-12-14): the `-v4`
 * suffix selects the recommended ElevenLabs v4 model; an empty voice
 * lets Twilio pick its default for the language (vi-VN has its own
 * default voice, foH7s9fX31wFFH2yqrFa).
 */

export interface ForwardingSetup {
  enabled: boolean;
  /** E.164 number of the human/staff line. Empty = not configured. */
  number: string;
  onDtmfZero: boolean;
  onHumanRequest: boolean;
  /** Outside business hours, skip the agent entirely. */
  afterHours: boolean;
  /**
   * AI agent active 24/7: answer at any hour, ignoring business
   * hours, the outside-hours action and after-hours forwarding.
   * Default ON (Lee 17/12/2026): only an explicit false turns it off.
   */
  alwaysOn24x7: boolean;
  businessStart: string; // HH:MM local
  businessEnd: string; // HH:MM local
  timezone: string; // IANA
  /** Spoken to the caller before <Dial>. */
  message: string;
}

export interface CallControls {
  maxCallDurationSeconds: number;
  maxConcurrentCalls: number;
  rateLimitPerHour: number;
  /** 0 = no daily cap. Protects the promo balance. */
  dailyMinuteCap: number;
  outsideHoursAction: "forward" | "voicemail" | "message";
  voicemailMessage: string;
}

export interface PhoneSetup {
  /** E.164, e.g. +14155550123. Empty = no number attached yet. */
  phoneNumber: string;
  forwarding: ForwardingSetup;
  controls: CallControls;
  /** E.164 callers that get a short message and hangup. */
  blocklist: string[];
  /** E.164 callers that bypass the per-caller hourly rate limit. */
  priorityList: string[];
  /** ElevenLabs voice id (with -v4), or "" for Twilio's default. */
  voice: string;
  language: "en-US" | "vi-VN";
  /** Optional welcome greeting override; "" keeps the env default. */
  greeting: string;
  version: number;
  updatedAt: number | null;
}

export const PHONE_VOICES: Array<{ value: string; label: string; gender?: "male" | "female" }> = [
  { value: "", label: "Twilio default for the language (recommended)" },
  { value: "cgSgspJ2msm6clMCkdW9-v4", label: "Jessica — female, English, warm (ElevenLabs v4)", gender: "female" },
  { value: "21m00Tcm4TlvDq8ikWAM-v4", label: "Rachel — female, English, calm (ElevenLabs v4)", gender: "female" },
  { value: "EXAVITQu4vr4xnSDxMaL-v4", label: "Bella — female, English, soft (ElevenLabs v4)", gender: "female" },
  { value: "ZF6FPAbjXT4488VcRRnw-v4", label: "Amelia — female, British English, expressive (ElevenLabs v4)", gender: "female" },
  { value: "ErXwobaYiN019PkySvjV-v4", label: "Antoni — male, English, well-rounded (ElevenLabs v4)", gender: "male" },
  { value: "pNInz6obpgDQGcFmaJgB-v4", label: "Adam — male, English, deep (ElevenLabs v4)", gender: "male" },
  { value: "TxGEqnHWrfWFTfGW9XjX-v4", label: "Josh — male, English, deep and clear (ElevenLabs v4)", gender: "male" },
  { value: "foH7s9fX31wFFH2yqrFa-v4", label: "Vietnamese — male (ElevenLabs v4)", gender: "male" },
];

/** Gender of a dashboard voice. Empty selection falls back to the
 *  female Jessica voice at call time, so it counts as female. */
export function isMaleVoice(voice: string): boolean {
  const v = voice.trim();
  return PHONE_VOICES.some((o) => o.gender === "male" &&
    (o.value === v || o.value === v + "-v4" ||
     o.value.replace(/-v4$/, "") === v));
}

/** Vietnamese self-reference is always "em" on every inbound call,
 *  whatever voice gender is selected (Lee, 20/12/2026). */
export function vietnameseSelfPronoun(_voice: string): "em" {
  return "em";
}

export function voiceLabel(value: string): string {
  return PHONE_VOICES.find((v) => v.value === value)?.label ?? value;
}

export const PHONE_LANGUAGES = ["en-US", "vi-VN"] as const;

export function defaultForwarding(): ForwardingSetup {
  return {
    enabled: false,
    number: "",
    onDtmfZero: true,
    onHumanRequest: true,
    afterHours: false,
    alwaysOn24x7: true,
    businessStart: "09:00",
    businessEnd: "17:00",
    timezone: "Asia/Saigon",
    message: "Please hold while I connect you to a member of our team.",
  };
}

export function defaultCallControls(): CallControls {
  return {
    maxCallDurationSeconds: 240,
    maxConcurrentCalls: 10,
    rateLimitPerHour: 20,
    dailyMinuteCap: 0,
    outsideHoursAction: "forward",
    voicemailMessage:
      "Thanks for calling. We are outside business hours. Please leave a message after the tone.",
  };
}

export function defaultPhoneSetup(): PhoneSetup {
  return {
    phoneNumber: "",
    forwarding: defaultForwarding(),
    controls: defaultCallControls(),
    blocklist: [],
    priorityList: [],
    voice: "",
    language: "en-US",
    greeting: "",
    version: 0,
    updatedAt: null,
  };
}

/** Normalize "+1 (415) 555-0123" -> "+14155550123"; "" stays "". */
export function normalizePhoneNumber(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const stripped = raw.replace(/[\s().-]/g, "");
  if (stripped === "") return "";
  return /^\+[1-9]\d{6,14}$/.test(stripped) ? stripped : null;
}

export type PhoneSetupCheck =
  | { ok: true; setup: Omit<PhoneSetup, "version" | "updatedAt"> }
  | { ok: false; error: string };

function cleanText(raw: unknown, max: number): string {
  return typeof raw === "string"
    ? raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max + 1)
    : "";
}

function validTime(raw: unknown): raw is string {
  return typeof raw === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw);
}

function validTimezone(raw: unknown): raw is string {
  if (typeof raw !== "string" || !raw) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: raw });
    return true;
  } catch {
    return false;
  }
}

function validateNumberList(raw: unknown, label: string): string[] | string {
  if (raw === undefined) return [];
  const items = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(/[\n,;]+/)
      : null;
  if (!items) return `${label} must be a list of phone numbers.`;
  const out: string[] = [];
  for (const item of items) {
    if (typeof item === "string" && !item.trim()) continue;
    const n = normalizePhoneNumber(item);
    if (!n) return `${label} contains an invalid number. Use international format, e.g. +14155550123.`;
    if (!out.includes(n)) out.push(n);
  }
  if (out.length > 100) return `${label} is limited to 100 numbers.`;
  return out;
}

function intInRange(raw: unknown, fallback: number, min: number, max: number): number | null {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export function validatePhoneSetup(input: {
  phoneNumber?: unknown;
  voice?: unknown;
  language?: unknown;
  greeting?: unknown;
  forwarding?: unknown;
  controls?: unknown;
  blocklist?: unknown;
  priorityList?: unknown;
}): PhoneSetupCheck {
  const phoneNumber = normalizePhoneNumber(input.phoneNumber ?? "");
  if (phoneNumber === null) {
    return {
      ok: false,
      error: "Phone number must be international format, e.g. +14155550123 (or empty).",
    };
  }
  const voice = typeof input.voice === "string" ? input.voice : "";
  if (!PHONE_VOICES.some((v) => v.value === voice)) {
    return { ok: false, error: "Choose a voice from the list." };
  }
  const language = typeof input.language === "string" ? input.language : "en-US";
  if (!(PHONE_LANGUAGES as readonly string[]).includes(language)) {
    return { ok: false, error: "Language must be en-US or vi-VN." };
  }
  const greeting =
    typeof input.greeting === "string"
      ? input.greeting.replace(/[\u0000-\u001f\u007f]/g, " ").trim()
      : "";
  if (greeting.length > 300) {
    return { ok: false, error: "Welcome greeting must be 300 characters or less." };
  }
  const fRaw = (input.forwarding && typeof input.forwarding === "object"
    ? input.forwarding
    : {}) as Record<string, unknown>;
  const fDef = defaultForwarding();
  const forwarding: ForwardingSetup = {
    enabled: fRaw.enabled === true,
    number: "",
    onDtmfZero: fRaw.onDtmfZero !== false,
    onHumanRequest: fRaw.onHumanRequest !== false,
    afterHours: fRaw.afterHours === true,
    // 24/7 is the default: missing/junk = on, only explicit false = off.
    alwaysOn24x7: fRaw.alwaysOn24x7 !== false,
    businessStart: typeof fRaw.businessStart === "string" ? fRaw.businessStart : fDef.businessStart,
    businessEnd: typeof fRaw.businessEnd === "string" ? fRaw.businessEnd : fDef.businessEnd,
    timezone: typeof fRaw.timezone === "string" ? fRaw.timezone : fDef.timezone,
    message: cleanText(fRaw.message ?? fDef.message, 300),
  };
  const fwdNumber = normalizePhoneNumber(fRaw.number ?? "");
  if (fwdNumber === null) {
    return { ok: false, error: "Forwarding number must be international format, e.g. +14155550123 (or empty)." };
  }
  forwarding.number = fwdNumber;
  if (forwarding.enabled && !forwarding.number) {
    return { ok: false, error: "Enter a forwarding number before enabling call forwarding." };
  }
  if (forwarding.number && phoneNumber && forwarding.number === phoneNumber) {
    return { ok: false, error: "Forwarding number cannot be the RoamReady number itself." };
  }
  if (!validTime(forwarding.businessStart) || !validTime(forwarding.businessEnd)) {
    return { ok: false, error: "Business hours must be HH:MM (24-hour)." };
  }
  if (forwarding.businessStart === forwarding.businessEnd) {
    return { ok: false, error: "Business start and end cannot be the same time." };
  }
  if (!validTimezone(forwarding.timezone)) {
    return { ok: false, error: "Timezone must be an IANA name, e.g. Asia/Saigon." };
  }
  if (!forwarding.message || forwarding.message.length > 300) {
    return { ok: false, error: "Forwarding message must be 1-300 characters." };
  }
  const cRaw = (input.controls && typeof input.controls === "object"
    ? input.controls
    : {}) as Record<string, unknown>;
  const cDef = defaultCallControls();
  const maxCallDurationSeconds = intInRange(cRaw.maxCallDurationSeconds, cDef.maxCallDurationSeconds, 60, 1800);
  const maxConcurrentCalls = intInRange(cRaw.maxConcurrentCalls, cDef.maxConcurrentCalls, 1, 20);
  const rateLimitPerHour = intInRange(cRaw.rateLimitPerHour, cDef.rateLimitPerHour, 1, 60);
  const dailyMinuteCap = intInRange(cRaw.dailyMinuteCap, cDef.dailyMinuteCap, 0, 1000);
  if (maxCallDurationSeconds === null) return { ok: false, error: "Max call duration must be 60-1800 seconds." };
  if (maxConcurrentCalls === null) return { ok: false, error: "Max concurrent calls must be 1-20." };
  if (rateLimitPerHour === null) return { ok: false, error: "Per-caller limit must be 1-60 calls/hour." };
  if (dailyMinuteCap === null) return { ok: false, error: "Daily minute cap must be 0-1000 (0 = off)." };
  const outsideHoursAction = cRaw.outsideHoursAction ?? cDef.outsideHoursAction;
  if (!["forward", "voicemail", "message"].includes(String(outsideHoursAction))) {
    return { ok: false, error: "Outside-hours action must be forward, voicemail or message." };
  }
  const voicemailMessage = cleanText(cRaw.voicemailMessage ?? cDef.voicemailMessage, 300);
  if (!voicemailMessage || voicemailMessage.length > 300) {
    return { ok: false, error: "Voicemail message must be 1-300 characters." };
  }
  const controls: CallControls = {
    maxCallDurationSeconds, maxConcurrentCalls, rateLimitPerHour, dailyMinuteCap,
    outsideHoursAction: outsideHoursAction as CallControls["outsideHoursAction"],
    voicemailMessage,
  };
  const blocklist = validateNumberList(input.blocklist, "Blocklist");
  if (typeof blocklist === "string") return { ok: false, error: blocklist };
  const priorityList = validateNumberList(input.priorityList, "Priority list");
  if (typeof priorityList === "string") return { ok: false, error: priorityList };
  return {
    ok: true,
    setup: {
      phoneNumber, forwarding, controls, blocklist, priorityList,
      voice, language: language as PhoneSetup["language"], greeting,
    },
  };
}

/** Local HH:MM minutes in the forwarding timezone. */
export function localMinutes(timezone: string, now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * True when local time is outside the business window (wrap-safe).
 * Always-on 24/7 counts as permanently inside business hours, so
 * the outside-hours branch never triggers.
 */
export function isAfterHours(setup: PhoneSetup, now = new Date()): boolean {
  const f = setup.forwarding;
  if (f.alwaysOn24x7) return false;
  const cur = localMinutes(f.timezone, now);
  const start = toMinutes(f.businessStart);
  const end = toMinutes(f.businessEnd);
  const inside = start < end ? cur >= start && cur < end : cur >= start || cur < end;
  return !inside;
}

export function forwardingReady(setup: PhoneSetup): boolean {
  return setup.forwarding.enabled && Boolean(setup.forwarding.number);
}

/** Parse a stored setup (DO/Turso JSON); anything malformed -> default. */
export function parsePhoneSetup(raw: unknown): PhoneSetup {
  const fallback = defaultPhoneSetup();
  if (!raw || typeof raw !== "object") return fallback;
  const obj = raw as Record<string, unknown>;
  const check = validatePhoneSetup(obj);
  if (!check.ok) return fallback;
  return {
    ...check.setup,
    version: Number.isFinite(obj.version) ? Number(obj.version) : 0,
    updatedAt: Number.isFinite(obj.updatedAt) ? Number(obj.updatedAt) : null,
  };
}

/**
 * Overlay the saved setup on env config for TwiML: saved voice /
 * language / greeting win; empty fields keep the env defaults.
 */
export function applyPhoneSetup(config: Config, setup: PhoneSetup): Config {
  return {
    ...config,
    relayVoice: setup.voice || config.relayVoice,
    relayLanguage: setup.language || config.relayLanguage,
    welcomeGreeting: setup.greeting || config.welcomeGreeting,
  };
}

/** Public (non-admin) view: number masked to its last 3 digits. */
export function maskPhoneNumber(phoneNumber: string): string {
  if (!phoneNumber) return "";
  return phoneNumber.slice(0, 2) + "•••••" + phoneNumber.slice(-3);
}
