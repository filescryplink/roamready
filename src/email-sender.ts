/**
 * Setting > Email > Sender (Lee 22/12/2026): admin bulk email via
 * Twilio Email from the verified roamready.cv domain.
 *
 * Pure helpers shared by the Worker endpoint and unit tests; the
 * dashboard mirrors the CSV parsing client-side for preview. The
 * Twilio keys never reach here — the Worker forwards validated
 * chunks to the Vercel proxy (/api/email) with LLM_PROXY_SECRET.
 */

export interface EmailRecipient {
  email: string;
  name: string;
}

export interface RecipientParseResult {
  recipients: EmailRecipient[];
  invalid: number;
  duplicates: number;
  total: number;
}

export const EMAIL_SENDER_DOMAIN = "roamready.cv";
export const EMAIL_SENDER_MAX_RECIPIENTS = 1000;
export const EMAIL_SENDER_CHUNK = 100;
export const EMAIL_SENDER_PRICE_USD = 0.0013;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CAMPAIGN_ID_RE = /^[A-Za-z0-9_-]{8,80}$/;

export function validEmail(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : "";
}

function cleanName(raw: unknown): string {
  return typeof raw === "string"
    ? raw.replace(/[\r\n<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)
    : "";
}

/** Dedupe by lowercase email; first non-empty name wins. */
export function dedupeRecipients(
  list: EmailRecipient[],
): { recipients: EmailRecipient[]; duplicates: number } {
  const seen = new Map<string, EmailRecipient>();
  let duplicates = 0;
  for (const item of list) {
    const email = validEmail(item?.email);
    if (!email) continue;
    const existing = seen.get(email);
    if (existing) {
      duplicates += 1;
      if (!existing.name) existing.name = cleanName(item.name);
      continue;
    }
    seen.set(email, { email, name: cleanName(item.name) });
  }
  return { recipients: [...seen.values()], duplicates };
}

/** Minimal RFC-4180-ish CSV row splitter (quoted fields, "" escapes). */
export function splitCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = String(text || "").replace(/^﻿/, "");
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1; }
        else quoted = false;
      } else field += ch;
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === "," || ch === ";" || ch === "\t") {
      row.push(field); field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const EMAIL_HEADERS = ["email", "e-mail", "mail", "email address", "dia chi email", "địa chỉ email"];
const NAME_HEADERS = ["name", "full name", "fullname", "customer", "ten", "tên", "họ tên", "ho ten"];

/**
 * Parse an uploaded recipient CSV. Header row optional: when present,
 * the email column is required and name is optional; without a header
 * the first email-looking cell per row is used.
 */
export function parseRecipientCsv(text: string): RecipientParseResult {
  const rows = splitCsvRows(text);
  const found: EmailRecipient[] = [];
  let invalid = 0;
  let total = 0;
  if (!rows.length) return { recipients: [], invalid: 0, duplicates: 0, total: 0 };
  const header = rows[0].map((c) => c.trim().toLowerCase());
  const emailCol = header.findIndex((h) => EMAIL_HEADERS.includes(h));
  const nameCol = header.findIndex((h) => NAME_HEADERS.includes(h));
  const start = emailCol >= 0 ? 1 : 0;
  for (let r = start; r < rows.length; r += 1) {
    const cells = rows[r];
    total += 1;
    let email = "";
    let name = "";
    if (emailCol >= 0) {
      email = validEmail(cells[emailCol] ?? "");
      name = nameCol >= 0 ? cleanName(cells[nameCol]) : "";
    } else {
      for (const cell of cells) {
        const candidate = validEmail(cell);
        if (candidate) { email = candidate; break; }
      }
      name = cleanName(cells.find((c) => c.trim() && !validEmail(c)) ?? "");
    }
    if (!email) { invalid += 1; continue; }
    found.push({ email, name });
  }
  const { recipients, duplicates } = dedupeRecipients(found);
  return { recipients, invalid, duplicates, total };
}

/** Parse pasted recipients: one per line, "Name <email>" supported. */
export function parsePastedRecipients(text: string): RecipientParseResult {
  const found: EmailRecipient[] = [];
  let invalid = 0;
  let total = 0;
  for (const part of String(text || "").split(/[\n;]+/)) {
    const line = part.trim().replace(/,$/, "");
    if (!line) continue;
    total += 1;
    const angle = line.match(/^(.*?)<([^>]+)>$/);
    const email = validEmail(angle ? angle[2] : line.split(",")[0]);
    if (!email) { invalid += 1; continue; }
    found.push({
      email,
      name: cleanName(angle ? angle[1] : line.split(",").slice(1).join(",")),
    });
  }
  const { recipients, duplicates } = dedupeRecipients(found);
  return { recipients, invalid, duplicates, total };
}

export interface EmailCampaignInput {
  campaignId: string;
  fromName: string;
  fromAddress: string;
  subject: string;
  bodyText: string;
  recipients: EmailRecipient[];
  testOnly: boolean;
  scheduledAt?: number;
  /** Auto toggle: ON = remainder auto-continues next VN day. */
  autoContinue: boolean;
  settings?: Partial<EmailSendSettings>;
}

export type SanitizeResult =
  | { ok: true; campaign: EmailCampaignInput }
  | { ok: false; status: number; error: string };

/** Validate one Sender campaign before anything is sent. */
export function sanitizeEmailCampaign(input: unknown): SanitizeResult {
  const body = (input && typeof input === "object")
    ? input as Record<string, unknown> : {};
  const campaignId = typeof body.campaignId === "string" ? body.campaignId.trim() : "";
  if (!CAMPAIGN_ID_RE.test(campaignId)) {
    return { ok: false, status: 400, error: "Invalid campaign id." };
  }
  const fromAddress = validEmail(body.fromAddress);
  if (!fromAddress || !fromAddress.endsWith("@" + EMAIL_SENDER_DOMAIN)) {
    return {
      ok: false, status: 400,
      error: `From address must be @${EMAIL_SENDER_DOMAIN}.`,
    };
  }
  const fromName = cleanName(body.fromName) || "RoamReady";
  const subject = typeof body.subject === "string"
    ? body.subject.replace(/[\r\n]+/g, " ").trim().slice(0, 200) : "";
  if (!subject) return { ok: false, status: 400, error: "Subject is required." };
  const bodyText = typeof body.bodyText === "string"
    ? body.bodyText.trim().slice(0, 20000) : "";
  if (!bodyText) return { ok: false, status: 400, error: "Email body is required." };
  const rawList = Array.isArray(body.recipients) ? body.recipients : [];
  if (rawList.length > EMAIL_SENDER_MAX_RECIPIENTS * 2) {
    return { ok: false, status: 413, error: "Too many recipients." };
  }
  const parsed: EmailRecipient[] = [];
  for (const item of rawList) {
    const rec = (item && typeof item === "object")
      ? item as Record<string, unknown> : {};
    const email = validEmail(rec.email);
    if (email) parsed.push({ email, name: cleanName(rec.name) });
  }
  const { recipients } = dedupeRecipients(parsed);
  if (!recipients.length) {
    return { ok: false, status: 400, error: "No valid recipient emails." };
  }
  if (recipients.length > EMAIL_SENDER_MAX_RECIPIENTS) {
    return {
      ok: false, status: 413,
      error: `Max ${EMAIL_SENDER_MAX_RECIPIENTS} recipients per campaign.`,
    };
  }
  const scheduledAt = typeof body.scheduledAt === "number" &&
    Number.isFinite(body.scheduledAt) ? Math.floor(body.scheduledAt) : 0;
  if (scheduledAt && scheduledAt <= Date.now()) {
    return { ok: false, status: 400, error: "Schedule time must be in the future." };
  }
  if (scheduledAt > Date.now() + 30 * 24 * 3600 * 1000) {
    return { ok: false, status: 400, error: "Schedule at most 30 days ahead." };
  }
  const testOnly = body.testOnly === true;
  if (testOnly && recipients.length !== 1) {
    return { ok: false, status: 400, error: "Test send needs exactly one recipient." };
  }
  // Scheduled auto-send always auto-continues; otherwise the Auto
  // toggle decides (absent = legacy default ON).
  const autoContinue = scheduledAt ? true : body.autoContinue !== false;
  return {
    ok: true,
    campaign: { campaignId, fromName, fromAddress, subject, bodyText, recipients,
      testOnly, autoContinue, ...(scheduledAt ? { scheduledAt } : {}),
      ...(body.settings && typeof body.settings === "object"
        ? { settings: body.settings as Partial<EmailSendSettings> } : {}) },
  };
}

export function chunkRecipients<T>(list: T[], size = EMAIL_SENDER_CHUNK): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
  return chunks;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Plain text -> simple HTML. {{name}} Liquid placeholders survive
 * escaping (braces are not escaped) so Twilio personalizes per
 * recipient from variables.name.
 */
export const EMAIL_LOGO_URL = "https://roamready.cv/logo-full.png";
/** Fixed WhatsApp consult line in every Sender email (Lee 23/12/2026). */
export const EMAIL_WHATSAPP_NUMBER = "19302006868";
export const EMAIL_WHATSAPP_DISPLAY = "+1 930 200 6868";
export const EMAIL_WHATSAPP_URL =
  "https://wa.me/" + EMAIL_WHATSAPP_NUMBER +
  "?text=Hi%20RoamReady%2C%20I%20have%20a%20question.";
export const EMAIL_WHATSAPP_ICON_URL =
  "https://roamready.cv/whatsapp-icon.png";
const EMAIL_WHATSAPP_TEXT_FOOTER =
  "\n\n--\nWhatsApp: " + EMAIL_WHATSAPP_DISPLAY +
  "\n" + EMAIL_WHATSAPP_URL;

/**
 * Plain-text part of every Sender email carries the same fixed
 * WhatsApp connect/chat link as the HTML button. Idempotent: a body
 * that already ends with the footer (e.g. re-sent pending content)
 * is returned unchanged, so the link never stacks up twice.
 */
export function emailTextWithWhatsAppFooter(bodyText: string): string {
  const raw = String(bodyText || "").trimEnd();
  if (!raw) return EMAIL_WHATSAPP_TEXT_FOOTER.trimStart();
  return raw.endsWith(EMAIL_WHATSAPP_URL)
    ? raw : raw + EMAIL_WHATSAPP_TEXT_FOOTER;
}

export function emailTextToHtml(bodyText: string, campaignTagValue = ""): string {
  const raw = String(bodyText || "").trim();
  const looksHtml = /<(p|br|div|a|strong|em|ul|ol|li|h[1-6]|table|img)\b/i.test(raw);
  // Linkify bare URLs in plain-text bodies: otherwise Gmail
  // auto-linkifies them straight to the target, bypassing the
  // /api/email-click tracking rewrite below (Lee click test 22/12).
  const linkify = (escaped: string): string => escaped.replace(
    /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi, (match) => {
      const trail = match.match(/[.,!?;:)\]]+$/)?.[0] ?? "";
      const url = trail ? match.slice(0, -trail.length) : match;
      const href = /^www\./i.test(url) ? "https://" + url : url;
      return '<a href="' + href + '" style="color:#0e7490">' +
        url + "</a>" + trail;
    });
  let content = looksHtml ? raw : raw.split(/\n{2,}/)
    .map((p) => "<p style=\"margin:0 0 16px\">" +
      linkify(escapeHtml(p.trim())).replace(/\n/g, "<br>") + "</p>")
    .join("\n");
  // RoamReady open/click tracking: Twilio comms API has no CLICKED
  // status and Console exposes no engagement webhook, so links are
  // rewritten through /api/email-click and a 1px /api/email-open
  // pixel is embedded; {{rcpt}} is filled per recipient by Twilio
  // Liquid variables. Only for real campaign sends (tag present).
  const tag = campaignTagValue.replace(/[^A-Za-z0-9._~-]/g, "").slice(0, 25);
  const trackBase = tag
    ? "https://roamready.cv/api/email-click?c=" + tag +
      "&e={{ rcpt | default: '' }}&u="
    : "";
  const rewriteLinks = (html: string): string => !tag ? html
    : html.replace(/href="(https?:\/\/[^"]+)"/gi,
        (_m, url: string) =>
          'href="' + trackBase +
          encodeURIComponent(url.replace(/&amp;/g, "&")) + '"');
  content = rewriteLinks(content);
  const pixel = tag
    ? '<img src="https://roamready.cv/api/email-open?c=' + tag +
      "&e={{ rcpt | default: '' }}\" width=\"1\" height=\"1\" alt=\"\" " +
      'style="display:none">'
    : "";
  return "<!DOCTYPE html><html><head><meta charset=\"utf-8\">" +
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"></head>" +
    "<body style=\"margin:0;padding:0;background:#f4f6f8;" +
    "font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#111\">" +
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" " +
    "style=\"background:#f4f6f8;padding:24px 12px\"><tr><td align=\"center\">" +
    "<table role=\"presentation\" width=\"600\" cellpadding=\"0\" cellspacing=\"0\" " +
    "style=\"width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden\">" +
    "<tr><td style=\"background:#0b1220;padding:20px 24px\">" +
    "<a href=\"" + (tag ? trackBase + encodeURIComponent("https://roamready.cv") : "https://roamready.cv") + "\" style=\"text-decoration:none\">" +
    "<img src=\"" + EMAIL_LOGO_URL + "\" alt=\"RoamReady\" width=\"220\" " +
    "style=\"display:block;width:220px;max-width:80%;height:auto;border:0\"></a></td></tr>" +
    "<tr><td style=\"padding:24px\">" + content + "</td></tr>" +
    "<tr><td style=\"padding:14px 24px;border-top:1px solid #e5e9ee;" +
    "font-size:13px;color:#667085\">RoamReady &middot; " +
    "<a href=\"" + (tag ? trackBase + encodeURIComponent("https://roamready.cv") : "https://roamready.cv") + "\" style=\"color:#0e7490;text-decoration:none\">roamready.cv</a>" +
    " &middot; <a href=\"mailto:contact@roamready.cv\" " +
    "style=\"color:#0e7490;text-decoration:none\">contact@roamready.cv</a>" +
    // Compact fixed WhatsApp line (Lee 23/12/2026): logo + number
    // only, no big button. Alt text keeps it readable when the
    // mail client blocks images. Lee chose click counting over
    // Android app handoff (23/12): the href goes through
    // /api/email-click (+ SendGrid wrapping) so Reports counts
    // WhatsApp taps, accepting that Android taps land on
    // WhatsApp Web instead of the installed app.
    "<br><a href=\"" + (tag ? trackBase + encodeURIComponent(EMAIL_WHATSAPP_URL) : EMAIL_WHATSAPP_URL) + "\" " +
    "style=\"color:#128c4b;font-weight:bold;text-decoration:none\">" +
    "<img src=\"" + EMAIL_WHATSAPP_ICON_URL + "\" width=\"18\" height=\"18\" " +
    "alt=\"WhatsApp\" style=\"vertical-align:-4px;border:0\"> " +
    EMAIL_WHATSAPP_DISPLAY + "</a>" +
    "</td></tr></table>" + pixel + "</td></tr></table></body></html>";
}

