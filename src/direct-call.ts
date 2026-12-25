/**
 * Direct app calling (Android, NO AI): pure helpers shared by the
 * Worker front door and the registry Durable Object.
 *
 * A purchased number with the per-number "Direct app" toggle ON
 * rings the owner's Android app (Twilio Voice SDK client identity)
 * instead of the AI agent; the app can also dial out presenting
 * that purchased number as caller ID. Everything here is pure and
 * unit-tested; state/guards/metering live in worker/index.ts and
 * the credit charge in src/billing.ts.
 */
import { escapeXml } from "./twiml";

export const DIRECT_HOTLINE_NUMBER = "+17473468686";
export const DIRECT_CONSULT_NUMBER = "+19302006868";

/** Numbers that must NEVER ring the Android app as a purchased
 * Direct-app number, even if toggled ON: the RoamReady hotline
 * and the WhatsApp consult line. (Android -> hotline is routed
 * to the admin web app instead; see decideAndroidToWebRoute.) */
export const DIRECT_CALL_EXCLUDED_NUMBERS = [
  DIRECT_HOTLINE_NUMBER,
  DIRECT_CONSULT_NUMBER,
] as const;

export function isDirectCallExcluded(phoneNumber: string): boolean {
  return (DIRECT_CALL_EXCLUDED_NUMBERS as readonly string[])
    .includes(phoneNumber);
}

export type DirectCallDevice = "android" | "web";

/** Stable Voice SDK identity per user AND device: rr_<24 hex>.
 * Android keeps the original hash input (APK already shipped);
 * the browser gets a different hash input so a dashboard call to
 * the app never rings the browser itself. Both stay inside the
 * rr_<24hex> charset the Vercel token proxy already accepts, so
 * no proxy change is needed. Async because Workers/Node both
 * expose Web Crypto here. */
export async function directCallIdentity(
  sub: string, device: DirectCallDevice = "android",
): Promise<string> {
  const prefix = device === "web"
    ? "roamready-direct-web:" : "roamready-direct:";
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(prefix + sub));
  const hex = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  return "rr_" + hex.slice(0, 24);
}

export const DIRECT_IDENTITY_RE = /^rr_[0-9a-f]{24}$/;

/** Identity from a Twilio client From ("client:rr_..."), else "". */
export function identityFromClientFrom(from: string): string {
  const raw = (from ?? "").trim();
  const identity = raw.toLowerCase().startsWith("client:")
    ? raw.slice("client:".length).trim()
    : "";
  return DIRECT_IDENTITY_RE.test(identity) ? identity : "";
}

export type DirectDestinationResult =
  | { ok: true; destination: string }
  | { ok: false; code: string; error: string };

/**
 * Normalize a destination typed in the app to E.164-ish form:
 * strips separators, 00 -> +, and unambiguous Vietnamese trunk
 * numbers (0xxxxxxxxx mobile / 02xxxxxxxxx landline, or bare
 * 84xxxxxxxxx) -> +84... Other national formats stay untouched
 * and are refused by validateDirectDestination (guessing a
 * country would dial the wrong person).
 */
export function normalizeDirectDestination(raw: unknown): string {
  let cleaned = typeof raw === "string"
    ? raw.replace(/[\s().-]/g, "")
    : "";
  if (cleaned.startsWith("00")) cleaned = "+" + cleaned.slice(2);
  if (/^0[35789]\d{8}$/.test(cleaned) || /^02\d{9}$/.test(cleaned)) {
    cleaned = "+84" + cleaned.slice(1);
  } else if (/^84[35789]\d{8}$/.test(cleaned)) {
    cleaned = "+" + cleaned;
  }
  return cleaned;
}

/**
 * Validate an outbound destination dialed from the app.
 * E.164 (after the normalization above); emergency/short codes
 * and premium-rate ranges are refused (the app is not a
 * replacement for the phone dialer and premium numbers would
 * burn the Twilio balance).
 */
