/**
 * Twilio number search/purchase via REST API (admin dashboard).
 * Primary path is the Vercel proxy (src/twilio-proxy.ts, keys in
 * Vercel env); this direct path is fallback with Cloudflare-secret
 * credentials, used server-side only: REST calls prefer a Standard API key
 * (TWILIO_API_KEY_SID + TWILIO_API_KEY_SECRET) with the account SID
 * in the URL, falling back to TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN.
 * Webhook signature validation always uses TWILIO_AUTH_TOKEN alone
 * (see worker/index.ts), never the API key secret. Credentials are
 * never returned
 * to the client, never logged, never stored in Turso/DO.
 * Payment is balance-only: buying deducts the Twilio account
 * balance (promo credit). No card is ever entered here.
 */

export interface TwilioCreds {
  accountSid: string;
  /** Standard API key SID (SK...) — preferred REST username. */
  apiKeySid?: string;
  /** Standard API key secret — preferred REST password. */
  apiKeySecret?: string;
  /** Account auth token — REST fallback only; signatures use it too. */
  authToken?: string;
}

export interface TwilioSecretEnv {
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_API_KEY_SID?: string;
  TWILIO_API_KEY_SECRET?: string;
  TWILIO_AUTH_TOKEN?: string;
}

/**
 * Resolve REST credentials from secret env. Requires the account SID
 * (URL) plus either the API key pair (preferred) or the auth token
 * (fallback). Returns null when REST keys are incomplete.
 */
export function resolveTwilioCreds(env: TwilioSecretEnv): TwilioCreds | null {
  const accountSid = env.TWILIO_ACCOUNT_SID ?? "";
  if (!accountSid) return null;
  if (env.TWILIO_API_KEY_SID && env.TWILIO_API_KEY_SECRET) {
    return {
      accountSid,
      apiKeySid: env.TWILIO_API_KEY_SID,
      apiKeySecret: env.TWILIO_API_KEY_SECRET,
      authToken: env.TWILIO_AUTH_TOKEN ?? "",
    };
  }
  if (env.TWILIO_AUTH_TOKEN) {
    return { accountSid, authToken: env.TWILIO_AUTH_TOKEN };
  }
  return null;
}

export function twilioRestConfigured(env: TwilioSecretEnv): boolean {
  return resolveTwilioCreds(env) !== null;
}

export interface AvailableNumber {
  phoneNumber: string;
  friendlyName: string;
  locality: string;
  region: string;
  voice: boolean;
  sms: boolean;
  mms: boolean;
  /** Monthly rental in USD when Twilio reports it, else null. */
  monthlyPrice: number | null;
  priceEstimated?: boolean;
}

/**
 * Capability requirement for number search: "both" = Voice + SMS,
 * "voice" = Voice required, "sms" = SMS required. Missing/invalid
 * values default to "voice" (the pre-filter behaviour).
 */
export type NumberCapability = "both" | "voice" | "sms";

export function normalizeNumberCapability(value: unknown): NumberCapability {
  return value === "both" || value === "sms" ? value : "voice";
}

export function meetsNumberCapability(
  n: { voice: boolean; sms: boolean },
  capability: NumberCapability,
): boolean {
  if (capability === "both") return n.voice && n.sms;
  if (capability === "sms") return n.sms;
  return n.voice;
}

export type FetchFn = typeof fetch;

const API = "https://api.twilio.com/2010-04-01";
const PRICING_API = "https://pricing.twilio.com/v1";
const PRICE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const priceCache = new Map<string, { at: number; prices: Record<string, number> }>();

function authHeader(creds: TwilioCreds): string {
  const user = creds.apiKeySid && creds.apiKeySecret ? creds.apiKeySid : creds.accountSid;
  const pass = creds.apiKeySid && creds.apiKeySecret ? creds.apiKeySecret : creds.authToken ?? "";
  return "Basic " + btoa(`${user}:${pass}`);
}