export interface EmailCampaignRecord {
  id: string;
  status: "scheduled" | "queued" | "sending" | "sent" | "partial" | "failed" | "cancelled";
  count: number;
  sent: number;
  failed: number;
  testOnly: boolean;
  subject: string;
  createdAt: number;
  updatedAt: number;
  operationIds: string[];
  lastError?: string;
  tag?: string;
  suppressedSkipped?: number;
  recipientStates?: Record<string, RecipientState>;
  /** Full roster (email+name) for Reports recipient popup. */
  recipients?: EmailRecipient[];
  scheduledAt?: number;
  /** Auto-continue remainder next VN day; default true when queued. */
  autoContinue?: boolean;
  pending?: {
    fromName: string; fromAddress: string; bodyText: string;
    recipients: EmailRecipient[];
  };
  /** Sent content kept for Reports "view email" popup (Lee 22/12).
   *  Separate from pending, which is cleared once sending finishes. */
  content?: { fromName: string; fromAddress: string; bodyText: string };
  /** Set on a "resend to unopened" campaign: the source campaign id. */
  resendOf?: string;
  /** Starred in Reports for quick filtering (Lee 23/12/2026).
   *  Display-only: never affects sending, queue or metrics. */
  starred?: boolean;
}

export interface RecipientState {
  sent?: boolean;
  delivered?: boolean;
  opens?: number;
  clicks?: number;
  bounced?: boolean;
  spam?: boolean;
  failed?: boolean;
  updatedAt?: number;
}