export function validateDirectDestination(
  raw: unknown,
): DirectDestinationResult {
  const cleaned = normalizeDirectDestination(raw);
  if (!cleaned) {
    return { ok: false, code: "invalid_destination",
      error: "Enter a phone number to call." };
  }
  const digits = cleaned.replace(/^\+/, "");
  // Emergency + short codes, with or without a leading +.
  if (/^(911|112|999|000|110|119|118|114|115|116|117|121|122|123|124|125|126|127|128|129)$/.test(digits) ||
      digits.length <= 6) {
    return { ok: false, code: "emergency_or_short_code",
      error: "Emergency and short-code numbers cannot be called from the app. Use your phone dialer." };
  }
  if (!/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return { ok: false, code: "invalid_destination",
      error: "Enter the number in international format, e.g. +14155550100." };
  }
  // Country lengths we can state exactly: NANP is +1 + 10 digits
  // and India is +91 + 10 digits. Catch a missing/extra digit in
  // the app instead of letting Twilio fail the Dial leg silently
  // (Lee's +919... attempts, 24/12).
  if ((cleaned.startsWith("+1") && cleaned.length !== 12) ||
      (cleaned.startsWith("+91") && cleaned.length !== 13)) {
    return { ok: false, code: "invalid_destination",
      error: "Enter the full international number, e.g. +919876543210." };
  }
  // Premium-rate ranges: NANP 1-900 / 1-976, UK 09xx, DE 0900,
  // AU 190x, generic 0900/0906/0909 after the calling code.
  const premium =
    /^\+1(900|976)\d{7}$/.test(cleaned) ||       // US/CA 900/976
    /^\+44(9\d{9})$/.test(cleaned) ||            // UK 09xx
    /^\+49(900|137)\d+$/.test(cleaned) ||        // DE 0900/0137
    /^\+61(190\d)\d+$/.test(cleaned) ||          // AU 190x
    /^\+33(89\d)\d+$/.test(cleaned) ||           // FR 089x
    /^\+34(80[367]|905)\d+$/.test(cleaned) ||    // ES 803/806/807/905
    /^\+39(899)\d+$/.test(cleaned) ||            // IT 899
    /^\+31(90[069])\d+$/.test(cleaned) ||        // NL 0900/0906/0909
    /^\+(32|41)(90\d)\d+$/.test(cleaned) ||      // BE/CH 090x
    /^\+43(900|93[01])\d+$/.test(cleaned);       // AT 0900/0930/0931
  if (premium) {
    return { ok: false, code: "premium_number",
      error: "Premium-rate numbers cannot be called from the app." };
  }
  return { ok: true, destination: cleaned };
}

/** Parse the stored directAppNumbers map (sub -> E.164 list),
 * dropping anything malformed or excluded. Default: all OFF. */
export function parseDirectAppNumbers(
  raw: unknown,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [sub, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!sub || !Array.isArray(list)) continue;
    const numbers = [...new Set(list.filter(
      (n): n is string => typeof n === "string" &&
        /^\+[1-9]\d{7,14}$/.test(n) && !isDirectCallExcluded(n)))];
    if (numbers.length) out[sub] = numbers;
  }
  return out;
}

export interface DirectCallConfig {
  twimlAppSid: string;
  pushCredentialSid: string;
}

export function parseDirectCallConfig(raw: unknown): DirectCallConfig {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw))
    ? raw as Record<string, unknown> : {};
  return {
    twimlAppSid: typeof r.twimlAppSid === "string" &&
      /^AP[0-9a-f]{32}$/.test(r.twimlAppSid) ? r.twimlAppSid : "",
    pushCredentialSid: typeof r.pushCredentialSid === "string" &&
      /^CR[0-9a-f]{32}$/.test(r.pushCredentialSid)
      ? r.pushCredentialSid : "",
  };
}

const xmlHead = `<?xml version="1.0" encoding="UTF-8"?>`;