async function twilioFetch(
  creds: TwilioCreds,
  path: string,
  init: RequestInit,
  fetchFn: FetchFn,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetchFn(`${API}/Accounts/${creds.accountSid}${path}`, {
    ...init,
    headers: {
      Authorization: authHeader(creds),
      ...(init.body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

function errText(data: Record<string, unknown>, fallback: string): string {
  const msg = typeof data.message === "string" ? data.message : "";
  // Never echo credentials; Twilio messages do not contain them.
  return msg ? msg.slice(0, 300) : fallback;
}


/**
 * Monthly rental by number type from Twilio Pricing API
 * (AvailablePhoneNumbers rows carry no price). Cached 6h per
 * country; any failure returns {} so search still works and the
 * UI shows "price unknown" instead of blocking.
 */
function parseNumberPrices(data: Record<string, unknown>): Record<string, number> {
  const rows = (Array.isArray(data.phone_number_prices) ? data.phone_number_prices
    : Array.isArray(data.prices) ? data.prices
    : Array.isArray(data.phoneNumberPrices) ? data.phoneNumberPrices : []) as unknown[];
  const prices: Record<string, number> = {};
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const row = r as Record<string, unknown>;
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

async function fetchNumberPrices(
  creds: TwilioCreds, country: string, fetchFn: FetchFn,
): Promise<Record<string, number>> {
  const hit = priceCache.get(country);
  if (hit && Date.now() - hit.at < PRICE_CACHE_TTL_MS) return hit.prices;
  // Pricing sometimes rejects one credential pair while accepting
  // the other: API key pair first, account SID + auth token second.
  const headers = [authHeader(creds)];
  if (creds.apiKeySid && creds.authToken) {
    headers.push("Basic " + btoa(`${creds.accountSid}:${creds.authToken}`));
  }
  for (const authorization of headers) {
    try {
      const res = await fetchFn(`${PRICING_API}/PhoneNumbers/Countries/${country}`, {
        method: "GET",
        headers: { Authorization: authorization },
      });
      if (res.status !== 200) continue;
      const prices = parseNumberPrices(
        (await res.json().catch(() => ({}))) as Record<string, unknown>);
      if (Object.keys(prices).length) {
        priceCache.set(country, { at: Date.now(), prices });
        return prices;
      }
      // Never cache an empty result: a cached {} kept the live UI
      // on "price unknown" for the whole 6h TTL.
    } catch { /* try next credential pair */ }
  }
  return {};
}

const FALLBACK_NUMBER_PRICES: Record<string, Record<string, number>> = {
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
const TYPE_PRICE_KEY: Record<string, string> = {
  Local: "local", TollFree: "toll free", Mobile: "mobile", National: "national",
};

export interface OwnedNumber {
  sid: string;
  phoneNumber: string;
  friendlyName: string;
  voice: boolean;
  sms: boolean;
  mms: boolean;
  voiceUrl: string;
  smsUrl: string;
  /** Purchase time, ISO 8601 (normalized from Twilio date_created). */
  dateCreated: string;
  /** Last config change, ISO 8601, "" when Twilio omits it. */
  dateUpdated: string;
  /** ISO country derived from the calling code, "" when unknown. */
  country: string;
  /** Monthly rental USD from Pricing API, null when unknown. */
  monthlyPrice: number | null;
  /** Usage merged by the Worker from saved call sessions. */
  usage?: { calls: number; totalMinutes: number; lastCallAt: number | null };
}

const CALLING_CODE_COUNTRY: Record<string, string> = {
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

/** ISO country for an E.164 number via its calling code, "" if unknown. */
export function countryForPhoneNumber(phoneNumber: string): string {
  const digits = phoneNumber.replace(/^\+/, "");
  for (const len of [3, 2, 1]) {
    const country = CALLING_CODE_COUNTRY[digits.slice(0, len)];
    if (country) return country;
  }
  return "";
}

/** Normalize a Twilio date (RFC 2822 or ISO) to ISO 8601, "" if invalid. */
export function normalizeTwilioDate(raw: unknown): string {
  const ms = Date.parse(String(raw ?? ""));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : "";
}

/**
 * Estimated next monthly renewal: same day-of-month as purchase,
 * next occurrence after `now`. Twilio bills numbers monthly from
 * purchase; this is an estimate, labelled as such in the UI.
 */
export function estimateNextRenewal(dateCreatedIso: string, now = Date.now()): number | null {
  const start = Date.parse(dateCreatedIso);
  if (!Number.isFinite(start)) return null;
  const d = new Date(start);
  const next = new Date(Date.UTC(
    new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(),
    d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(),
  ));
  if (next.getTime() <= now) next.setUTCMonth(next.getUTCMonth() + 1);
  return next.getTime();
}

/** Whole days owned since purchase (0 = bought today). */
export function ownedDays(dateCreatedIso: string, now = Date.now()): number | null {
  const start = Date.parse(dateCreatedIso);
  if (!Number.isFinite(start)) return null;
  return Math.max(0, Math.floor((now - start) / 86_400_000));
}

const truthy = (v: unknown) => v === true || v === "true";

/**
 * Twilio capability keys are inconsistently cased: AvailablePhoneNumbers
 * returns { voice, SMS, MMS, fax } while owned numbers return all
 * lowercase. Read case-insensitively so SMS/MMS are never lost.
 */
function parseCapabilities(caps: Record<string, unknown>): {
  voice: boolean; sms: boolean; mms: boolean;
} {
  const lower: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(caps)) lower[k.toLowerCase()] = v;
  return {
    voice: truthy(lower.voice),
    sms: truthy(lower.sms),
    mms: truthy(lower.mms),
  };
}

export async function listOwnedNumbers(
  creds: TwilioCreds,
  fetchFn: FetchFn = fetch,
): Promise<{ ok: true; numbers: OwnedNumber[] } | { ok: false; error: string }> {
  const { status, data } = await twilioFetch(
    creds, "/IncomingPhoneNumbers.json?PageSize=50", { method: "GET" }, fetchFn,
  );
  if (status !== 200) {
    return { ok: false, error: errText(data, `Owned-number list failed (${status}).`) };
  }
  const rows = Array.isArray(data.incoming_phone_numbers) ? data.incoming_phone_numbers : [];
  const numbers: OwnedNumber[] = rows.map((r) => {
    const row = r as Record<string, unknown>;
    const caps = (row.capabilities ?? {}) as Record<string, unknown>;
    const phoneNumber = String(row.phone_number ?? "");
    return {
      sid: String(row.sid ?? ""),
      phoneNumber,
      friendlyName: String(row.friendly_name ?? row.phone_number ?? ""),
      ...parseCapabilities(caps),
      voiceUrl: String(row.voice_url ?? ""),
      smsUrl: String(row.sms_url ?? ""),
      dateCreated: normalizeTwilioDate(row.date_created),
      dateUpdated: normalizeTwilioDate(row.date_updated),
      country: countryForPhoneNumber(phoneNumber),
      monthlyPrice: null,
    };
  }).filter((n) => n.phoneNumber && n.sid);
  // Monthly rental per country from Pricing (cached, best-effort).
  const countries = [...new Set(numbers.map((n) => n.country).filter(Boolean))];
  const pricesByCountry = new Map<string, Record<string, number>>();
  await Promise.all(countries.map(async (c) => {
    pricesByCountry.set(c, await fetchNumberPrices(creds, c, fetchFn));
  }));
  for (const n of numbers) {
    const prices = pricesByCountry.get(n.country) ?? {};
    const tollFree = /^\+1(800|833|844|855|866|877|888)/.test(n.phoneNumber);
    n.monthlyPrice = (tollFree ? prices["toll free"] : undefined) ?? prices.local ?? null;
  }
  return { ok: true, numbers };
}

export async function setNumberWebhook(
  creds: TwilioCreds,
  opts: { numberSid: string; webhookUrl: string; smsWebhookUrl?: string },
  fetchFn: FetchFn = fetch,
): Promise<{ ok: true; phoneNumber: string; sid: string; webhookSet: boolean; smsWebhookSet: boolean } | { ok: false; error: string }> {
  const body = new URLSearchParams({ VoiceUrl: opts.webhookUrl, VoiceMethod: "POST" });
  if (opts.smsWebhookUrl) {
    body.set("SmsUrl", opts.smsWebhookUrl);
    body.set("SmsMethod", "POST");
  }
  const { status, data } = await twilioFetch(
    creds, `/IncomingPhoneNumbers/${opts.numberSid}.json`,
    { method: "POST", body: body.toString() }, fetchFn,
  );
  if (status !== 200) {
    return { ok: false, error: errText(data, `Webhook update failed (${status}).`) };
  }
  return {
    ok: true,
    phoneNumber: String(data.phone_number ?? ""),
    sid: String(data.sid ?? opts.numberSid),
    webhookSet: String(data.voice_url ?? "") === opts.webhookUrl,
    smsWebhookSet: Boolean(opts.smsWebhookUrl) &&
      String(data.sms_url ?? "") === opts.smsWebhookUrl,
  };
}

export async function searchAvailableNumbers(
  creds: TwilioCreds,
  opts: {
    country: string; areaCode?: string; prefix?: string; callingCode?: string;
    capability?: NumberCapability | string;
  },
  fetchFn: FetchFn = fetch,
): Promise<{ ok: true; numbers: AvailableNumber[] } | { ok: false; error: string }> {
  const capability = normalizeNumberCapability(opts.capability);
  const country = /^[A-Z]{2}$/.test(opts.country) ? opts.country : "US";
  // Prefix digits after the calling code (e.g. 415 in +1 415, 24 in
  // +84 24). Legacy areaCode is the same thing for US/CA.
  const prefix = /^\d{1,12}$/.test(opts.prefix ?? "") ? opts.prefix! :
    /^\d{3}$/.test(opts.areaCode ?? "") ? opts.areaCode! : "";
  const callingCode = /^\d{1,3}$/.test(opts.callingCode ?? "") ? opts.callingCode! : "";
  const fullPrefix = callingCode && prefix ? `+${callingCode}${prefix}` : "";
  // Area codes only apply to US/CA; elsewhere they empty the result.
  const areaCode =
    ["US", "CA"].includes(country) && prefix.length >= 3 ? prefix.slice(0, 3) : undefined;
  const attempts: { type: string; path: string }[] = [];
  const mk = (type: string, area?: string) => {
    // 50 rows so the dashboard can paginate 10/page without refetch.
    // The capability requirement is a hard filter on every attempt:
    // widening the number type never drops it.
    const params = new URLSearchParams({ PageSize: "50" });
    if (capability === "both" || capability === "voice") {
      params.set("VoiceEnabled", "true");
    }
    if (capability === "both" || capability === "sms") {
      params.set("SmsEnabled", "true");
    }
    if (area) params.set("AreaCode", area);
    else if (prefix) params.set("Contains", prefix);
    return { type, path: `/AvailablePhoneNumbers/${country}/${type}.json?${params}` };
  };
  attempts.push(mk("Local", areaCode));
  // Widening drops the area code only when no prefix was typed;
  // a typed prefix is a hard filter and is never silently dropped.
  if (areaCode && !fullPrefix) attempts.push(mk("Local"));
  attempts.push(mk("Mobile", areaCode));
  attempts.push(mk("National", areaCode));
  if (["US", "CA"].includes(country) && !prefix) attempts.push(mk("TollFree"));
  let lastError = "";
  for (const attempt of attempts) {
    const { status, data } = await twilioFetch(creds, attempt.path, { method: "GET" }, fetchFn);
    if (status !== 200) {
      lastError = errText(data, `Twilio search failed (${status}).`);
      if (status === 401 || status === 403) return { ok: false, error: lastError };
      continue;
    }
    const rows = Array.isArray(data.available_phone_numbers) ? data.available_phone_numbers : [];
    const numbers = rows.map((r) => {
      const row = r as Record<string, unknown>;
      const caps = (row.capabilities ?? {}) as Record<string, unknown>;
      const price = Number(row.price);
      return {
        phoneNumber: String(row.phone_number ?? ""),
        friendlyName: String(row.friendly_name ?? row.phone_number ?? ""),
        locality: String(row.locality ?? ""),
        region: String(row.region ?? ""),
        ...parseCapabilities(caps),
        monthlyPrice: Number.isFinite(price) && price > 0 ? price : null, priceEstimated: false,
      };
    }).filter((n) => n.phoneNumber &&
      meetsNumberCapability(n, capability) &&
      (!fullPrefix || n.phoneNumber.startsWith(fullPrefix)));
    if (numbers.length) {
      if (numbers.some((n) => n.monthlyPrice === null)) {
        const prices = await fetchNumberPrices(creds, country, fetchFn);
        let price = prices[TYPE_PRICE_KEY[attempt.type]] ?? null;
        let estimated = false;
        if (price === null) {
          const fb = FALLBACK_NUMBER_PRICES[country] ?? {};
          price = fb[TYPE_PRICE_KEY[attempt.type]] ?? fb.local ?? null;
          estimated = price !== null;
        }
        if (price !== null) {
          for (const n of numbers) if (n.monthlyPrice === null) { n.monthlyPrice = price; n.priceEstimated = estimated; }
        }
      }
      return { ok: true, numbers };
    }
  }
  return {
    ok: false,
    error: (lastError && !lastError.includes("AvailablePhoneNumbers") ? lastError : "") || (fullPrefix
      ? `Twilio returned no available numbers starting with ${fullPrefix}. Try a shorter prefix or another calling code.`
      : `Twilio returned no available ${country} numbers for this search. Try another country or clear the prefix.`),
  };
}

export interface BalanceCheck {
  balance: number;
  currency: string;
  /** Trial accounts cannot buy numbers; Twilio reports type. */
  accountType: string;
}

export async function checkBalance(
  creds: TwilioCreds,
  fetchFn: FetchFn = fetch,
): Promise<{ ok: true; check: BalanceCheck } | { ok: false; error: string }> {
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

export type BuyResult =
  | { ok: true; phoneNumber: string; sid: string; webhookSet: boolean; smsWebhookSet?: boolean }
  | { ok: false; error: string; code: "trial" | "insufficient" | "twilio" };

/**
 * Buy a number and point its Voice webhook at RoamReady. Guards:
 * trial accounts and insufficient balance are refused BEFORE the
 * purchase call, so no charge is attempted without promo balance.
 */
export async function buyNumber(
  creds: TwilioCreds,
  opts: { phoneNumber: string; webhookUrl: string; smsWebhookUrl?: string; expectedMonthlyPrice?: number | null },
  fetchFn: FetchFn = fetch,
): Promise<BuyResult> {
  const bal = await checkBalance(creds, fetchFn);
  if (!bal.ok) return { ok: false, error: bal.error, code: "twilio" };
  if (bal.check.accountType.toLowerCase() === "trial") {
    return {
      ok: false,
      code: "trial",
      error: "Twilio account is still a trial. Upgrade with the $25 promo code first — no purchase attempted.",
    };
  }
  const price = opts.expectedMonthlyPrice ?? 1.15;
  if (bal.check.balance < price) {
    return {
      ok: false,
      code: "insufficient",
      error: `Twilio balance ${bal.check.balance.toFixed(2)} ${bal.check.currency} is below the monthly price. Waiting for promo credit — no purchase attempted.`,
    };
  }
  const body = new URLSearchParams({
    PhoneNumber: opts.phoneNumber,
    VoiceUrl: opts.webhookUrl,
    VoiceMethod: "POST",
  });
  if (opts.smsWebhookUrl) {
    body.set("SmsUrl", opts.smsWebhookUrl);
    body.set("SmsMethod", "POST");
  }
  const { status, data } = await twilioFetch(
    creds,
    "/IncomingPhoneNumbers.json",
    { method: "POST", body: body.toString() },
    fetchFn,
  );
  if (status !== 200 && status !== 201) {
    return { ok: false, code: "twilio", error: errText(data, `Purchase failed (${status}).`) };
  }
  return {
    ok: true,
    phoneNumber: String(data.phone_number ?? opts.phoneNumber),
    sid: String(data.sid ?? ""),
    webhookSet: String(data.voice_url ?? "") === opts.webhookUrl,
    smsWebhookSet: Boolean(opts.smsWebhookUrl) &&
      String(data.sms_url ?? "") === opts.smsWebhookUrl,
  };
}

export type SendSmsResult =
  | { ok: true; sid: string; status: string }
  | { ok: false; error: string; code: "twilio" };

/** Send one SMS via Twilio Messages API (direct fallback path). */
export async function sendSms(
  creds: TwilioCreds,
  opts: { from: string; to: string; body: string },
  fetchFn: FetchFn = fetch,
): Promise<SendSmsResult> {
  const body = new URLSearchParams({
    From: opts.from, To: opts.to, Body: opts.body,
  });
  const { status, data } = await twilioFetch(
    creds, "/Messages.json", { method: "POST", body: body.toString() }, fetchFn,
  );
  if (status !== 200 && status !== 201) {
    return { ok: false, code: "twilio", error: errText(data, `SMS send failed (${status}).`) };
  }
  return {
    ok: true,
    sid: String(data.sid ?? ""),
    status: String(data.status ?? ""),
  };
}

export async function releaseNumber(
  creds: TwilioCreds, numberSid: string, fetchFn: FetchFn = fetch,
): Promise<{ ok: boolean; error?: string }> {
  if (!/^PN[0-9a-f]{32}$/.test(numberSid)) return { ok: false, error: "Invalid number SID." };
  const { status, data } = await twilioFetch(
    creds, `/IncomingPhoneNumbers/${numberSid}.json`, { method: "DELETE" }, fetchFn);
  if (status === 200 || status === 204 || status === 404) return { ok: true };
  return { ok: false, error: errText(data, `Release failed (${status}).`) };
}