/** Short tag value (<=25 chars) mapping Twilio events to a campaign. */
export function campaignTag(campaignId: string): string {
  return campaignId.replace(/[^A-Za-z0-9._~-]/g, "").slice(0, 25);
}

export interface EmailEvent {
  email: string;
  type: "delivered" | "open" | "click" | "bounce" | "spam" | "failed";
  campaign: string;
}

const EVENT_TYPES: Record<string, EmailEvent["type"]> = {
  delivered: "delivered", open: "open", opened: "open",
  click: "click", clicked: "click", bounce: "bounce",
  bounced: "bounce", undelivered: "bounce",
  spamreport: "spam", spam_report: "spam", spam: "spam",
  complaint: "spam", dropped: "failed", failed: "failed",
  unsubscribe: "spam",
};

/** Parse SendGrid-style array or comms-style object event payloads. */
export function parseEmailEvents(payload: unknown): EmailEvent[] {
  const list = Array.isArray(payload) ? payload
    : payload && typeof payload === "object" &&
      Array.isArray((payload as Record<string, unknown>).events)
      ? (payload as Record<string, unknown>).events as unknown[]
      : payload && typeof payload === "object" ? [payload] : [];
  const out: EmailEvent[] = [];
  for (const item of list.slice(0, 500)) {
    if (!item || typeof item !== "object") continue;
    const e = item as Record<string, unknown>;
    const to = e.to && typeof e.to === "object"
      ? e.to as Record<string, unknown> : {};
    const email = validEmail(e.email ?? e.recipient ?? to.address);
    const rawType = String(e.event ?? e.type ?? e.status ?? "")
      .toLowerCase().replace(/[\s-]/g, "_");
    const type = EVENT_TYPES[rawType];
    if (!email || !type) continue;
    const tags = e.tags && typeof e.tags === "object"
      ? e.tags as Record<string, unknown> : {};
    const args = e.unique_args && typeof e.unique_args === "object"
      ? e.unique_args as Record<string, unknown> : {};
    const campaign = String(
      e.campaign ?? e.campaignId ?? tags.campaign ?? args.campaign ?? "",
    ).slice(0, 80);
    out.push({ email, type, campaign });
  }
  return out;
}