/** Inbound: ring the owner's app client for 25s, then the action
 * URL decides voicemail/unavailable. No AI, no ConversationRelay. */
export function buildDirectDialClientTwiml(opts: {
  identity: string;
  /** Omit for inbound PSTN->app so the app sees the real caller;
   * Twilio defaults the client leg From to the inbound caller. */
  callerId?: string;
  timeLimitSeconds: number;
  actionUrl: string;
  statusCallbackUrl: string;
}): string {
  const timeLimit = Math.max(60, Math.floor(opts.timeLimitSeconds) || 60);
  return xmlHead + "<Response>" +
    `<Dial timeout="25" timeLimit="${timeLimit}" ` +
    (opts.callerId ? `callerId="${escapeXml(opts.callerId)}" ` : "") +
    `action="${escapeXml(opts.actionUrl)}" method="POST" ` +
    `statusCallback="${escapeXml(opts.statusCallbackUrl)}" ` +
    `statusCallbackMethod="POST" statusCallbackEvent="completed">` +
    `<Client>${escapeXml(opts.identity)}</Client></Dial></Response>`;
}

/** Outbound from the app: dial the PSTN destination presenting
 * the purchased number as caller ID. */
export function buildDirectDialNumberTwiml(opts: {
  destination: string;
  callerId: string;
  timeLimitSeconds: number;
  actionUrl: string;
  statusCallbackUrl: string;
}): string {
  const timeLimit = Math.max(60, Math.floor(opts.timeLimitSeconds) || 60);
  return xmlHead + "<Response>" +
    `<Dial timeout="30" timeLimit="${timeLimit}" ` +
    `callerId="${escapeXml(opts.callerId)}" ` +
    `action="${escapeXml(opts.actionUrl)}" method="POST" ` +
    `statusCallback="${escapeXml(opts.statusCallbackUrl)}" ` +
    // Non-terminal events are diagnostic only (metering ignores
    // them); they prove whether the PSTN leg rang/answered or
    // failed before ringing, with Twilio's ErrorCode.
    `statusCallbackMethod="POST" ` +
    `statusCallbackEvent="initiated ringing answered completed">` +
    `<Number>${escapeXml(opts.destination)}</Number></Dial></Response>`;
}

/** Missed direct call: say unavailable, then record a voicemail
 * (max 60s). The record action returns to the same endpoint with
 * a RecordingSid, which answers with a short thanks + hangup. */
export function buildDirectVoicemailTwiml(opts: {
  recordActionUrl: string;
  language?: string;
}): string {
  const vi = (opts.language ?? "").startsWith("vi");
  const msg = vi
    ? "Xin lỗi, hiện không có ai nghe máy. Anh chị vui lòng để lại lời nhắn sau tiếng bíp."
    : "Sorry, nobody is available to take your call. Please leave a message after the tone.";
  return xmlHead + "<Response>" +
    `<Say language="${vi ? "vi-VN" : "en-US"}">${escapeXml(msg)}</Say>` +
    `<Record maxLength="60" playBeep="true" timeout="5" ` +
    `action="${escapeXml(opts.recordActionUrl)}" method="POST"/>` +
    "</Response>";
}

/** Android app -> web app did not answer (tab closed, rejected,
 * busy): short bilingual notice, then hang up. Never AI/voicemail. */
export function buildDirectWebUnavailableTwiml(): string {
  return xmlHead + "<Response>" +
    `<Say language="en-US">The web app is not open or did not answer. Please try again later. Goodbye.</Say>` +
    `<Say language="vi-VN">Web app chưa mở hoặc không nghe máy. Anh chị vui lòng thử lại sau. Tạm biệt ạ.</Say>` +
    "<Hangup/></Response>";
}

/** Bilingual spoken notice + hangup for a refused direct call,
 * so the app user hears WHY instead of a silent disconnect. */
