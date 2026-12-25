"use strict";
/**
 * Twilio REST operations for RoamReady Phone setup (/api/twilio).
 *
 * Lee pastes the Twilio keys into this Vercel project's env
 * (TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET,
 * TWILIO_AUTH_TOKEN) so they live in Vercel's secret store, like
 * the Turso token — the Cloudflare Worker never holds REST keys.
 * The Worker calls this endpoint with the shared LLM_PROXY_SECRET.
 *
 * This is NOT an open Twilio proxy: only fixed operations pass
 * (search available numbers, list owned numbers, balance/account
 * check, buy a number, set a number's voice webhook, create/update
 * one outbound AI call), every parameter is validated, the
 * webhook URL is allowlisted to RoamReady's own /twiml, and buying
 * is refused proxy-side while the account is a trial or the balance
 * cannot cover the rental — payment only ever deducts the Twilio
 * balance (promo credit), no card is entered anywhere.
 *
 * Webhook signature validation stays in the Worker, which keeps its
 * own TWILIO_AUTH_TOKEN Cloudflare secret for that; the auth token
 * here is only a REST fallback when no API key pair is set.
 * Credentials are never returned, logged, or echoed in errors.
 */

const crypto = require("node:crypto");

const API = "https://api.twilio.com/2010-04-01";
const PRICING_API = "https://pricing.twilio.com/v1";
const PRICE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const priceCache = new Map(); // country -> { at, prices: {local: 1.15, ...} }
const WEBHOOK_ALLOWLIST = [
  "https://roamready.balvhx.workers.dev/twiml",
  "https://roamready.cv/twiml",
];
const SMS_WEBHOOK_ALLOWLIST = [
  "https://roamready.balvhx.workers.dev/sms",
  "https://roamready.cv/sms",
];
const WHATSAPP_WEBHOOK = "https://api.roamready.cv/api/whatsapp";
const E164 = /^\+[1-9]\d{7,14}$/;
const NUMBER_SID = /^PN[0-9a-f]{32}$/;
const CALL_SID = /^CA[0-9a-f]{32}$/;
const OUTBOUND_HOSTS = ["roamready.cv", "roamready.balvhx.workers.dev"];
function validOutboundUrl(raw, pathname) {
  if (typeof raw !== "string" || raw.length > 500) return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || !OUTBOUND_HOSTS.includes(url.hostname)) return false;
    if (url.pathname !== pathname || url.username || url.password || url.hash) return false;
    for (const key of url.searchParams.keys()) {
      if (!["campaign", "contact", "attempt"].includes(key)) return false;
    }
    return /^[A-Za-z0-9_-]{1,100}$/.test(url.searchParams.get("campaign") || "") &&
      /^[A-Za-z0-9_-]{1,120}$/.test(url.searchParams.get("contact") || "") &&
      /^[1-9]\d{0,2}$/.test(url.searchParams.get("attempt") || "");
  } catch { return false; }
}

/** REST credentials from env, API key pair preferred. Null if incomplete. */
function twilioCreds(env) {
  const accountSid = (env && env.TWILIO_ACCOUNT_SID) || "";
  if (!accountSid) return null;
  if (env.TWILIO_API_KEY_SID && env.TWILIO_API_KEY_SECRET) {
    return {
      accountSid, user: env.TWILIO_API_KEY_SID, pass: env.TWILIO_API_KEY_SECRET,
      altUser: env.TWILIO_AUTH_TOKEN ? accountSid : "",
      altPass: env.TWILIO_AUTH_TOKEN || "",
    };
  }
  if (env.TWILIO_AUTH_TOKEN) {
    return { accountSid, user: accountSid, pass: env.TWILIO_AUTH_TOKEN };
  }
  return null;
}

function twilioConfigured(env) {
  return twilioCreds(env) !== null;
}


/** Common calling codes -> ISO country ("1" = US; CA via dropdown). */
const CALLING_CODES = {
  "1": "US", "20": "EG", "27": "ZA", "31": "NL", "32": "BE",
  "33": "FR", "34": "ES", "39": "IT", "41": "CH", "43": "AT",
  "44": "GB", "45": "DK", "46": "SE", "47": "NO", "48": "PL",
  "49": "DE", "52": "MX", "55": "BR", "60": "MY", "61": "AU",
  "62": "ID", "63": "PH", "64": "NZ", "65": "SG", "66": "TH",
  "81": "JP", "82": "KR", "84": "VN", "86": "CN", "90": "TR",
  "91": "IN", "92": "PK", "94": "LK", "95": "MM",
  "234": "NG", "254": "KE", "351": "PT", "353": "IE", "358": "FI",
  "420": "CZ", "852": "HK", "855": "KH", "856": "LA", "880": "BD",
  "886": "TW", "966": "SA", "968": "OM", "971": "AE", "972": "IL",
  "973": "BH", "974": "QA", "965": "KW",
};
const COUNTRY_CALLING_CODE = {};
for (const [code, country] of Object.entries(CALLING_CODES)) {
  if (!COUNTRY_CALLING_CODE[country]) COUNTRY_CALLING_CODE[country] = code;
}
COUNTRY_CALLING_CODE.CA = "1";

/**
 * Parse a typed prefix ("1", "+84", "+1 415", "1415", "+84 24")
 * into country + calling code + remaining prefix digits.
 * Mirrors src/number-prefix.ts. Null when unsupported.
 */
function parseNumberPrefix(input, fallbackCountry) {
  const raw = String(input ?? "").trim();
  const fallback = /^[A-Z]{2}$/.test(fallbackCountry || "") ? fallbackCountry : "US";
  if (!raw) {
    return { country: fallback, callingCode: COUNTRY_CALLING_CODE[fallback] || "", prefix: "" };
  }
  const explicitPlus = raw.startsWith("+");
  const digits = raw.replace(/[\s().-]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits) || digits.length > 15) return null;
  if (!explicitPlus && digits.length === 3 && (fallback === "US" || fallback === "CA")) {
    return { country: fallback, callingCode: "1", prefix: digits };
  }
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    const country = CALLING_CODES[code];
    if (country) {
      return {
        country: code === "1" && fallback === "CA" ? "CA" : country,
        callingCode: code,
        prefix: digits.slice(len),
      };
    }
  }
  return null;
}

function bad(error) {
  return { ok: false, status: 400, error };
}

/**
 * Capability requirement for number search: "both" = Voice + SMS,
 * "voice" = Voice required, "sms" = SMS required. Missing/invalid
 * values default to "voice" (the pre-filter behaviour). Mirrors
 * src/twilio-numbers.ts.
 */
function normalizeCapability(value) {
  return value === "both" || value === "sms" ? value : "voice";
}

function meetsCapability(n, capability) {
  if (capability === "both") return n.voice && n.sms;
  if (capability === "sms") return n.sms;
  return n.voice;
}

/**
 * Pretty-number search (US/CA): Twilio Contains patterns for
 * memorable tails + vanity words. "$" anchors to the end of the
 * number; letters match the phone keypad (ROMY = 7669, ROAM = 7626).
 * Mirrors src/twilio-numbers.ts — keep in sync.
 */