/** Apply events to a campaign record; unique opens counted per recipient. */
export function applyEmailEvents(
  record: EmailCampaignRecord, events: EmailEvent[],
): string[] {
  record.recipientStates = record.recipientStates ?? {};
  const suppress: string[] = [];
  for (const ev of events) {
    const st = record.recipientStates[ev.email] ??
      (record.recipientStates[ev.email] = {});
    if (ev.type === "delivered") st.delivered = true;
    else if (ev.type === "open") { st.delivered = true; st.opens = (st.opens ?? 0) + 1; }
    else if (ev.type === "click") { st.delivered = true; st.clicks = (st.clicks ?? 0) + 1; }
    else if (ev.type === "bounce") { st.bounced = true; suppress.push(ev.email); }
    else if (ev.type === "spam") { st.spam = true; suppress.push(ev.email); }
    else st.failed = true;
    st.updatedAt = Date.now();
  }
  record.updatedAt = Date.now();
  return suppress;
}

export interface CampaignReport {
  id: string; subject: string; testOnly: boolean; status: string;
  createdAt: number; recipients: number; sent: number; failed: number;
  suppressedSkipped: number; delivered: number; openedUnique: number;
  opensTotal: number; openRate: number; clickedUnique: number;
  clicksTotal: number; clickRate: number; bounced: number;
  spam: number; lastError?: string;
  scheduledAt?: number; pendingCount: number;
  autoContinue: boolean; nextSendAt?: number;
  /** Sent (accepted or delivered) but never opened or clicked. */
  unopened: number; unopenedRate: number;
  /** False for older campaigns whose body was never stored:
   *  the unopened list is viewable but Resend is disabled. */
  contentStored: boolean;
  resendOf?: string;
  starred: boolean;
  /** Sender identity for Reports search; "" on legacy records. */
  fromName: string; fromAddress: string;
}