export function buildDirectBilingualHangupTwiml(
  en: string, vi: string,
): string {
  return xmlHead + "<Response>" +
    `<Say language="en-US">${escapeXml(en)}</Say>` +
    `<Say language="vi-VN">${escapeXml(vi)}</Say>` +
    "<Hangup/></Response>";
}

const DIRECT_CALL_ERROR_NOTICES: Record<string, [string, string]> = {
  kyc_required: [
    "Identity verification is required before direct app calling. Please complete verification in the dashboard. Goodbye.",
    "Anh chị cần hoàn tất xác minh danh tính trên dashboard trước khi gọi Direct app. Tạm biệt ạ."],
  numbers_disabled: [
    "Purchased numbers are not activated for this account yet. Please contact support. Goodbye.",
    "Số đã mua của tài khoản chưa được kích hoạt. Anh chị vui lòng liên hệ hỗ trợ. Tạm biệt ạ."],
  insufficient_credits: [
    "Not enough credits for this call. Please top up and try again. Goodbye.",
    "Không đủ credits cho cuộc gọi này. Anh chị vui lòng nạp thêm rồi thử lại. Tạm biệt ạ."],
  rate_limited: [
    "Too many calls in one hour. Please wait and try again. Goodbye.",
    "Anh chị đã gọi quá nhiều lần trong một giờ. Vui lòng chờ rồi thử lại. Tạm biệt ạ."],
  caller_not_direct: [
    "That caller number is not enabled for direct app calling. Goodbye.",
    "Số gọi đi chưa bật Direct app. Anh chị vui lòng bật Direct app cho số này rồi thử lại. Tạm biệt ạ."],
  blocked: [
    "That number cannot be called from the app. Goodbye.",
    "Số này không gọi được từ app. Tạm biệt ạ."],
  invalid_destination: [
    "That number cannot be called from the app. Enter the full international number, for example plus 84. Goodbye.",
    "Số này không gọi được từ app. Anh chị nhập số quốc tế đầy đủ, ví dụ cộng 84. Tạm biệt ạ."],
  emergency_or_short_code: [
    "Emergency and short-code numbers cannot be called from the app. Use your phone dialer. Goodbye.",
    "Số khẩn cấp và số ngắn không gọi được từ app. Anh chị dùng bàn phím điện thoại nhé. Tạm biệt ạ."],
  premium_number: [
    "Premium-rate numbers cannot be called from the app. Goodbye.",
    "Số cước phí cao không gọi được từ app. Tạm biệt ạ."],
  web_unavailable: [
    "The web app is not open or did not answer. Please try again later. Goodbye.",
    "Web app chưa mở hoặc không nghe máy. Anh chị vui lòng thử lại sau. Tạm biệt ạ."],
  disabled: [
    "This account has been disabled. Goodbye.",
    "Tài khoản này đã bị khóa. Tạm biệt ạ."],
  unknown_identity: [
    "This line is temporarily unavailable. Please refresh the app and try again. Goodbye.",
    "Đường gọi tạm thời không khả dụng. Anh chị làm mới app rồi thử lại. Tạm biệt ạ."],
  wrong_device: [
    "This call is not authorized. Goodbye.",
    "Cuộc gọi này không được phép. Tạm biệt ạ."],
};

/** Spoken refusal for a client-prepare / validation code. */
export function buildDirectCallErrorTwiml(code: string): string {
  const [en, vi] = DIRECT_CALL_ERROR_NOTICES[code] ?? [
    "This line is temporarily unavailable. Goodbye.",
    "Đường gọi tạm thời không khả dụng. Tạm biệt ạ."];
  return buildDirectBilingualHangupTwiml(en, vi);
}

/** Outbound PSTN leg ended unanswered: say why. A "failed" leg
 * is usually a provider block (destination country geo
 * permission off, invalid/unreachable number) — name that so
 * Lee/support can act instead of guessing. Busy/no-answer get
 * a plain notice. No credits are charged for any of these. */