const PRETTY_PATTERNS = [
  "8888$", "9999$", "7777$", "0000$", "1234$", "6868$", "8686$",
  "ROMY", "ROAM",
];
const TOLL_FREE_AREA_CODES = [
  "800", "888", "877", "866", "855", "844", "833",
];
const PRETTY_SCORE_THRESHOLD = 50;
const OVERLAY_AREA_CODES = {
  "415": ["628"],
  "212": ["917", "646", "332"],
  "310": ["424"],
  "512": ["737"],
  "206": ["564"],
  "213": ["323"],
  "312": ["773", "872"],
  "617": ["857"],
  "202": ["771"],
};

function overlaySuggestion(areaCode) {
  const areaCodes = OVERLAY_AREA_CODES[areaCode] || [];
  return {
    areaCodes,
    suggestion: areaCodes.length
      ? `No available numbers in area code ${areaCode}. Try overlay area code ${areaCodes.join(" / ")} instead.`
      : `No available numbers in area code ${areaCode}. Try a nearby overlay area code, or clear the prefix to see toll-free and pretty numbers.`,
  };
}

function scorePrettyNumber(n) {
  const phoneNumber = typeof n === "string" ? n : n.phoneNumber;
  const digits = phoneNumber.replace(/\D/g, "");
  const national = digits.length === 11 && digits.startsWith("1")
    ? digits.slice(1) : digits;
  const area = national.slice(0, 3);
  const tail4 = national.slice(-4);
  const tail3 = national.slice(-3);
  const tail2 = national.slice(-2);
  let score = 0;
  if (tail4 === "7669" || tail4 === "7626") score += 100;
  else if (national.includes("7669") || national.includes("7626")) score += 70;
  const seq = (s) => {
    if (s.length < 3) return false;
    const d = [...s].map(Number);
    return d.every((v, i) => i === 0 || v === d[i - 1] + 1) ||
      d.every((v, i) => i === 0 || v === d[i - 1] - 1);
  };
  // Tail bonuses take the max, not the sum, so an 8888 tail does
  // not outrank a ROMY vanity tail by stacking 888+88 on top.
  let tailScore = 0;
  if (/^(\d)\1{3}$/.test(tail4)) tailScore = 80;
  else if (["6868", "8686", "6969", "9696"].includes(tail4)) tailScore = 70;
  else if (tail4 === "1234" || tail4 === "4321") tailScore = 70;
  else if (seq(tail4)) tailScore = 50;
  else if (/^(\d)(\d)\1\2$/.test(tail4)) tailScore = 45;
  else if (/^(\d)\1(\d)\2$/.test(tail4)) tailScore = 40;
  if (/^(\d)\1{2}$/.test(tail3)) tailScore = Math.max(tailScore, 35);
  else if (seq(tail3)) tailScore = Math.max(tailScore, 20);
  if (/^(\d)\1$/.test(tail2)) tailScore = Math.max(tailScore, 10);
  score += tailScore;
  const exchange = national.slice(3, 6);
  if (/^(\d)\1{2}$/.test(exchange)) score += 25;
  if (area === "888") score += 35;
  else if (area === "800") score += 30;
  else if (TOLL_FREE_AREA_CODES.includes(area)) score += 20;
  else if (["415", "212", "310", "512", "628", "917", "737"].includes(area)) score += 10;
  if (typeof n !== "string") {
    if (n.voice && n.sms && n.mms) score += 15;
    else if (n.voice && n.sms) score += 10;
  }
  return score;
}

function dedupeNumbers(numbers) {
  const byPhone = new Map();
  for (const n of numbers) {
    const prev = byPhone.get(n.phoneNumber);
    if (!prev) { byPhone.set(n.phoneNumber, n); continue; }
    const richer =
      (prev.monthlyPrice === null && n.monthlyPrice !== null) ||
      (!prev.mms && n.mms) || (!prev.sms && n.sms) || (!prev.voice && n.voice);
    if (richer) byPhone.set(n.phoneNumber, { ...prev, ...n,
      monthlyPrice: n.monthlyPrice ?? prev.monthlyPrice });
  }
  return [...byPhone.values()];
}

function sortPrettyNumbers(numbers) {
  for (const n of numbers) n.prettyScore = scorePrettyNumber(n);
  return [...numbers].sort((a, b) =>
    (b.prettyScore ?? 0) - (a.prettyScore ?? 0) ||
    (a.monthlyPrice ?? Infinity) - (b.monthlyPrice ?? Infinity) ||
    a.phoneNumber.localeCompare(b.phoneNumber));
}

/**
 * Twilio capability keys are inconsistently cased: AvailablePhoneNumbers
 * returns { voice, SMS, MMS, fax } while owned numbers return all
 * lowercase. Read case-insensitively so SMS/MMS are never lost.
 */
function parseCapabilities(caps) {
  const truthy = (v) => v === true || v === "true";
  const lower = {};
  for (const [k, v] of Object.entries(caps || {})) lower[k.toLowerCase()] = v;
  return {
    voice: truthy(lower.voice),
    sms: truthy(lower.sms),
    mms: truthy(lower.mms),
  };
}

/**
 * Validate an incoming action body into a fresh, known-safe object.
 * Returns { ok: true, action } or { ok: false, status, error }.
 */