export function campaignReport(
  record: EmailCampaignRecord,
  suppressed: Record<string, unknown> = {},
): CampaignReport {
  const states = Object.values(record.recipientStates ?? {});
  const delivered = states.filter((s) => s.delivered).length;
  const openedUnique = states.filter((s) => (s.opens ?? 0) > 0).length;
  const clickedUnique = states.filter((s) => (s.clicks ?? 0) > 0).length;
  const base = delivered || record.sent || 0;
  const pct = (n: number) => base ? Math.round((n / base) * 1000) / 10 : 0;
  const unopenedCount = unopenedRecipients(record, suppressed).length;
  return {
    id: record.id, subject: record.subject, testOnly: record.testOnly,
    status: record.status, createdAt: record.createdAt,
    recipients: record.count, sent: record.sent, failed: record.failed,
    suppressedSkipped: record.suppressedSkipped ?? 0,
    delivered, openedUnique,
    opensTotal: states.reduce((a, s) => a + (s.opens ?? 0), 0),
    openRate: pct(openedUnique), clickedUnique,
    clicksTotal: states.reduce((a, s) => a + (s.clicks ?? 0), 0),
    clickRate: pct(clickedUnique),
    bounced: states.filter((s) => s.bounced).length,
    spam: states.filter((s) => s.spam).length,
    ...(record.lastError ? { lastError: record.lastError } : {}),
    ...(record.scheduledAt ? { scheduledAt: record.scheduledAt } : {}),
    pendingCount: record.pending?.recipients.length ?? 0,
    autoContinue: record.autoContinue !== false,
    ...(record.status === "queued" && record.scheduledAt
      ? { nextSendAt: record.scheduledAt } : {}),
    unopened: unopenedCount,
    unopenedRate: pct(unopenedCount),
    contentStored: Boolean(
      record.content?.bodyText || record.pending?.bodyText),
    ...(record.resendOf ? { resendOf: record.resendOf } : {}),
    starred: record.starred === true,
    fromName: record.content?.fromName ?? record.pending?.fromName ?? "",
    fromAddress: record.content?.fromAddress ??
      record.pending?.fromAddress ?? "",
  };
}