export function buildDirectOutboundFailedTwiml(
  status: string, errorCode = "",
): string {
  if (status === "failed") {
    const code = String(errorCode).replace(/\D/g, "");
    if (code === "13227" || code === "21215") {
      return buildDirectBilingualHangupTwiml(
        "The call could not be completed. The destination country is not enabled for outbound calling yet. No credits were charged. Goodbye.",
        "Cuộc gọi không thực hiện được. Nước đích chưa được bật quyền gọi ra. Anh chị không bị trừ credits. Tạm biệt ạ.");
    }
    if (code === "13225" || code === "21216") {
      return buildDirectBilingualHangupTwiml(
        "The call was blocked by the phone provider. Please contact support so the destination can be reviewed. No credits were charged. Goodbye.",
        "Cuộc gọi bị nhà cung cấp chặn. Anh chị vui lòng liên hệ hỗ trợ để kiểm tra số đích. Anh chị không bị trừ credits. Tạm biệt ạ.");
    }
    if (code === "13224" || code === "21211") {
      return buildDirectBilingualHangupTwiml(
        "That destination number is not valid. Please check the full international number and try again. No credits were charged. Goodbye.",
        "Số đích không hợp lệ. Anh chị kiểm tra lại số quốc tế đầy đủ rồi thử lại. Anh chị không bị trừ credits. Tạm biệt ạ.");
    }
    if (code === "13247" || code === "21210" || code === "21212") {
      return buildDirectBilingualHangupTwiml(
        "The caller number cannot be used for this call. Please contact support. No credits were charged. Goodbye.",
        "Số gọi đi không dùng được cho cuộc gọi này. Anh chị vui lòng liên hệ hỗ trợ. Anh chị không bị trừ credits. Tạm biệt ạ.");
    }
    return buildDirectBilingualHangupTwiml(
      "The call could not be completed. The destination country may not be enabled for outbound calling yet, or the number is unreachable. No credits were charged. Goodbye.",
      "Cuộc gọi không thực hiện được. Nước đích có thể chưa được bật quyền gọi ra, hoặc số không liên lạc được. Anh chị không bị trừ credits. Tạm biệt ạ.");
  }
  if (status === "busy") {
    return buildDirectBilingualHangupTwiml(
      "The number is busy. No credits were charged. Goodbye.",
      "Số đang bận. Anh chị không bị trừ credits. Tạm biệt ạ.");
  }
  return buildDirectBilingualHangupTwiml(
    "The call was not answered. No credits were charged. Goodbye.",
    "Cuộc gọi không có người nghe máy. Anh chị không bị trừ credits. Tạm biệt ạ.");
}

/** Mask a phone number for diagnostic logs: country prefix +
 * last two digits only, never the full destination. */
export function maskDirectPhone(phone: string): string {
  const cleaned = String(phone ?? "").replace(/[\s().-]/g, "");
  if (cleaned.length <= 6) return cleaned ? "•••" : "";
  return cleaned.slice(0, 4) + "•••" + cleaned.slice(-2);
}

/** One-line direct-call diagnostic for the admin error log.
 * Callers must pass only safe fields (no identity/sub/email/
 * token); the destination is masked here. */
export function directCallLogMessage(fields: {
  event: string;
  route?: string;
  code?: string;
  destination?: string;
  callerNumber?: string;
  status?: string;
  errorCode?: string;
  seconds?: number;
  charged?: number;
  webRegistered?: boolean;
}): string {
  const parts = [`direct-call ${fields.event}`];
  if (fields.route) parts.push(`route=${fields.route}`);
  if (fields.code) parts.push(`code=${fields.code}`);
  if (fields.destination) {
    parts.push(`to=${maskDirectPhone(fields.destination)}`);
  }
  if (fields.callerNumber) {
    parts.push(`from=${maskDirectPhone(fields.callerNumber)}`);
  }
  if (fields.status) parts.push(`status=${fields.status}`);
  const errorCode = String(fields.errorCode ?? "").replace(/\D/g, "");
  if (errorCode) parts.push(`errorCode=${errorCode}`);
  if (typeof fields.seconds === "number") {
    parts.push(`seconds=${fields.seconds}`);
  }
  if (typeof fields.charged === "number") {
    parts.push(`charged=${fields.charged}`);
  }
  if (typeof fields.webRegistered === "boolean") {
    parts.push(`webRegistered=${fields.webRegistered}`);
  }
  return parts.join(" ");
}

