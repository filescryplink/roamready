"use strict";
/**
 * Twilio Email sending for Setting > Email > Sender (/api/email).
 *
 * Twilio keys live in this Vercel project's env (TWILIO_API_KEY_SID /
 * TWILIO_API_KEY_SECRET preferred, TWILIO_ACCOUNT_SID +
 * TWILIO_AUTH_TOKEN fallback) — never in Cloudflare or the browser.
 * The Worker authenticates with LLM_PROXY_SECRET and sends validated
 * chunks (<=100 recipients); this lib re-validates everything, calls
 * POST https://comms.twilio.com/v1/Emails, and returns only the
 * operation id/status. Credentials and upstream bodies never leak.
 */

const EMAIL_API = "https://comms.twilio.com/v1/Emails";
const SENDER_DOMAIN = "roamready.cv";
const MAX_CHUNK = 100;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validEmail(raw) {
  if (typeof raw !== "string") return "";
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : "";
}

function cleanName(raw) {
  return typeof raw === "string"
    ? raw.replace(/[\r\n<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)
    : "";
}

function emailCredsList(env) {
  const list = [];
  if (env && env.TWILIO_API_KEY_SID && env.TWILIO_API_KEY_SECRET) {
    list.push({ kind: "api-key", user: env.TWILIO_API_KEY_SID, pass: env.TWILIO_API_KEY_SECRET });
  }
  if (env && env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN) {
    list.push({ kind: "account", user: env.TWILIO_ACCOUNT_SID, pass: env.TWILIO_AUTH_TOKEN });
  }
  return list;
}

function emailCreds(env) {
  return emailCredsList(env)[0] || null;
}

/**
 * Safe upstream diagnostic: generic extraction from any Twilio /
 * SendGrid-style error shape (error.*, errors[], violations[],
 * code/message/title/detail/type/param/field...). Emails, long
 * token-like strings, credential values and control chars are
 * stripped; length capped. Also returns sanitized top-level keys
 * for server logs so unknown shapes are debuggable.
 */
function cleanDiagText(raw, secrets, cap) {
  let text = typeof raw === "string" || typeof raw === "number"
    ? String(raw) : "";
  for (const secret of secrets || []) {
    if (secret) text = text.split(secret).join("[redacted]");
  }
  return text
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/\b(?:Basic|Bearer)\s+\S+/gi, "$1 [redacted]")
    .replace(/\b[A-Za-z0-9_+/=-]{24,}\b/g, "[redacted]")
    .replace(/\s+/g, " ").trim().slice(0, cap || 180);
}

function sanitizeUpstreamError(data, secrets) {
  const keys = data && typeof data === "object" && !Array.isArray(data)
    ? Object.keys(data).map((k) => k.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 40))
      .filter(Boolean).slice(0, 20).join(",")
    : Array.isArray(data) ? "[array]" : "";
  if (!data || typeof data !== "object") return { code: "", detail: "", keys };
  // Candidate error objects in priority order.
  const candidates = [];
  const push = (v) => { if (v && typeof v === "object") candidates.push(v); };
  push(data);
  if (typeof data.error === "object") push(data.error);
  for (const listKey of ["errors", "violations", "details", "problems"]) {
    const list = data[listKey] ||
      (data.error && typeof data.error === "object" ? data.error[listKey] : null);
    if (Array.isArray(list)) list.slice(0, 3).forEach(push);
    else push(list);
  }
  if (Array.isArray(data)) data.slice(0, 3).forEach(push);
  let code = "";
  const parts = [];
  for (const c of candidates) {
    if (!code) {
      const rawCode = c.code ?? c.errorCode ?? c.error_code ?? c.statusCode;
      if (rawCode !== undefined && rawCode !== null && String(rawCode).trim()) {
        code = String(rawCode).replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 40);
      }
    }
    const field = cleanDiagText(
      c.param ?? c.field ?? c.path ?? c.property ?? c.pointer ?? "", secrets, 60)
      .replace(/[^A-Za-z0-9_./[\]-]/g, "");
    const msg = cleanDiagText(
      c.message ?? c.title ?? c.detail ?? c.description ?? c.reason ??
      c.help ?? (typeof c.error === "string" ? c.error : ""), secrets, 180);
    const type = cleanDiagText(c.type ?? c.errorType ?? "", secrets, 60)
      .replace(/[^A-Za-z0-9_./:-]/g, "");
    if (msg) {
      const part = (field ? field + ": " : "") + msg +
        (type && !msg.includes(type) ? " (" + type + ")" : "");
      if (!parts.includes(part)) parts.push(part);
    } else if (type && !parts.includes(type)) {
      parts.push(type);
    }
    if (parts.join("; ").length > 180) break;
  }
  if (!parts.length && typeof data.error === "string") {
    const msg = cleanDiagText(data.error, secrets, 180);
    if (msg) parts.push(msg);
  }
  return { code, detail: parts.join("; ").slice(0, 240), keys };
}