/** Toggle the Reports star on a campaign record (display-only). */
export function setCampaignStarred(
  record: EmailCampaignRecord, starred: boolean,
): EmailCampaignRecord {
  record.starred = starred === true;
  return record;
}


export type CampaignRecipientStatus =
  "all" | "sent" | "delivered" | "opened" | "clicked" | "unopened" |
  "bounced" | "spam" | "failed" | "pending";
export interface CampaignRecipientRow {
  email: string; name: string; status: string;
  opens: number; clicks: number; updatedAt?: number;
}
/** Recipient list for one Reports metric popup (admin only). */
export function campaignRecipients(
  record: EmailCampaignRecord, status: string,
  suppressed: Record<string, unknown> = {},
): CampaignRecipientRow[] {
  const wanted = (["all","sent","delivered","opened","clicked","unopened",
    "bounced","spam","failed","pending"].includes(status)
    ? status : "all") as CampaignRecipientStatus;
  const names = new Map<string, string>();
  for (const r of record.recipients ?? []) names.set(r.email, r.name || "");
  for (const r of record.pending?.recipients ?? []) {
    if (!names.has(r.email)) names.set(r.email, r.name || "");
  }
  const pending = new Set(
    (record.pending?.recipients ?? []).map((r) => r.email));
  const emails = new Set<string>([
    ...names.keys(), ...Object.keys(record.recipientStates ?? {})]);
  const rows: CampaignRecipientRow[] = [];
  for (const email of emails) {
    const st = record.recipientStates?.[email] ?? {};
    const isPending = pending.has(email);
    // "Sent, not opened" (Lee 23/12/2026): handed to the provider
    // (st.sent) or confirmed delivered, with no open and no click.
    // Delivery events can lag, so accepted-but-unconfirmed counts;
    // bounced/spam/failed and still-queued pending never count.
    const isUnopened = Boolean(st.sent || st.delivered) &&
      !(st.opens ?? 0) && !(st.clicks ?? 0) &&
      !st.bounced && !st.spam && !st.failed && !isPending &&
      !suppressed[email];
    const label = wanted === "unopened" && isUnopened ? "unopened"
      : st.spam ? "spam" : st.bounced ? "bounced"
      : st.failed ? "failed" : (st.clicks ?? 0) > 0 ? "clicked"
      : (st.opens ?? 0) > 0 ? "opened" : st.delivered ? "delivered"
      : isPending ? "pending" : st.sent ? "sent" : "pending";
    const match = wanted === "all" ? true
      : wanted === "sent" ? Boolean(st.sent || st.delivered ||
          st.bounced || st.spam || (st.opens ?? 0) > 0 ||
          (st.clicks ?? 0) > 0)
      : wanted === "delivered" ? Boolean(st.delivered)
      : wanted === "opened" ? (st.opens ?? 0) > 0
      : wanted === "clicked" ? (st.clicks ?? 0) > 0
      : wanted === "unopened" ? isUnopened
      : wanted === "bounced" ? Boolean(st.bounced)
      : wanted === "spam" ? Boolean(st.spam)
      : wanted === "failed" ? Boolean(st.failed)
      : isPending;
    if (!match) continue;
    rows.push({ email, name: names.get(email) ?? "", status: label,
      opens: st.opens ?? 0, clicks: st.clicks ?? 0,
      ...(st.updatedAt ? { updatedAt: st.updatedAt } : {}) });
  }
  return rows.sort((a, b) => a.email.localeCompare(b.email));
}