export type AndroidToWebRoute =
  | "hotline-web" | "own-web" | "pstn" | "blocked-consult";

/** Pure routing decision for an Android-originated call.
 * - Hotline 8686 -> admin web identity (human support, no AI).
 * - Caller's own purchased number -> caller's own web identity.
 * - WhatsApp consult stays excluded/blocked from the app.
 * - Anything else (incl. another user's number) keeps the
 *   existing PSTN/AI routing unchanged.
 * Owner/admin facts are resolved server-side by the Worker;
 * a client-supplied target identity is never an input. */
export function decideAndroidToWebRoute(input: {
  destination: string;
  callerSub: string;
  destinationOwnerSub: string;
  destinationAdminOwned: boolean;
  callerIsAdmin: boolean;
}): AndroidToWebRoute {
  if (input.destination === DIRECT_CONSULT_NUMBER) {
    return "blocked-consult";
  }
  if (input.destination === DIRECT_HOTLINE_NUMBER) {
    return "hotline-web";
  }
  if (input.destinationOwnerSub &&
      input.destinationOwnerSub === input.callerSub) {
    return "own-web";
  }
  if (input.destinationAdminOwned && input.callerIsAdmin) {
    return "own-web";
  }
  return "pstn";
}

export function buildDirectHangupTwiml(message?: string, language = "en-US"): string {
  if (!message) return xmlHead + "<Response><Hangup/></Response>";
  return xmlHead + "<Response>" +
    `<Say language="${escapeXml(language)}">${escapeXml(message)}</Say>` +
    "<Hangup/></Response>";
}

/** Terminal Dial/Call statuses that end metering for a leg. */
export const DIRECT_TERMINAL_STATUSES = new Set([
  "completed", "answered", "busy", "no-answer", "failed", "canceled",
]);

export function directAnswered(status: string, seconds: number): boolean {
  return (status === "completed" || status === "answered") && seconds > 0;
}

/** Normalize a typed Direct app number to E.164, else "". */
export function normalizeDirectPhone(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let cleaned = raw.replace(/[\s().-]/g, "");
  if (cleaned.startsWith("00")) cleaned = "+" + cleaned.slice(2);
  return /^\+[1-9]\d{7,14}$/.test(cleaned) ? cleaned : "";
}

export type DirectWebCheckReason =
  | "ok" | "invalid_number" | "excluded_number" | "not_found"
  | "not_your_number" | "direct_app_off" | "numbers_disabled"
  | "kyc_required" | "target_not_activated"
  | "insufficient_credits";

/** Pure preflight decision for browser -> app. Owner identity is
 * never an input/output here; the Worker resolves it server-side. */
export function decideDirectWebCheck(input: {
  phoneNumber: string;
  found: boolean;
  directApp: boolean;
  mine: boolean;
  callerIsAdmin: boolean;
  callerGuardCode?: string;
  targetGuardCode?: string;
  callerCreditsOk: boolean;
}): { canCall: boolean; reason: DirectWebCheckReason; canEnable: boolean } {
  const canEnable = input.found && input.mine && !input.directApp &&
    !isDirectCallExcluded(input.phoneNumber);
  if (!normalizeDirectPhone(input.phoneNumber)) {
    return { canCall: false, reason: "invalid_number", canEnable: false };
  }
  if (isDirectCallExcluded(input.phoneNumber)) {
    return { canCall: false, reason: "excluded_number", canEnable: false };
  }
  if (!input.found) {
    return { canCall: false, reason: "not_found", canEnable: false };
  }
  if (!input.mine && !input.callerIsAdmin) {
    return { canCall: false, reason: "not_your_number", canEnable: false };
  }
  if (!input.directApp) {
    return { canCall: false, reason: "direct_app_off", canEnable };
  }
  if (input.callerGuardCode) {
    return { canCall: false, canEnable: false,
      reason: input.callerGuardCode === "kyc_required"
        ? "kyc_required" : "numbers_disabled" };
  }
  if (input.targetGuardCode) {
    return { canCall: false, reason: "target_not_activated",
      canEnable: false };
  }
  if (!input.callerCreditsOk) {
    return { canCall: false, reason: "insufficient_credits",
      canEnable: false };
  }
  return { canCall: true, reason: "ok", canEnable: false };
}