function emailConfigured(env) {
  return emailCreds(env) !== null;
}

/** Validate one chunk from the Worker. Mirrors src/email-sender.ts. */
function sanitizeEmailChunk(input) {
  const body = input && typeof input === "object" ? input : {};
  const fromAddress = validEmail(body.fromAddress);
  if (!fromAddress || !fromAddress.endsWith("@" + SENDER_DOMAIN)) {
    return { ok: false, status: 400, error: "From address must be @" + SENDER_DOMAIN + "." };
  }
  const subject = typeof body.subject === "string"
    ? body.subject.replace(/[\r\n]+/g, " ").trim().slice(0, 200) : "";
  if (!subject) return { ok: false, status: 400, error: "Subject is required." };
  const text = typeof body.bodyText === "string" ? body.bodyText.trim().slice(0, 20000) : "";
  if (!text) return { ok: false, status: 400, error: "Email body is required." };
  const html = typeof body.bodyHtml === "string" ? body.bodyHtml.slice(0, 60000) : "";
  const rawList = Array.isArray(body.recipients) ? body.recipients : [];
  if (rawList.length > MAX_CHUNK) {
    return { ok: false, status: 413, error: "Chunk too large." };
  }
  const seen = new Set();
  const recipients = [];
  for (const item of rawList) {
    const email = validEmail(item && item.email);
    if (!email || seen.has(email)) continue;
    seen.add(email);
    recipients.push({ email, name: cleanName(item.name) });
  }
  if (!recipients.length) {
    return { ok: false, status: 400, error: "No valid recipient emails." };
  }
  const campaignTag = typeof body.campaignTag === "string"
    ? body.campaignTag.replace(/[^A-Za-z0-9._~-]/g, "").slice(0, 25) : "";
  return {
    ok: true,
    chunk: {
      campaignTag,
      fromName: cleanName(body.fromName) || "RoamReady",
      fromAddress,
      subject,
      bodyText: text,
      bodyHtml: html,
      recipients,
    },
  };
}

/**
 * Twilio Email template validation requires every Liquid variable
 * occurrence to carry a `default` filter. Users type {{name}} in
 * Sender; rewrite each occurrence to {{ name | default: 'there' }}
 * unless they already supplied a default filter themselves. Twilio
 * rejects double-quoted Liquid default strings (live 400, 22/12/2026),
 * so the emitted default value must use single quotes.
 */
function addNameDefault(text) {
  if (typeof text !== "string") return text;
  return text.replace(
    /\{\{-?\s*name\s*(\|[^}]*)?-?\}\}/g,
    (match, filters) => {
      if (filters && /\|\s*default\s*:/.test(filters)) return match;
      const extra = filters ? " " + filters.trim() : "";
      return "{{ name" + extra + " | default: 'there' }}";
    });
}