/** Recipients sent to but never opened/clicked (see isUnopened). */
export function unopenedRecipients(
  record: EmailCampaignRecord,
  suppressed: Record<string, unknown> = {},
): EmailRecipient[] {
  return campaignRecipients(record, "unopened", suppressed)
    .map((r) => ({ email: r.email, name: r.name }));
}

/** Campaign/resend id shape shared by Sender and resend actions. */
export function validEmailCampaignId(id: unknown): string {
  const value = typeof id === "string" ? id.trim() : "";
  return CAMPAIGN_ID_RE.test(value) ? value : "";
}

export type ResendPlan =
  | { ok: true; record: EmailCampaignRecord; skipped: number }
  | { ok: false; code: "no-content" | "no-recipients"; skipped: number };

/**
 * Build the NEW campaign for "Resend to unopened" (Lee 23/12/2026):
 * same from/subject/body ({{name}} and the fixed WhatsApp footer are
 * re-applied by the normal send path), recipients recomputed
 * server-side from the source record and re-checked against the
 * suppression list. Older campaigns without a stored body cannot
 * resend. The caller stores this record under newId BEFORE sending,
 * so a re-POST with the same resend id never sends twice.
 */
export function buildResendRecord(
  source: EmailCampaignRecord, newId: string,
  suppressed: Record<string, unknown>, now = Date.now(),
): ResendPlan {
  const content = campaignContent(source);
  if (!content.stored || !content.bodyText || !content.fromAddress) {
    return { ok: false, code: "no-content", skipped: 0 };
  }
  const { sendable, skipped } = filterSuppressed(
    unopenedRecipients(source), suppressed);
  if (!sendable.length) {
    return { ok: false, code: "no-recipients", skipped };
  }
  const body = {
    fromName: content.fromName || "RoamReady",
    fromAddress: content.fromAddress,
    bodyText: content.bodyText,
  };
  return {
    ok: true,
    skipped,
    record: {
      id: newId,
      status: "sending",
      count: sendable.length,
      sent: 0,
      failed: 0,
      testOnly: source.testOnly,
      subject: source.subject,
      createdAt: now,
      updatedAt: now,
      operationIds: [],
      tag: campaignTag(newId),
      suppressedSkipped: skipped,
      recipientStates: {},
      recipients: sendable,
      // Remainder over today's daily limit auto-continues tomorrow,
      // exactly like a Sender campaign with Auto ON.
      autoContinue: true,
      pending: { ...body, recipients: sendable },
      content: { ...body },
      resendOf: source.id,
    },
  };
}

/** Split recipients into sendable vs suppressed (hard bounce/spam). */
export function filterSuppressed(
  recipients: EmailRecipient[], suppressed: Record<string, unknown>,
): { sendable: EmailRecipient[]; skipped: number } {
  const sendable = recipients.filter((r) => !suppressed[r.email]);
  return { sendable, skipped: recipients.length - sendable.length };
}

/** Stored record wins: a re-POSTed campaignId never sends twice. */
export function campaignAlreadyRecorded(
  existing: unknown,
): EmailCampaignRecord | null {
  if (!existing || typeof existing !== "object") return null;
  const rec = existing as Partial<EmailCampaignRecord>;
  if (typeof rec.id !== "string" || typeof rec.status !== "string") return null;
  return rec as EmailCampaignRecord;
}