export interface DirectWebIdentityRecord {
  sub: string;
  isAdmin: boolean;
  expiresAt: number;
}

/** Parse/prune the server-side web-identity registry. This is how
 * TwiML knows a browser caller is admin: recorded at token mint
 * from the verified session, never trusted from call params. */
export function parseDirectWebIdentities(
  raw: unknown, now: number,
): Record<string, DirectWebIdentityRecord> {
  const out: Record<string, DirectWebIdentityRecord> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [identity, rec] of Object.entries(raw as Record<string, unknown>)) {
    if (!DIRECT_IDENTITY_RE.test(identity) || !rec ||
        typeof rec !== "object" || Array.isArray(rec)) continue;
    const r = rec as Record<string, unknown>;
    const sub = typeof r.sub === "string" ? r.sub : "";
    const expiresAt = Number(r.expiresAt ?? 0);
    if (!sub || !Number.isFinite(expiresAt) || expiresAt <= now) continue;
    out[identity] = { sub, isAdmin: r.isAdmin === true, expiresAt };
  }
  return out;
}

export type DirectCallHistoryDirection =
  "inbound" | "outbound" | "web" | "app-web";

export interface DirectCallHistoryEntry {
  id: string;
  direction: DirectCallHistoryDirection;
  peerNumber: string;
  ownNumber: string;
  status: string;
  seconds: number;
  charged: number;
  at: number;
}

/** Per-user cap for stored direct-call history (newest kept). */
export const DIRECT_CALL_HISTORY_LIMIT = 100;

const DIRECT_CALL_HISTORY_DIRECTIONS = new Set<string>([
  "inbound", "outbound", "web", "app-web",
]);

function sanitizeDirectCallHistoryEntry(
  raw: unknown,
): DirectCallHistoryEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id.trim().slice(0, 128) : "";
  const direction = typeof r.direction === "string" ? r.direction : "";
  const at = Number(r.at ?? 0);
  if (!id || !DIRECT_CALL_HISTORY_DIRECTIONS.has(direction) ||
      !Number.isFinite(at) || at <= 0) {
    return null;
  }
  const seconds = Number(r.seconds ?? 0);
  const charged = Number(r.charged ?? 0);
  return {
    id,
    direction: direction as DirectCallHistoryDirection,
    peerNumber: typeof r.peerNumber === "string"
      ? r.peerNumber.trim().slice(0, 32) : "",
    ownNumber: typeof r.ownNumber === "string"
      ? r.ownNumber.trim().slice(0, 32) : "",
    status: typeof r.status === "string"
      ? r.status.trim().slice(0, 32) : "",
    seconds: Number.isFinite(seconds)
      ? Math.max(0, Math.floor(seconds)) : 0,
    charged: Number.isFinite(charged)
      ? Math.max(0, Math.floor(charged)) : 0,
    at: Math.floor(at),
  };
}

/** Parse the stored directCallHistory map (sub -> entries),
 * dropping malformed rows, deduping by entry id, newest first,
 * capped per user. */