/** Twilio Email API payload with Liquid {{name}} personalization. */
function buildTwilioEmailPayload(chunk) {
  const subject = addNameDefault(chunk.subject);
  const bodyText = addNameDefault(chunk.bodyText);
  const bodyHtml = chunk.bodyHtml ? addNameDefault(chunk.bodyHtml) : "";
  const usesName = /\{\{-?\s*name\b/.test(
    subject + "\n" + bodyText + "\n" + bodyHtml);
  return {
    from: { address: chunk.fromAddress, name: chunk.fromName },
    to: chunk.recipients.map((r) => ({
      address: r.email,
      ...(r.name ? { name: r.name } : {}),
      // rcpt feeds RoamReady open-pixel / click-redirect URLs in the
      // HTML ({{ rcpt | default: '' }}); name only when templated.
      variables: {
        rcpt: r.email,
        ...(usesName
          ? { name: r.name || r.email.split("@")[0] || "there" } : {}),
      },
    })),
    content: {
      subject,
      text: bodyText,
      ...(bodyHtml ? { html: bodyHtml } : {}),
    },
    ...(chunk.campaignTag
      ? { tags: { campaign: chunk.campaignTag, app: "roamready" } } : {}),
  };
}

/** Operation stats + per-recipient statuses for Reports (no bodies). */
function emailListItems(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];
  for (const key of ["data", "items", "emails", "results", "receipts"]) {
    if (Array.isArray(data[key])) return data[key];
  }
  return [];
}
function recipientAddresses(item) {
  // Twilio Email resource: `to` is an ARRAY of {address,name}
  // (docs/email/api/reference/mail-send-resource). Reading
  // item.to.address silently yielded zero recipients -> delivered/
  // opened always 0 in Reports (live bug 22/12/2026).
  const out = [];
  const push = (v) => {
    const address = validEmail(
      typeof v === "string" ? v : v && (v.address || v.email));
    if (address && !out.includes(address)) out.push(address);
  };
  if (item && Array.isArray(item.to)) item.to.forEach(push);
  else if (item) push(item.to);
  if (item) { push(item.email); push(item.recipient); }
  return out;
}
async function fetchEmailStats(env, operationIds, fetchImpl) {
  const credsList = emailCredsList(env);
  if (!credsList.length) return { ok: false, status: 503, error: "not configured" };
  const doFetch = fetchImpl || fetch;
  const ids = (Array.isArray(operationIds) ? operationIds : [])
    .filter((id) => typeof id === "string" && /^[A-Za-z0-9_]{8,80}$/.test(id))
    .slice(0, 20);
  const recipients = [];
  for (const id of ids) {
    let pageToken = "";
    for (let page = 0; page < 10; page += 1) {
      let items = null;
      let nextToken = "";
      for (const creds of credsList) {
        try {
          const res = await doFetch(
            EMAIL_API + "?operationId=" + encodeURIComponent(id) +
              "&pageSize=1000" +
              (pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : ""),
            { headers: { Authorization: "Basic " +
                Buffer.from(creds.user + ":" + creds.pass).toString("base64") },
              signal: AbortSignal.timeout(20000) });
          if (!res.ok) {
            console.error("email-stats poll http=" + res.status +
              " auth=" + creds.kind);
            continue;
          }
          const data = await res.json().catch(() => null);
          items = emailListItems(data);
          nextToken = String(
            (data && (data.nextPageToken || data.pageToken ||
              (data.meta && data.meta.nextPageToken))) || "");
          break;
        } catch { /* try next credential pair */ }
      }
      if (!items) break;
      for (const item of items) {
        const status = String((item && item.status) || "").toUpperCase();
        if (!status) continue;
        for (const email of recipientAddresses(item)) {
          recipients.push({ email, status });
        }
      }
      if (!nextToken || nextToken === pageToken) break;
      pageToken = nextToken;
    }
  }
  const count = (list) =>
    recipients.filter((r) => list.includes(r.status)).length;
  const stats = {
    total: recipients.length,
    delivered: count(["DELIVERED", "OPENED", "CLICKED"]),
    opened: count(["OPENED", "CLICKED"]),
    clicked: count(["CLICKED"]),
    undelivered: count(["UNDELIVERED"]),
    failed: count(["FAILED"]),
  };
  // Status counts only — never recipient addresses.
  console.log("email-stats poll ops=" + ids.length +
    " total=" + stats.total + " delivered=" + stats.delivered +
    " opened=" + stats.opened + " clicked=" + stats.clicked +
    " undelivered=" + stats.undelivered + " failed=" + stats.failed);
  return { ok: true, stats, recipients };
}

/**
 * Send one chunk. fetchImpl injectable for tests. Returns
 * { ok, status, operationId, sent } — never upstream error bodies.
 */
async function sendEmailChunk(env, chunk, fetchImpl) {
  const credsList = emailCredsList(env);
  if (!credsList.length) {
    return { ok: false, status: 503, error: "Twilio Email not configured." };
  }
  const doFetch = fetchImpl || fetch;
  const payload = JSON.stringify(buildTwilioEmailPayload(chunk));
  let lastFailure = null;
  for (let i = 0; i < credsList.length; i += 1) {
    const creds = credsList[i];
    let upstream;
    try {
      upstream = await doFetch(EMAIL_API, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Basic " +
            Buffer.from(creds.user + ":" + creds.pass).toString("base64"),
        },
        body: payload,
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      console.error("email-sender upstream unreachable auth=" + creds.kind);
      return { ok: false, status: 502, error: "Twilio Email unreachable." };
    }
    let rawBody = "";
    let data = null;
    if (typeof upstream.text === "function") {
      rawBody = await upstream.text().catch(() => "");
      try { data = JSON.parse(rawBody); } catch { /* empty/non-JSON */ }
    } else if (typeof upstream.json === "function") {
      data = await upstream.json().catch(() => null);
      rawBody = data ? JSON.stringify(data) : "";
    }
    if (upstream.ok) {
      const operationId = data && typeof data.operationId === "string"
        ? data.operationId
        : data && typeof data.id === "string" ? data.id : "";
      return {
        ok: true,
        status: upstream.status,
        operationId,
        sent: chunk.recipients.length,
      };
    }
    const { code, detail, keys } = sanitizeUpstreamError(data, [creds.user, creds.pass]);
    // Status/code/title only — never recipient addresses or bodies.
    console.error("email-sender upstream rejected auth=" + creds.kind +
      " http=" + upstream.status + " code=" + (code || "-") +
      " detail=" + (detail || "-") + " keys=" + (keys || "-") + " bodyBytes=" + rawBody.length +
      " contentType=" + (upstream.headers?.get?.("content-type") || "-") +
      " requestId=" + (upstream.headers?.get?.("x-request-id") ||
        upstream.headers?.get?.("twilio-request-id") || "-"));
    lastFailure = {
      ok: false,
      status: upstream.status >= 400 && upstream.status < 500 ? 400 : 502,
      upstreamStatus: upstream.status,
      upstreamCode: code,
      error: "Twilio Email rejected the send (HTTP " + upstream.status +
        (code ? ", code " + code : "") + ")" +
        (detail ? ": " + detail : "."),
    };
    // A restricted API key can lack Email permission while the
    // account credentials work. 401/403 means nothing was accepted,
    // so one retry with the other credential pair cannot double-send.
    // 400 with an empty body can also be a restricted-key rejection;
    // a rejected request sent nothing, so one retry is safe.
    const authRejected = upstream.status === 401 || upstream.status === 403 ||
      (upstream.status === 400 && !code && !detail);
    if (!authRejected || i === credsList.length - 1) return lastFailure;
  }
  return lastFailure;
}

module.exports = {
  EMAIL_API,
  SENDER_DOMAIN,
  MAX_CHUNK,
  validEmail,
  emailConfigured,
  sanitizeEmailChunk,
  addNameDefault,
  buildTwilioEmailPayload,
  sanitizeUpstreamError,
  sendEmailChunk,
  fetchEmailStats,
  emailListItems,
  recipientAddresses,
};