function sanitizeTwilioAction(input) {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return bad("JSON object body required");
  }
  const kind = input.action;
  if (kind === "lookup-line-type") {
    if (typeof input.phone !== "string" || !E164.test(input.phone)) {
      return bad("Invalid phone number.");
    }
    return { ok: true, action: { kind, phone: input.phone } };
  }
  if (kind === "balance" || kind === "list-owned" || kind === "logs") {
    return { ok: true, action: { kind } };
  }
  if (kind === "search") {
    const country = typeof input.country === "string" ? input.country.toUpperCase() : "US";
    if (!/^[A-Z]{2}$/.test(country)) return bad("Invalid country code.");
    const capability = normalizeCapability(input.capability);
    // Free-form prefix query ("+1 415", "84", "+84 24") wins when
    // present; the proxy parses it itself, never trusting a
    // client-supplied country/prefix split.
    if (typeof input.query === "string" && input.query.trim()) {
      if (input.query.length > 24) return bad("Number prefix is too long.");
      const parsed = parseNumberPrefix(input.query, country);
      if (!parsed) {
        return bad("Unsupported calling code in \"" + input.query.trim().slice(0, 24) +
          "\". Try +1 (US), +84 (Vietnam) or pick a country.");
      }
      return { ok: true, action: { kind, ...parsed, capability } };
    }
    const areaCode = input.areaCode === undefined || input.areaCode === "" ? undefined : input.areaCode;
    if (areaCode !== undefined && !/^\d{3}$/.test(String(areaCode))) {
      return bad("Area code must be 3 digits.");
    }
    const prefix = typeof input.prefix === "string" && /^\d{1,12}$/.test(input.prefix)
      ? input.prefix : (areaCode ? String(areaCode) : "");
    const callingCode = typeof input.callingCode === "string" && /^\d{1,3}$/.test(input.callingCode)
      ? input.callingCode : (COUNTRY_CALLING_CODE[country] || "");
    return { ok: true, action: { kind, country, areaCode: areaCode && String(areaCode), prefix, callingCode, capability } };
  }
  if (kind === "buy") {
    if (input.confirm !== true) return bad("Confirm the purchase and monthly price first.");
    if (typeof input.phoneNumber !== "string" || !E164.test(input.phoneNumber)) {
      return bad("Invalid phone number.");
    }
    if (!WEBHOOK_ALLOWLIST.includes(input.webhookUrl)) {
      return bad("Webhook URL not allowed.");
    }
    const price = input.expectedMonthlyPrice;
    if (price !== undefined && price !== null &&
        (typeof price !== "number" || !Number.isFinite(price) || price < 0 || price > 50)) {
      return bad("Invalid expected monthly price.");
    }
    return {
      ok: true,
      action: {
        kind,
        phoneNumber: input.phoneNumber,
        webhookUrl: input.webhookUrl,
        // Best-effort: an unlisted SMS webhook is dropped, never
        // allowed to fail the purchase itself.
        smsWebhookUrl: SMS_WEBHOOK_ALLOWLIST.includes(input.smsWebhookUrl)
          ? input.smsWebhookUrl : undefined,
        expectedMonthlyPrice: price ?? null,
      },
    };
  }
  if (kind === "release") {
    if (typeof input.numberSid !== "string" || !NUMBER_SID.test(input.numberSid)) {
      return bad("Invalid number SID.");
    }
    return { ok: true, action: { kind, numberSid: input.numberSid } };
  }
  if (kind === "set-whatsapp-webhook") {
    if (typeof input.phoneNumber !== "string" || !E164.test(input.phoneNumber)) {
      return bad("Invalid phone number.");
    }
    return { ok: true, action: { kind, phoneNumber: input.phoneNumber } };
  }
  if (kind === "set-webhook") {
    if (typeof input.numberSid !== "string" || !NUMBER_SID.test(input.numberSid)) {
      return bad("Invalid number SID.");
    }
    if (!WEBHOOK_ALLOWLIST.includes(input.webhookUrl)) {
      return bad("Webhook URL not allowed.");
    }
    return {
      ok: true,
      action: {
        kind, numberSid: input.numberSid, webhookUrl: input.webhookUrl,
        smsWebhookUrl: SMS_WEBHOOK_ALLOWLIST.includes(input.smsWebhookUrl)
          ? input.smsWebhookUrl : undefined,
      },
    };
  }
  if (kind === "create-call") {
    if (typeof input.from !== "string" || !E164.test(input.from)) {
      return bad("Invalid caller number.");
    }
    if (typeof input.to !== "string" || !/^\+[1-9]\d{6,14}$/.test(input.to)) {
      return bad("Invalid recipient number.");
    }
    if (!validOutboundUrl(input.url, "/twiml/outbound")) {
      return bad("Outbound TwiML URL not allowed.");
    }
    if (!validOutboundUrl(input.statusCallbackUrl, "/twilio/outbound-status")) {
      return bad("Outbound status callback URL not allowed.");
    }
    const timeoutSeconds = input.timeoutSeconds === undefined ? 30 : Number(input.timeoutSeconds);
    if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 10 || timeoutSeconds > 60) {
      return bad("Call timeout must be 10-60 seconds.");
    }
    return { ok: true, action: {
      kind, from: input.from, to: input.to, url: input.url,
      statusCallbackUrl: input.statusCallbackUrl, timeoutSeconds,
    } };
  }
  if (kind === "update-call") {
    if (typeof input.callSid !== "string" || !CALL_SID.test(input.callSid)) {
      return bad("Invalid call SID.");
    }
    if (input.status !== "canceled" && input.status !== "completed") {
      return bad("Call update status must be canceled or completed.");
    }
    return { ok: true, action: { kind, callSid: input.callSid, status: input.status } };
  }
  if (kind === "send-sms" || kind === "send-whatsapp") {
    if (typeof input.from !== "string" || !E164.test(input.from)) {
      return bad("Invalid sender number.");
    }
    if (typeof input.to !== "string" || !/^\+[1-9]\d{6,14}$/.test(input.to)) {
      return bad("Invalid recipient number.");
    }
    if (kind === "send-whatsapp" && input.contentSid !== undefined &&
        input.contentSid !== null && input.contentSid !== "") {
      // Approved Meta template for outside the 24h window. Template
      // sends must not also carry a free-form Body.
      if (typeof input.contentSid !== "string" ||
          !/^HX[0-9a-fA-F]{32}$/.test(input.contentSid)) {
        return bad("Invalid WhatsApp content template SID.");
      }
      if (input.body !== undefined && input.body !== null && input.body !== "") {
        return bad("WhatsApp template sends cannot include a message body.");
      }
      const rawVariables = input.contentVariables ?? {};
      if (typeof rawVariables !== "object" || Array.isArray(rawVariables)) {
        return bad("WhatsApp template variables must be an object.");
      }
      const entries = Object.entries(rawVariables);
      if (entries.length < 1 || entries.length > 10) {
        return bad("WhatsApp template needs 1-10 variables.");
      }
      const contentVariables = {};
      for (const [key, value] of entries) {
        if (!/^\d{1,2}$/.test(key) || typeof value !== "string" ||
            value.length < 1 || value.length > 700 ||
            /[\r\n\t]/.test(value)) {
          return bad("Invalid WhatsApp template variable.");
        }
        contentVariables[key] = value;
      }
      return {
        ok: true,
        action: {
          kind, from: input.from, to: input.to,
          contentSid: input.contentSid, contentVariables,
          statusCallback: typeof input.statusCallback === "string" &&
            /^https:\/\/roamready\.cv\/api\/whatsapp\/status\?k=[A-Za-z0-9_-]{8,128}$/
              .test(input.statusCallback)
            ? input.statusCallback : undefined,
        },
      };
    }
    if (typeof input.body !== "string" ||
        input.body.length < 1 || input.body.length > 1600) {
      return bad("Message must be 1-1600 characters.");
    }
    let statusCallback;
    if (input.statusCallback !== undefined && input.statusCallback !== null &&
        input.statusCallback !== "") {
      if (typeof input.statusCallback !== "string" ||
          !/^https:\/\/roamready\.cv\/api\/whatsapp\/status\?k=[A-Za-z0-9_-]{8,128}$/
            .test(input.statusCallback)) {
        return bad("Invalid status callback URL.");
      }
      statusCallback = input.statusCallback;
    }
    return {
      ok: true,
      action: { kind, from: input.from, to: input.to, body: input.body,
        statusCallback },
    };
  }
  if (kind === "voice-token") {
    // Direct app calling: mint a Voice SDK AccessToken for one
    // stable client identity. Identity charset is Twilio's
    // (alphanumeric + underscore); push credential SID optional.
    if (typeof input.identity !== "string" ||
        !/^rr_[0-9a-f]{24}$/.test(input.identity)) {
      return bad("Invalid direct-call identity.");
    }
    let pushCredentialSid;
    if (input.pushCredentialSid !== undefined &&
        input.pushCredentialSid !== null && input.pushCredentialSid !== "") {
      if (typeof input.pushCredentialSid !== "string" ||
          !/^CR[0-9a-f]{32}$/.test(input.pushCredentialSid)) {
        return bad("Invalid push credential SID.");
      }
      pushCredentialSid = input.pushCredentialSid;
    }
    return { ok: true, action: { kind, identity: input.identity, pushCredentialSid } };
  }
  if (kind === "create-push-credential") {
    // Firebase service-account JSON object -> Twilio FCM Push
    // Credential. Strict field allowlist; the JSON is forwarded
    // to Twilio only and never logged or echoed back.
    const sa = input.serviceAccount;
    if (!sa || typeof sa !== "object" || Array.isArray(sa)) {
      return bad("Firebase service account JSON object required.");
    }
    const allowed = ["type", "project_id", "private_key_id", "private_key",
      "client_email", "client_id", "auth_uri", "token_uri",
      "auth_provider_x509_cert_url", "client_x509_cert_url",
      "universe_domain"];
    for (const key of Object.keys(sa)) {
      if (!allowed.includes(key)) return bad("Unexpected service account field.");
      if (typeof sa[key] !== "string" || sa[key].length > 4096) {
        return bad("Invalid service account field.");
      }
    }
    if (sa.type !== "service_account" ||
        !/^[a-z0-9][a-z0-9-]{2,60}$/.test(sa.project_id || "") ||
        !/^[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com$/.test(sa.client_email || "") ||
        !(sa.private_key || "").includes("BEGIN PRIVATE KEY") ||
        !(sa.private_key || "").includes("END PRIVATE KEY")) {
      return bad("Invalid Firebase service account JSON.");
    }
    for (const key of ["auth_uri", "token_uri",
      "auth_provider_x509_cert_url", "client_x509_cert_url"]) {
      if (sa[key] && !/^https:\/\/(accounts\.google\.com|oauth2\.googleapis\.com|www\.googleapis\.com)\//.test(sa[key])) {
        return bad("Invalid service account URL.");
      }
    }
    // Rebuild from allowlisted fields only (drops nothing valid,
    // guarantees no extra data rides along to Twilio).
    const serviceAccount = {};
    for (const key of allowed) {
      if (typeof sa[key] === "string" && sa[key]) serviceAccount[key] = sa[key];
    }
    return { ok: true, action: { kind, serviceAccount } };
  }
  return bad("Unknown action.");
}