/** Merge Twilio per-recipient statuses (idempotent, no double opens). */
export function applyRecipientStatuses(
  record: EmailCampaignRecord,
  list: { email: string; status: string }[],
): string[] {
  record.recipientStates = record.recipientStates ?? {};
  const suppress: string[] = [];
  for (const item of list) {
    const email = validEmail(item.email);
    if (!email) continue;
    const st = record.recipientStates[email] ??
      (record.recipientStates[email] = {});
    const status = String(item.status || "").toUpperCase();
    if (status === "DELIVERED") st.delivered = true;
    else if (status === "OPENED" || status === "CLICKED") {
      st.delivered = true;
      st.opens = Math.max(st.opens ?? 0, 1);
      if (status === "CLICKED") st.clicks = Math.max(st.clicks ?? 0, 1);
    } else if (status === "UNDELIVERED") {
      st.bounced = true; suppress.push(email);
    } else if (status === "FAILED") st.failed = true;
    if (status) { st.sent = true; st.updatedAt = Date.now(); }
  }
  record.updatedAt = Date.now();
  return suppress;
}

export interface EmailSendSettings {
  batchSize: number; delaySeconds: number;
  dailyLimit: number; hourlyLimit: number;
}
export const DEFAULT_EMAIL_SETTINGS: EmailSendSettings = {
  batchSize: 50, delaySeconds: 10, dailyLimit: 100, hourlyLimit: 0,
};
const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" ? Math.floor(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
export function sanitizeEmailSettings(
  input: unknown, base: EmailSendSettings = DEFAULT_EMAIL_SETTINGS,
): EmailSendSettings {
  const b = input && typeof input === "object"
    ? input as Record<string, unknown> : {};
  return {
    batchSize: clampInt(b.batchSize, 1, 100, base.batchSize),
    delaySeconds: clampInt(b.delaySeconds, 0, 120, base.delaySeconds),
    dailyLimit: clampInt(b.dailyLimit, 1, 3900, base.dailyLimit),
    hourlyLimit: clampInt(b.hourlyLimit, 0, 1000, base.hourlyLimit),
  };
}
/** Calendar date key in Asia/Ho_Chi_Minh for the daily quota. */
export function vnDateKey(ts: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh", year: "numeric",
    month: "2-digit", day: "2-digit",
  }).format(new Date(ts));
}
export function quotaRemaining(
  settings: EmailSendSettings, sentToday: number, sentThisHour = 0,
): number {
  const daily = Math.max(0, settings.dailyLimit - sentToday);
  if (!settings.hourlyLimit) return daily;
  return Math.min(daily, Math.max(0, settings.hourlyLimit - sentThisHour));
}
export function pacingPlan(
  count: number, settings: EmailSendSettings,
): { batches: number; totalDelaySeconds: number } {
  const batches = Math.max(1, Math.ceil(count / settings.batchSize));
  return { batches, totalDelaySeconds: (batches - 1) * settings.delaySeconds };
}

/** Next Asia/Ho_Chi_Minh midnight (+30s) as epoch ms. VN is UTC+7, no DST. */
export function nextVnMidnight(now: number): number {
  const vn = new Date(now + 7 * 3600 * 1000);
  vn.setUTCHours(24, 0, 30, 0);
  return vn.getTime() - 7 * 3600 * 1000;
}

export interface CampaignContent {
  id: string; subject: string; fromName: string; fromAddress: string;
  bodyText: string; stored: boolean; createdAt: number;
  recipients: number; sent: number; status: string; testOnly: boolean;
}
/** Backfill content from pending (queued/scheduled legacy records). */
export function ensureCampaignContent(record: EmailCampaignRecord): boolean {
  if (record.content?.bodyText || !record.pending?.bodyText) return false;
  record.content = { fromName: record.pending.fromName,
    fromAddress: record.pending.fromAddress,
    bodyText: record.pending.bodyText };
  return true;
}
/** Sent-content view for one campaign; never invents a missing body. */
export function campaignContent(record: EmailCampaignRecord): CampaignContent {
  const src = record.content?.bodyText ? record.content
    : record.pending?.bodyText ? record.pending : null;
  return {
    id: record.id, subject: record.subject,
    fromName: src?.fromName ?? "", fromAddress: src?.fromAddress ?? "",
    bodyText: src?.bodyText ?? "", stored: Boolean(src),
    createdAt: record.createdAt, recipients: record.count,
    sent: record.sent, status: record.status, testOnly: record.testOnly,
  };
}