export function parseDirectCallHistory(
  raw: unknown,
): Record<string, DirectCallHistoryEntry[]> {
  const out: Record<string, DirectCallHistoryEntry[]> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [sub, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!sub || !Array.isArray(list)) continue;
    const seen = new Set<string>();
    const entries: DirectCallHistoryEntry[] = [];
    for (const item of list) {
      const entry = sanitizeDirectCallHistoryEntry(item);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      entries.push(entry);
    }
    entries.sort((a, b) => b.at - a.at);
    if (entries.length) {
      out[sub] = entries.slice(0, DIRECT_CALL_HISTORY_LIMIT);
    }
  }
  return out;
}

/** History for exactly one user; another user's entries are
 * never included. Newest first, at most 100. */
export function directCallHistoryForUser(
  raw: unknown, sub: string,
): DirectCallHistoryEntry[] {
  if (!sub) return [];
  return parseDirectCallHistory(raw)[sub] ?? [];
}

/** Append one finished call to a user's history. Dedupes by
 * entry id (direction + CallSid), so a Dial-action /
 * statusCallback race records the call once; keeps the newest
 * 100. Returns the full store to persist plus whether the entry
 * was newly added. */
export function appendDirectCallHistory(
  raw: unknown, sub: string, entry: DirectCallHistoryEntry,
): {
  store: Record<string, DirectCallHistoryEntry[]>;
  added: boolean;
  calls: DirectCallHistoryEntry[];
} {
  const store = parseDirectCallHistory(raw);
  const clean = sanitizeDirectCallHistoryEntry(entry);
  if (!sub || !clean) {
    return { store, added: false, calls: sub ? (store[sub] ?? []) : [] };
  }
  const mine = store[sub] ?? [];
  if (mine.some((e) => e.id === clean.id)) {
    return { store, added: false, calls: mine };
  }
  // Prepend, then stable-sort newest first so equal timestamps
  // keep the just-finished call ahead of older ones.
  const next = [clean, ...mine]
    .sort((a, b) => b.at - a.at)
    .slice(0, DIRECT_CALL_HISTORY_LIMIT);
  store[sub] = next;
  return { store, added: true, calls: next };
}

/** Build a history entry from a claimed pendingDirectCharges
 * entry at terminal status. Pending field meanings per branch:
 * - inbound: phoneNumber = called (own) number,
 *   callerNumber = the PSTN caller (peer).
 * - outbound / app-web: phoneNumber = destination (peer),
 *   callerNumber = purchased caller ID (own).
 * - web: phoneNumber = callerNumber = target purchased number.
 * Recorded for every terminal status, including charged=0
 * (no-answer / busy / failed / missed). */
export function buildDirectCallHistoryEntry(input: {
  callSid: string;
  direction: string;
  phoneNumber?: string;
  callerNumber?: string;
  startedAt?: number;
  status: string;
  seconds: number;
  charged: number;
  now?: number;
}): DirectCallHistoryEntry {
  const direction: DirectCallHistoryDirection =
    DIRECT_CALL_HISTORY_DIRECTIONS.has(input.direction)
      ? input.direction as DirectCallHistoryDirection
      : "inbound";
  const phoneNumber = typeof input.phoneNumber === "string"
    ? input.phoneNumber : "";
  const callerNumber = typeof input.callerNumber === "string"
    ? input.callerNumber : "";
  const startedAt = Number(input.startedAt ?? 0);
  const now = Number(input.now ?? Date.now());
  return {
    id: `${direction}:${input.callSid}`,
    direction,
    peerNumber: direction === "inbound" ? callerNumber : phoneNumber,
    ownNumber: direction === "inbound" ? phoneNumber : callerNumber,
    status: input.status,
    seconds: Math.max(0, Math.floor(Number(input.seconds) || 0)),
    charged: Math.max(0, Math.floor(Number(input.charged) || 0)),
    at: Number.isFinite(startedAt) && startedAt > 0
      ? Math.floor(startedAt)
      : (Number.isFinite(now) && now > 0 ? Math.floor(now) : Date.now()),
  };
}