async function twilioFetch(creds, path, init, fetchFn) {
  const res = await fetchFn(`${API}/Accounts/${creds.accountSid}${path}`, {
    ...init,
    headers: {
      Authorization: "Basic " + Buffer.from(`${creds.user}:${creds.pass}`).toString("base64"),
      ...(init.body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

/** Filtered Twilio error text: message only, capped, never credentials. */
function errText(data, fallback) {
  const msg = data && typeof data.message === "string" ? data.message : "";
  return msg ? msg.slice(0, 300) : fallback;
}


/**
 * Monthly rental by number type from Twilio Pricing API
 * (AvailablePhoneNumbers rows carry no price). Cached 6h per
 * country; any failure returns {} so search still works and the
 * UI shows "price unknown" instead of blocking.
 */
function parseNumberPrices(data) {
  const rows = Array.isArray(data && data.phone_number_prices) ? data.phone_number_prices
    : Array.isArray(data && data.prices) ? data.prices
    : Array.isArray(data && data.phoneNumberPrices) ? data.phoneNumberPrices : [];
  const prices = {};
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    let type = String(row.number_type ?? row.numberType ?? row.type ?? "")
      .toLowerCase().replace(/[_-]+/g, " ").trim();
    if (type === "tollfree") type = "toll free";
    const raw = [row.current_price, row.currentPrice, row.base_price, row.basePrice, row.price]
      .find((v) => v !== undefined && v !== null && v !== "");
    const price = Number(raw);
    if (type && Number.isFinite(price) && price > 0) prices[type] = price;
  }
  return prices;
}

async function fetchNumberPrices(creds, country, fetchFn) {
  const hit = priceCache.get(country);
  if (hit && Date.now() - hit.at < PRICE_CACHE_TTL_MS) return hit.prices;
  // Pricing sometimes rejects the API-key pair while accepting the
  // account SID + auth token (and vice versa): try both, in order.
  const attempts = [{ user: creds.user, pass: creds.pass }];
  if (creds.altUser && creds.altPass &&
      (creds.altUser !== creds.user || creds.altPass !== creds.pass)) {
    attempts.push({ user: creds.altUser, pass: creds.altPass });
  }
  for (const auth of attempts) {
    try {
      const res = await fetchFn(`${PRICING_API}/PhoneNumbers/Countries/${country}`, {
        method: "GET",
        headers: {
          Authorization: "Basic " + Buffer.from(`${auth.user}:${auth.pass}`).toString("base64"),
        },
      });
      if (res.status !== 200) continue;
      const prices = parseNumberPrices(await res.json().catch(() => ({})));
      if (Object.keys(prices).length) {
        priceCache.set(country, { at: Date.now(), prices });
        return prices;
      }
      // Empty/unrecognized payload: do NOT cache it — caching {}
      // for 6h was why live search kept showing "price unknown".
    } catch { /* try next credential pair */ }
  }
  return {};
}

const FALLBACK_NUMBER_PRICES = {
  // Estimated local rental (USD/month) when Pricing API is
  // unreachable for this account; labelled estimated in UI.
  US: { local: 1.15, "toll free": 2.15 }, CA: { local: 1.15, "toll free": 2.15 },
  GB: { local: 3.50, mobile: 2.50, national: 1.15, "toll free": 2.70 },
  IE: { local: 1.80 }, DE: { local: 1.35, mobile: 30 }, FR: { local: 1.35 },
  ES: { local: 5.50 }, AU: { local: 3.00, mobile: 8.25, "toll free": 20 },
  JP: { local: 4.75 }, NL: { local: 1.50 }, SG: { local: 6.00 },
  NZ: { local: 3.00 }, CH: { local: 3.50 }, AT: { local: 3.50 },
  BE: { local: 3.50 }, DK: { local: 3.50 }, FI: { local: 3.50 },
  IT: { local: 3.50 }, NO: { local: 3.50 }, PL: { local: 3.50 },
  SE: { local: 3.50 }, BR: { local: 3.50 }, MX: { local: 3.50 },
  ZA: { local: 3.50 }, IL: { local: 3.50 }, TR: { local: 3.50 },
};
const TYPE_PRICE_KEY = { Local: "local", TollFree: "toll free", Mobile: "mobile", National: "national" };

async function checkBalance(creds, fetchFn) {
  const bal = await twilioFetch(creds, "/Balance.json", { method: "GET" }, fetchFn);
  if (bal.status !== 200) {
    return { ok: false, error: errText(bal.data, `Balance check failed (${bal.status}).`) };
  }
  const acct = await twilioFetch(creds, ".json", { method: "GET" }, fetchFn);
  return {
    ok: true,
    check: {
      balance: Number(bal.data.balance ?? 0),
      currency: String(bal.data.currency ?? "USD"),
      accountType: String(acct.data.type ?? ""),
    },
  };
}

/** Direct app calling (Android, NO AI): fixed TwiML App the Voice
 * SDK outgoing grant points at. VoiceUrl is our own /twiml/client;
 * the app is found by FriendlyName and created/updated
 * idempotently so repeated token mints never duplicate it. */
const DIRECT_APP_FRIENDLY_NAME = "roamready-direct-app";
const DIRECT_APP_VOICE_URL = "https://roamready.cv/twiml/client";
const VOICE_TOKEN_TTL_SECONDS = 3600;

async function ensureDirectTwimlApp(creds, fetchFn) {
  const list = await twilioFetch(
    creds, "/Applications.json?PageSize=50&FriendlyName=" +
      encodeURIComponent(DIRECT_APP_FRIENDLY_NAME),
    { method: "GET" }, fetchFn);
  if (list.status !== 200) {
    return { ok: false, error: errText(list.data,
      `TwiML App list failed (${list.status}).`) };
  }
  const rows = Array.isArray(list.data.applications)
    ? list.data.applications : [];
  const existing = rows.find(
    (r) => String(r.friendly_name ?? "") === DIRECT_APP_FRIENDLY_NAME);
  const body = new URLSearchParams({
    FriendlyName: DIRECT_APP_FRIENDLY_NAME,
    VoiceUrl: DIRECT_APP_VOICE_URL,
    VoiceMethod: "POST",
  });
  if (existing && /^AP[0-9a-f]{32}$/.test(String(existing.sid ?? ""))) {
    if (String(existing.voice_url ?? "") === DIRECT_APP_VOICE_URL &&
        String(existing.voice_method ?? "POST").toUpperCase() === "POST") {
      return { ok: true, applicationSid: String(existing.sid) };
    }
    const up = await twilioFetch(
      creds, `/Applications/${existing.sid}.json`,
      { method: "POST", body: body.toString() }, fetchFn);
    if (up.status !== 200) {
      return { ok: false, error: errText(up.data,
        `TwiML App update failed (${up.status}).`) };
    }
    return { ok: true, applicationSid: String(up.data.sid ?? existing.sid) };
  }
  const created = await twilioFetch(
    creds, "/Applications.json",
    { method: "POST", body: body.toString() }, fetchFn);
  if (created.status !== 200 && created.status !== 201) {
    return { ok: false, error: errText(created.data,
      `TwiML App create failed (${created.status}).`) };
  }
  const sid = String(created.data.sid ?? "");
  if (!/^AP[0-9a-f]{32}$/.test(sid)) {
    return { ok: false, error: "Twilio did not return a TwiML App SID." };
  }
  return { ok: true, applicationSid: sid };
}

function b64url(input) {
  return Buffer.from(input).toString("base64")
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Twilio AccessToken JWT (HS256, signed with the API key secret):
 * header cty twilio-fpa;v=1, iss = API key SID, sub = account SID,
 * grants.identity + grants.voice {incoming.allow, outgoing.
 * application_sid, push_credential_sid?}. */
function mintVoiceAccessToken(env, identity, applicationSid, pushCredentialSid) {
  const now = Math.floor(Date.now() / 1000);
  const header = { typ: "JWT", alg: "HS256", cty: "twilio-fpa;v=1" };
  const voice = {
    incoming: { allow: true },
    outgoing: { application_sid: applicationSid },
  };
  if (pushCredentialSid) voice.push_credential_sid = pushCredentialSid;
  const payload = {
    jti: `${env.TWILIO_API_KEY_SID}-${now}-${crypto.randomUUID()}`,
    iss: env.TWILIO_API_KEY_SID,
    sub: env.TWILIO_ACCOUNT_SID,
    iat: now,
    nbf: now,
    exp: now + VOICE_TOKEN_TTL_SECONDS,
    grants: { identity, voice },
  };
  const signingInput =
    b64url(JSON.stringify(header)) + "." + b64url(JSON.stringify(payload));
  const signature = crypto.createHmac("sha256", env.TWILIO_API_KEY_SECRET)
    .update(signingInput).digest();
  return {
    token: signingInput + "." + b64url(signature),
    expiresAt: (now + VOICE_TOKEN_TTL_SECONDS) * 1000,
  };
}

/**
 * Run one validated action. Returns { status, body } for the handler.
 * fetchFn is injectable for tests.
 */
async function runTwilioAction(env, action, fetchFn = fetch) {
  const creds = twilioCreds(env);
  if (!creds) {
    return {
      status: 503,
      body: {
        ok: false,
        code: "not_configured",
        error:
          "Twilio keys not attached yet. Add TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, " +
          "TWILIO_API_KEY_SECRET and TWILIO_AUTH_TOKEN to the Vercel project " +
          "roamready-llm-proxy environment variables, then search/buy unlocks. " +
          "Waiting for promo + keys.",
      },
    };
  }

  if (action.kind === "voice-token") {
    // AccessTokens must be signed with an API key pair; the auth
    // token alone cannot mint one.
    if (!env.TWILIO_API_KEY_SID || !env.TWILIO_API_KEY_SECRET) {
      return { status: 503, body: { ok: false, code: "not_configured",
        error: "Twilio API key pair not attached yet. Add TWILIO_API_KEY_SID and TWILIO_API_KEY_SECRET to the Vercel project roamready-llm-proxy environment variables." } };
    }
    const app = await ensureDirectTwimlApp(creds, fetchFn);
    if (!app.ok) {
      return { status: 200, body: { ok: false, code: "twilio", error: app.error } };
    }
    const minted = mintVoiceAccessToken(
      env, action.identity, app.applicationSid, action.pushCredentialSid);
    return { status: 200, body: {
      ok: true,
      token: minted.token,
      identity: action.identity,
      expiresAt: minted.expiresAt,
      applicationSid: app.applicationSid,
      pushConfigured: Boolean(action.pushCredentialSid),
    } };
  }

  if (action.kind === "create-push-credential") {
    // FCM v1: Twilio stores the Firebase service-account JSON as
    // the FCM credential Secret (the legacy FCM server key was
    // shut down by Google; the console FCM field now takes the
    // service-account JSON). Sent once to Twilio, never logged,
    // never echoed: only the new credential SID comes back.
    const body = new URLSearchParams({
      Type: "fcm",
      FriendlyName: "roamready-direct-app-fcm",
      Secret: JSON.stringify(action.serviceAccount),
    });
    const auth = Buffer.from(`${creds.user}:${creds.pass}`).toString("base64");
    const res = await fetchFn("https://notify.twilio.com/v1/Credentials", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });
    const data = await res.json().catch(() => ({}));
    const sid = String((data && data.sid) ?? "");
    if ((res.status !== 200 && res.status !== 201) ||
        !/^CR[0-9a-f]{32}$/.test(sid)) {
      // Deliberately generic: Twilio error text could quote the
      // submitted secret back, so it is never forwarded here.
      return { status: 200, body: { ok: false, code: "twilio",
        error: `Push credential create failed (${res.status}).` } };
    }
    return { status: 200, body: { ok: true, pushCredentialSid: sid } };
  }

  if (action.kind === "lookup-line-type") {
    // Twilio Lookup v2 line type (mobile/landline/voip...) for
    // TCPA screening before outbound AI campaigns.
    const auth = Buffer.from(
      `${creds.user}:${creds.pass}`).toString("base64");
    const res = await fetchFn(
      "https://lookups.twilio.com/v2/PhoneNumbers/" +
      encodeURIComponent(action.phone) +
      "?Fields=line_type_intelligence",
      { headers: { Authorization: `Basic ${auth}` } });
    const data = await res.json().catch(() => ({}));
    if (res.status !== 200) {
      return { status: 200, body: { ok: false, code: "twilio",
        error: errText(data, `Lookup failed (${res.status}).`) } };
    }
    const lti = data.line_type_intelligence || {};
    return { status: 200, body: { ok: true,
      phone: action.phone, valid: data.valid === true,
      lineType: String(lti.type || "unknown"),
      carrier: String(lti.carrier_name || "") } };
  }
  if (action.kind === "balance") {
    const bal = await checkBalance(creds, fetchFn);
    return bal.ok
      ? { status: 200, body: { ok: true, ...bal.check } }
      : { status: 200, body: bal };
  }

  if (action.kind === "logs") {
    // Twilio Monitor logs for Setting > Logs (admin): recent calls,
    // messages and error notifications, newest first.
    const [calls, messages, notifications] = await Promise.all([
      twilioFetch(creds, "/Calls.json?PageSize=20", { method: "GET" }, fetchFn),
      twilioFetch(creds, "/Messages.json?PageSize=20", { method: "GET" }, fetchFn),
      twilioFetch(creds, "/Notifications.json?PageSize=20", { method: "GET" }, fetchFn),
    ]);
    const rows = (d, key) => Array.isArray(d?.[key]) ? d[key] : [];
    return { status: 200, body: { ok: true,
      calls: rows(calls.data, "calls").map((c) => ({
        at: c.date_created || c.start_time || "", from: c.from || "",
        to: c.to || "", status: c.status || "",
        duration: c.duration || "", direction: c.direction || "",
        errorCode: c.error_code || null,
        price: c.price || "",
      })),
      messages: rows(messages.data, "messages").map((m) => ({
        at: m.date_created || m.date_sent || "", from: m.from || "",
        to: m.to || "", status: m.status || "",
        direction: m.direction || "", errorCode: m.error_code || null,
        price: m.price || "",
      })),
      notifications: rows(notifications.data, "notifications").map((n) => ({
        at: n.date_created || "", level: n.log || "",
        code: n.error_code || "", message: String(n.message_text || "").slice(0, 300),
        resource: n.resource_sid || "",
      })),
    } };
  }
  if (action.kind === "release") {
    const { status, data } = await twilioFetch(
      creds, `/IncomingPhoneNumbers/${action.numberSid}.json`,
      { method: "DELETE" }, fetchFn,
    );
    if (status !== 200 && status !== 204 && status !== 404) {
      return { status: 200, body: { ok: false, code: "twilio", error: errText(data, `Release failed (${status}).`) } };
    }
    return { status: 200, body: { ok: true, released: true } };
  }
  if (action.kind === "list-owned") {
    const { status, data } = await twilioFetch(
      creds, "/IncomingPhoneNumbers.json?PageSize=50", { method: "GET" }, fetchFn,
    );
    if (status !== 200) {
      return { status: 200, body: { ok: false, code: "twilio", twilioCode: data.code ?? null, error: errText(data, `Owned-number list failed (${status}).`) } };
    }
    const rows = Array.isArray(data.incoming_phone_numbers) ? data.incoming_phone_numbers : [];
    const isoDate = (raw) => {
      const ms = Date.parse(String(raw ?? ""));
      return Number.isFinite(ms) ? new Date(ms).toISOString() : "";
    };
    const countryOf = (phone) => {
      const digits = phone.replace(/^\+/, "");
      for (const len of [3, 2, 1]) {
        const c = CALLING_CODES[digits.slice(0, len)];
        if (c) return c;
      }
      return "";
    };
    const numbers = rows.map((row) => {
      const phoneNumber = String(row.phone_number ?? "");
      return {
        sid: String(row.sid ?? ""),
        phoneNumber,
        friendlyName: String(row.friendly_name ?? row.phone_number ?? ""),
        ...parseCapabilities(row.capabilities),
        voiceUrl: String(row.voice_url ?? ""),
        smsUrl: String(row.sms_url ?? ""),
        dateCreated: isoDate(row.date_created),
        dateUpdated: isoDate(row.date_updated),
        country: countryOf(phoneNumber),
        monthlyPrice: null,
      };
    }).filter((n) => n.phoneNumber && n.sid);
    // Monthly rental per country from Pricing (cached, best-effort;
    // failure leaves price unknown, never blocks the list).
    const countries = [...new Set(numbers.map((n) => n.country).filter(Boolean))];
    const pricesByCountry = new Map();
    await Promise.all(countries.map(async (c) => {
      pricesByCountry.set(c, await fetchNumberPrices(creds, c, fetchFn));
    }));
    for (const n of numbers) {
      const prices = pricesByCountry.get(n.country) || {};
      const tollFree = /^\+1(800|833|844|855|866|877|888)/.test(n.phoneNumber);
      n.monthlyPrice = (tollFree ? prices["toll free"] : undefined) ?? prices.local ?? null;
    }
    return { status: 200, body: { ok: true, numbers } };
  }

  if (action.kind === "search") {
    // Area codes only apply to US/CA; an area code typed for other
    // countries used to make Twilio return nothing. Ignore it there.
    const prefix = action.prefix || "";
    // A 7-digit prefix is a Contains lookup (buy price verify by
    // last 7 digits), not a number prefix: no fullPrefix filter,
    // no area code derived from it (17/12/2026 CA buy failures).
    const containsLookup = prefix.length === 7;
    const fullPrefix = !containsLookup && action.callingCode && prefix
      ? "+" + action.callingCode + prefix : "";
    const isNanp = ["US", "CA"].includes(action.country);
    const areaCode = isNanp && !containsLookup
      ? (prefix.length >= 3 ? prefix.slice(0, 3) : action.areaCode)
      : undefined;
    const capability = normalizeCapability(action.capability);
    const tollFreePrefix = Boolean(
      isNanp && areaCode && TOLL_FREE_AREA_CODES.includes(areaCode));
    // Pretty search (merge + Contains patterns) only for US/CA with
    // no prefix or a bare 3-digit area code; a longer prefix is a
    // specific number lookup (buy price verification).
    const prettySearch = isNanp && (prefix === "" || prefix.length === 3);
    const mk = (type, o = {}) => {
      // 200 rows per call so pretty ranking sees a wide pool; the
      // dashboard still paginates 10/page. Capability is a hard
      // filter on every attempt.
      const params = new URLSearchParams({ PageSize: String(o.pageSize ?? 200) });
      if (capability === "both" || capability === "voice") {
        params.set("VoiceEnabled", "true");
      }
      if (capability === "both" || capability === "sms") {
        params.set("SmsEnabled", "true");
      }
      // Only numbers buyable without a regulatory address/bundle:
      // CA locals otherwise fail at buy time (21631) after listing.
      params.set("ExcludeAllAddressRequired", "true");
      if (o.area) params.set("AreaCode", o.area);
      if (o.contains) params.set("Contains", o.contains);
      else if (prefix && !prettySearch) params.set("Contains", prefix);
      return {
        type, area: o.area || "",
        path: `/AvailablePhoneNumbers/${action.country}/${type}.json?${params}`,
      };
    };
    const parseRows = (data, type) => {
      const rows = Array.isArray(data.available_phone_numbers)
        ? data.available_phone_numbers : [];
      return rows.map((row) => {
        const price = Number(row.price);
        return {
          phoneNumber: String(row.phone_number ?? ""),
          friendlyName: String(row.friendly_name ?? row.phone_number ?? ""),
          locality: String(row.locality ?? ""),
          region: String(row.region ?? ""),
          ...parseCapabilities(row.capabilities),
          monthlyPrice: Number.isFinite(price) && price > 0 ? price : null,
          priceEstimated: false,
          _type: type,
        };
      }).filter((n) => n.phoneNumber &&
        meetsCapability(n, capability) &&
        (!fullPrefix || n.phoneNumber.startsWith(fullPrefix)));
    };
    let lastError = "";
    const runAttempt = async (attempt) => {
      try {
        const { status, data } = await twilioFetch(
          creds, attempt.path, { method: "GET" }, fetchFn);
        if (status !== 200) {
          const error = errText(data, `Twilio search failed (${status}).`);
          if (status === 401 || status === 403) {
            return { numbers: [], authError: error, twilioCode: data.code ?? null };
          }
          lastError = error;
          return { numbers: [] };
        }
        return { numbers: parseRows(data, attempt.type) };
      } catch {
        return { numbers: [] };
      }
    };
    const authFailure = (r) => ({
      status: 200,
      body: { ok: false, code: "twilio", twilioCode: r.twilioCode, error: r.authError },
    });
    // Pattern query: AreaCode+Contains first; retry Contains-only
    // (fullPrefix post-filter) if Twilio rejects the combination.
    const runPattern = async (type, pattern) => {
      const first = await runAttempt(mk(type, {
        area: type === "Local" ? areaCode : undefined,
        contains: pattern, pageSize: 20,
      }));
      if (first.numbers.length || !areaCode || type !== "Local") return first.numbers;
      const retry = await runAttempt(mk(type, { contains: pattern, pageSize: 20 }));
      return retry.numbers;
    };
    const finish = async (collected, scope) => {
      const numbers = dedupeNumbers(collected);
      if (numbers.some((n) => n.monthlyPrice === null)) {
        const prices = await fetchNumberPrices(creds, action.country, fetchFn);
        const fb = FALLBACK_NUMBER_PRICES[action.country] || {};
        for (const n of numbers) {
          if (n.monthlyPrice !== null) continue;
          const key = TYPE_PRICE_KEY[n._type];
          const priced = prices[key] ?? null;
          const fallback = fb[key] ?? fb.local ?? null;
          n.monthlyPrice = priced ?? fallback;
          n.priceEstimated = priced === null && fallback !== null;
        }
      }
      const clean = numbers.map(({ _type, ...n }) => n);
      return {
        status: 200,
        body: { ok: true, numbers: sortPrettyNumbers(clean), searchScope: scope },
      };
    };
    const emptyFailure = () => ({
      status: 200,
      body: {
        ok: false, code: "empty",
        error: (lastError && !lastError.includes("AvailablePhoneNumbers") ? lastError : "") ||
          (fullPrefix
            ? `Twilio returned no available numbers starting with ${fullPrefix}. Try a shorter prefix or another calling code.`
            : `Twilio returned no available ${action.country} numbers for this search. Try another country or clear the prefix.`),
      },
    });

    if (containsLookup) {
      // Buy price verification: the exact number may be Local,
      // Mobile or National depending on country — check all types
      // and merge, or non-Local countries fail verification.
      const types = isNanp ? ["Local", "TollFree"] : ["Local", "Mobile", "National"];
      const results = await Promise.all(types.map((t) => runAttempt(mk(t, { contains: prefix }))));
      for (const r of results) if (r.authError) return authFailure(r);
      const collected = results.flatMap((r) => r.numbers);
      if (collected.length) return finish(collected, "contains");
      return emptyFailure();
    }

    if (prettySearch) {
      // Primary first (auth errors surface immediately, one call),
      // then merge extras in parallel, tolerating failures.
      const primary = tollFreePrefix && prefix
        ? mk("TollFree", { contains: prefix })
        : mk("Local", { area: areaCode });
      const first = await runAttempt(primary);
      if (first.authError) return authFailure(first);
      const extras = [];
      if (!prefix && !areaCode) {
        extras.push(runAttempt(mk("TollFree")).then((r) => r.numbers));
        for (const pattern of PRETTY_PATTERNS) {
          extras.push(runPattern("Local", pattern));
          extras.push(runPattern("TollFree", pattern));
        }
      } else if (tollFreePrefix) {
        for (const pattern of PRETTY_PATTERNS) {
          extras.push(runPattern("TollFree", pattern));
        }
      } else {
        for (const pattern of PRETTY_PATTERNS) {
          extras.push(runPattern("Local", pattern));
        }
      }
      const collected = [...first.numbers, ...(await Promise.all(extras)).flat()];
      if (collected.length) return finish(collected, "pretty");
      if (areaCode && prefix) {
        // Typed area code exhausted: suggest overlays instead of a
        // bare error (legacy areaCode-only searches widen below).
        const { areaCodes, suggestion } = overlaySuggestion(areaCode);
        return {
          status: 200,
          body: {
            ok: true, numbers: [], suggestion,
            suggestionAreaCodes: areaCodes, searchScope: "pretty",
          },
        };
      }
      for (const attempt of [mk("Local"), mk("Mobile"), mk("National")]) {
        const r = await runAttempt(attempt);
        if (r.authError) return authFailure(r);
        if (r.numbers.length) return finish(r.numbers, attempt.type);
      }
      return emptyFailure();
    }

    // Non-pretty path: existing widening order, PageSize 200. A
    // toll-free prefix (incl. exact-number buy verification) also
    // tries the TollFree endpoint, which Local never returns.
    const attempts = [mk("Local", { area: areaCode })];
  if (prefix.length > 3) attempts.push(mk("Local", { contains: prefix }));
    if (tollFreePrefix) attempts.push(mk("TollFree", { contains: prefix }));
    if (areaCode && !fullPrefix) attempts.push(mk("Local"));
    attempts.push(mk("Mobile", { area: areaCode }));
    attempts.push(mk("National", { area: areaCode }));
    if (isNanp && !prefix) attempts.push(mk("TollFree"));
    for (const attempt of attempts) {
      const r = await runAttempt(attempt);
      if (r.authError) return authFailure(r);
      if (r.numbers.length) {
        return finish(r.numbers,
          attempt.type + (attempt.area ? " area " + attempt.area : ""));
      }
    }
    return emptyFailure();
  }

  if (action.kind === "buy") {
    // Money guards proxy-side, before any purchase call: trial
    // accounts and insufficient balance are refused outright.
    const bal = await checkBalance(creds, fetchFn);
    if (!bal.ok) return { status: 200, body: { ok: false, code: "twilio", error: bal.error } };
    if (bal.check.accountType.toLowerCase() === "trial") {
      return {
        status: 200,
        body: {
          ok: false,
          code: "trial",
          error:
            "Twilio account is still a trial. Upgrade with the $25 promo code first — no purchase attempted.",
        },
      };
    }
    const price = action.expectedMonthlyPrice ?? 1.15;
    if (bal.check.balance < price) {
      return {
        status: 200,
        body: {
          ok: false,
          code: "insufficient",
          error:
            `Twilio balance ${bal.check.balance.toFixed(2)} ${bal.check.currency} is below ` +
            "the monthly price. Waiting for promo credit — no purchase attempted.",
        },
      };
    }
    const body = new URLSearchParams({
      PhoneNumber: action.phoneNumber,
      VoiceUrl: action.webhookUrl,
      VoiceMethod: "POST",
    });
    if (action.smsWebhookUrl) {
      body.set("SmsUrl", action.smsWebhookUrl);
      body.set("SmsMethod", "POST");
    }
    const { status, data } = await twilioFetch(
      creds,
      "/IncomingPhoneNumbers.json",
      { method: "POST", body: body.toString() },
      fetchFn,
    );
    if (status !== 200 && status !== 201) {
      return { status: 200, body: { ok: false, code: "twilio", error: errText(data, `Purchase failed (${status}).`) } };
    }
    return {
      status: 200,
      body: {
        ok: true,
        phoneNumber: String(data.phone_number ?? action.phoneNumber),
        sid: String(data.sid ?? ""),
        webhookSet: String(data.voice_url ?? "") === action.webhookUrl,
        smsWebhookSet: Boolean(action.smsWebhookUrl) &&
          String(data.sms_url ?? "") === action.smsWebhookUrl,
      },
    };
  }

  if (action.kind === "create-call") {
    const body = new URLSearchParams({
      From: action.from,
      To: action.to,
      Url: action.url,
      Method: "POST",
      StatusCallback: action.statusCallbackUrl,
      StatusCallbackMethod: "POST",
      Timeout: String(action.timeoutSeconds),
      MachineDetection: "Enable",
      MachineDetectionTimeout: "15",
    });
    for (const event of ["initiated", "ringing", "answered", "completed"]) {
      body.append("StatusCallbackEvent", event);
    }
    const { status, data } = await twilioFetch(
      creds, "/Calls.json", { method: "POST", body: body.toString() }, fetchFn,
    );
    if (status !== 200 && status !== 201) {
      return { status: 200, body: { ok: false, code: "twilio", twilioCode: data.code ?? null,
        error: errText(data, `Outbound call failed (${status}).`) } };
    }
    return { status: 200, body: { ok: true,
      callSid: String(data.sid ?? ""), status: String(data.status ?? "") } };
  }
  if (action.kind === "update-call") {
    const body = new URLSearchParams({ Status: action.status });
    const { status, data } = await twilioFetch(
      creds, `/Calls/${action.callSid}.json`,
      { method: "POST", body: body.toString() }, fetchFn,
    );
    if (status !== 200) {
      return { status: 200, body: { ok: false, code: "twilio", twilioCode: data.code ?? null,
        error: errText(data, `Call update failed (${status}).`) } };
    }
    return { status: 200, body: { ok: true,
      callSid: String(data.sid ?? action.callSid), status: String(data.status ?? action.status) } };
  }
  if (action.kind === "send-sms" || action.kind === "send-whatsapp") {
    const wa = action.kind === "send-whatsapp";
    const body = new URLSearchParams({
      From: wa ? `whatsapp:${action.from}` : action.from,
      To: wa ? `whatsapp:${action.to}` : action.to,
    });
    if (wa && action.contentSid) {
      body.set("ContentSid", action.contentSid);
      body.set("ContentVariables", JSON.stringify(action.contentVariables ?? {}));
    } else {
      body.set("Body", action.body);
    }
    if (action.statusCallback) {
      body.set("StatusCallback", action.statusCallback);
    }
    const { status, data } = await twilioFetch(
      creds, "/Messages.json",
      { method: "POST", body: body.toString() }, fetchFn,
    );
    if (status !== 200 && status !== 201) {
      return { status: 200, body: {
        ok: false, code: "twilio",
        twilioCode: Number.isFinite(data.code) ? Number(data.code) : null,
        error: errText(data, `${wa ? "WhatsApp" : "SMS"} send failed (${status}).`),
      } };
    }
    return {
      status: 200,
      body: {
        ok: true,
        sid: String(data.sid ?? ""),
        status: String(data.status ?? ""),
      },
    };
  }

  if (action.kind === "set-whatsapp-webhook") {
    const list = await twilioFetch(
      creds, "/IncomingPhoneNumbers.json?PageSize=50", { method: "GET" }, fetchFn);
    if (list.status !== 200) {
      return { status: 200, body: { ok: false, code: "twilio", error: errText(list.data, `Owned-number list failed (${list.status}).`) } };
    }
    const rows = Array.isArray(list.data.incoming_phone_numbers) ? list.data.incoming_phone_numbers : [];
    const row = rows.find((r) => String(r.phone_number ?? "") === action.phoneNumber);
    if (!row || !NUMBER_SID.test(String(row.sid ?? ""))) {
      return { status: 200, body: { ok: false, code: "number_not_found",
        error: "That number is not an incoming number on this Twilio account, so its messaging webhook cannot be set via the API.",
        ownedNumbers: rows.map((r) => String(r.phone_number ?? "")).filter(Boolean) } };
    }
    const body = new URLSearchParams({ SmsUrl: WHATSAPP_WEBHOOK, SmsMethod: "POST" });
    const { status, data } = await twilioFetch(
      creds, `/IncomingPhoneNumbers/${row.sid}.json`,
      { method: "POST", body: body.toString() }, fetchFn);
    if (status !== 200) {
      return { status: 200, body: { ok: false, code: "twilio", error: errText(data, `WhatsApp webhook update failed (${status}).`) } };
    }
    return { status: 200, body: { ok: true, phoneNumber: action.phoneNumber,
      smsUrl: String(data.sms_url ?? ""), webhookSet: String(data.sms_url ?? "") === WHATSAPP_WEBHOOK } };
  }

  // set-webhook
  const body = new URLSearchParams({ VoiceUrl: action.webhookUrl, VoiceMethod: "POST" });
  if (action.smsWebhookUrl) {
    body.set("SmsUrl", action.smsWebhookUrl);
    body.set("SmsMethod", "POST");
  }
  const { status, data } = await twilioFetch(
    creds,
    `/IncomingPhoneNumbers/${action.numberSid}.json`,
    { method: "POST", body: body.toString() },
    fetchFn,
  );
  if (status !== 200) {
    return { status: 200, body: { ok: false, code: "twilio", error: errText(data, `Webhook update failed (${status}).`) } };
  }
  return {
    status: 200,
    body: {
      ok: true,
      phoneNumber: String(data.phone_number ?? ""),
      sid: String(data.sid ?? action.numberSid),
      webhookSet: String(data.voice_url ?? "") === action.webhookUrl,
      smsWebhookSet: Boolean(action.smsWebhookUrl) &&
        String(data.sms_url ?? "") === action.smsWebhookUrl,
    },
  };
}

module.exports = {
  WEBHOOK_ALLOWLIST,
  validOutboundUrl,
  SMS_WEBHOOK_ALLOWLIST,
  WHATSAPP_WEBHOOK,
  parseNumberPrefix,
  twilioCreds,
  twilioConfigured,
  sanitizeTwilioAction,
  runTwilioAction,
  PRETTY_PATTERNS,
  PRETTY_SCORE_THRESHOLD,
  scorePrettyNumber,
  sortPrettyNumbers,
  dedupeNumbers,
  overlaySuggestion,
  DIRECT_APP_FRIENDLY_NAME,
  DIRECT_APP_VOICE_URL,
  VOICE_TOKEN_TTL_SECONDS,
};
