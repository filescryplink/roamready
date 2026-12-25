/**
 * Twilio REST via the Vercel proxy (/api/twilio), same pattern as
 * the LLM gateway and Turso pipeline: Lee pastes the Twilio keys
 * into the Vercel project roamready-llm-proxy env, so REST keys
 * live in Vercel's secret store and never enter Cloudflare. The
 * Worker authenticates with the shared LLM_PROXY_SECRET; the proxy
 * only runs fixed, validated operations (search / balance / buy /
 * set-webhook / create-call / update-call) and refuses buying while the account is a trial or
 * underfunded. Direct Cloudflare-secret credentials in
 * twilio-numbers.ts remain as fallback. Webhook signature
 * validation still uses the Worker's own TWILIO_AUTH_TOKEN.
 */
import type {
  AvailableNumber, BalanceCheck, BuyResult, FetchFn, NumberCapability,
  OwnedNumber, SendSmsResult,
} from "./twilio-numbers";

export interface TwilioProxyEnv {
  LLM_PROXY_URL?: string;
  LLM_PROXY_SECRET?: string;
}

/** Proxy /api/twilio URL derived from LLM_PROXY_URL origin, or "". */
export function twilioProxyUrl(env: TwilioProxyEnv): string {
  if (!env.LLM_PROXY_URL || !env.LLM_PROXY_SECRET) return "";
  try {
    return `${new URL(env.LLM_PROXY_URL).origin}/api/twilio`;
  } catch {
    return "";
  }
}

export type ProxyResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; code?: string; notConfigured?: boolean };

async function callProxy(
  env: TwilioProxyEnv,
  payload: Record<string, unknown> | null,
  fetchFn: FetchFn,
): Promise<{ status: number; data: Record<string, unknown> } | null> {
  const url = twilioProxyUrl(env);
  if (!url) return null;
  try {
    const res = await fetchFn(url, {
      method: payload === null ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${env.LLM_PROXY_SECRET}`,
        ...(payload === null ? {} : { "Content-Type": "application/json" }),
      },
      ...(payload === null ? {} : { body: JSON.stringify(payload) }),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  } catch {
    return null;
  }
}

/** Whether the proxy reports Twilio keys present in Vercel env. */
export async function proxyTwilioConfigured(
  env: TwilioProxyEnv,
  fetchFn: FetchFn = fetch,
): Promise<boolean> {
  const res = await callProxy(env, null, fetchFn);
  return Boolean(res && res.status === 200 && res.data.twilioConfigured === true);
}

function failure(
  res: { status: number; data: Record<string, unknown> } | null,
): {
  ok: false; error: string; code?: string;
  twilioCode?: number; notConfigured?: boolean;
} {
  if (!res) return { ok: false, error: "Twilio proxy unreachable.", notConfigured: true };
  const code = typeof res.data.code === "string" ? res.data.code : undefined;
  return {
    ok: false,
    code,
    twilioCode: Number.isFinite(res.data.twilioCode)
      ? Number(res.data.twilioCode) : undefined,
    notConfigured: code === "not_configured" || res.status === 503,
    error:
      typeof res.data.error === "string"
        ? res.data.error.slice(0, 400)
        : `Twilio proxy error (${res.status}).`,
  };
}

export async function proxyCheckBalance(
  env: TwilioProxyEnv,
  fetchFn: FetchFn = fetch,
): Promise<ProxyResult<BalanceCheck>> {
  const res = await callProxy(env, { action: "balance" }, fetchFn);
  if (!res || res.data.ok !== true) return failure(res);
  return {
    ok: true,
    value: {
      balance: Number(res.data.balance ?? 0),
      currency: String(res.data.currency ?? "USD"),
      accountType: String(res.data.accountType ?? ""),
    },
  };
}

export interface ProxySearchResult {
  numbers: AvailableNumber[];
  suggestion?: string;
  suggestionAreaCodes?: string[];
}

export async function proxySearchNumbers(
  env: TwilioProxyEnv,
  opts: {
    country: string; areaCode?: string; prefix?: string; callingCode?: string;
    query?: string; capability?: NumberCapability | string;
  },
  fetchFn: FetchFn = fetch,
): Promise<ProxyResult<ProxySearchResult>> {
  const res = await callProxy(
    env,
    {
      action: "search", country: opts.country, areaCode: opts.areaCode,
      prefix: opts.prefix, callingCode: opts.callingCode, query: opts.query,
      capability: opts.capability,
    },
    fetchFn,
  );
  if (!res || res.data.ok !== true) return failure(res);
  const rows = Array.isArray(res.data.numbers) ? res.data.numbers : [];
  return {
    ok: true,
    value: {
      numbers: rows as AvailableNumber[],
      suggestion: typeof res.data.suggestion === "string"
        ? res.data.suggestion : undefined,
      suggestionAreaCodes: Array.isArray(res.data.suggestionAreaCodes)
        ? res.data.suggestionAreaCodes.map(String) : undefined,
    },
  };
}

export async function proxyBuyNumber(
  env: TwilioProxyEnv,
  opts: { phoneNumber: string; webhookUrl: string; smsWebhookUrl?: string; expectedMonthlyPrice?: number | null },
  fetchFn: FetchFn = fetch,
): Promise<BuyResult & { notConfigured?: boolean }> {
  const res = await callProxy(
    env,
    {
      action: "buy",
      confirm: true,
      phoneNumber: opts.phoneNumber,
      webhookUrl: opts.webhookUrl,
      smsWebhookUrl: opts.smsWebhookUrl,
      expectedMonthlyPrice: opts.expectedMonthlyPrice ?? null,
    },
    fetchFn,
  );
  if (!res || res.data.ok !== true) {
    const f = failure(res);
    const code =
      f.code === "trial" || f.code === "insufficient" ? f.code : "twilio";
    return { ok: false, code, error: f.error, notConfigured: f.notConfigured };
  }
  return {
    ok: true,
    phoneNumber: String(res.data.phoneNumber ?? opts.phoneNumber),
    sid: String(res.data.sid ?? ""),
    webhookSet: res.data.webhookSet === true,
    smsWebhookSet: res.data.smsWebhookSet === true,
  };
}

export async function proxyListOwnedNumbers(
  env: TwilioProxyEnv,
  fetchFn: FetchFn = fetch,
): Promise<ProxyResult<OwnedNumber[]>> {
  const res = await callProxy(env, { action: "list-owned" }, fetchFn);
  if (!res || res.data.ok !== true) return failure(res);
  const rows = Array.isArray(res.data.numbers) ? res.data.numbers : [];
  return { ok: true, value: rows as OwnedNumber[] };
}

export async function proxySetWebhook(
  env: TwilioProxyEnv,
  opts: { numberSid: string; webhookUrl: string; smsWebhookUrl?: string },
  fetchFn: FetchFn = fetch,
): Promise<ProxyResult<{ phoneNumber: string; sid: string; webhookSet: boolean; smsWebhookSet: boolean }>> {
  const res = await callProxy(
    env,
    {
      action: "set-webhook", numberSid: opts.numberSid,
      webhookUrl: opts.webhookUrl, smsWebhookUrl: opts.smsWebhookUrl,
    },
    fetchFn,
  );
  if (!res || res.data.ok !== true) return failure(res);
  return {
    ok: true,
    value: {
      phoneNumber: String(res.data.phoneNumber ?? ""),
      sid: String(res.data.sid ?? opts.numberSid),
      webhookSet: res.data.webhookSet === true,
      smsWebhookSet: res.data.smsWebhookSet === true,
    },
  };
}

export async function proxySendSms(
  env: TwilioProxyEnv,
  opts: { from: string; to: string; body: string },
  fetchFn: FetchFn = fetch,
): Promise<SendSmsResult & { notConfigured?: boolean }> {
  const res = await callProxy(
    env,
    { action: "send-sms", from: opts.from, to: opts.to, body: opts.body },
    fetchFn,
  );
  if (!res || res.data.ok !== true) {
    const f = failure(res);
    return { ok: false, code: "twilio", error: f.error, notConfigured: f.notConfigured };
  }
  return {
    ok: true,
    sid: String(res.data.sid ?? ""),
    status: String(res.data.status ?? ""),
  };
}

export async function proxySendWhatsApp(
  env: TwilioProxyEnv,
  opts: {
    from: string;
    to: string;
    body?: string;
    contentSid?: string;
    contentVariables?: Record<string, string>;
    statusCallback?: string;
  },
  fetchFn: FetchFn = fetch,
): Promise<SendSmsResult & { notConfigured?: boolean }> {
  const res = await callProxy(
    env,
    {
      action: "send-whatsapp", from: opts.from, to: opts.to,
      body: opts.body, contentSid: opts.contentSid,
      contentVariables: opts.contentVariables,
      statusCallback: opts.statusCallback,
    },
    fetchFn,
  );
  if (!res || res.data.ok !== true) {
    const f = failure(res);
    return {
      ok: false, code: "twilio", error: f.error,
      twilioCode: f.twilioCode, notConfigured: f.notConfigured,
    };
  }
  return {
    ok: true,
    sid: String(res.data.sid ?? ""),
    status: String(res.data.status ?? ""),
  };
}

export async function proxyReleaseNumber(
  env: TwilioProxyEnv, numberSid: string, fetchFn: FetchFn = fetch,
): Promise<ProxyResult<{ released: boolean }>> {
  const res = await callProxy(env, { action: "release", numberSid }, fetchFn);
  if (!res || res.data.ok !== true) return failure(res);
  return { ok: true, value: { released: true } };
}

export async function proxyTwilioLogs(
  env: TwilioProxyEnv,
  fetchFn: FetchFn = fetch,
): Promise<ProxyResult<Record<string, unknown>>> {
  const res = await callProxy(env, { action: "logs" }, fetchFn);
  if (!res || res.data.ok !== true) return failure(res);
  return { ok: true, value: res.data };
}

export interface OutboundCallResult {
  callSid: string;
  status: string;
}

/** Create one outbound voice call through the fixed Vercel bridge. */
export async function proxyCreateOutboundCall(
  env: TwilioProxyEnv,
  opts: {
    from: string;
    to: string;
    url: string;
    statusCallbackUrl: string;
    timeoutSeconds?: number;
  },
  fetchFn: FetchFn = fetch,
): Promise<ProxyResult<OutboundCallResult>> {
  const res = await callProxy(env, {
    action: "create-call",
    from: opts.from,
    to: opts.to,
    url: opts.url,
    statusCallbackUrl: opts.statusCallbackUrl,
    timeoutSeconds: opts.timeoutSeconds ?? 30,
  }, fetchFn);
  if (!res || res.data.ok !== true) return failure(res);
  return {
    ok: true,
    value: {
      callSid: String(res.data.callSid ?? ""),
      status: String(res.data.status ?? ""),
    },
  };
}

/** Cancel a queued/ringing call or complete an in-progress call. */
export async function proxyUpdateOutboundCall(
  env: TwilioProxyEnv,
  opts: { callSid: string; status: "canceled" | "completed" },
  fetchFn: FetchFn = fetch,
): Promise<ProxyResult<{ callSid: string; status: string }>> {
  const res = await callProxy(env, {
    action: "update-call",
    callSid: opts.callSid,
    status: opts.status,
  }, fetchFn);
  if (!res || res.data.ok !== true) return failure(res);
  return {
    ok: true,
    value: {
      callSid: String(res.data.callSid ?? opts.callSid),
      status: String(res.data.status ?? opts.status),
    },
  };
}

export async function proxyLookupLineType(
  env: TwilioProxyEnv, phone: string, fetchFn: FetchFn = fetch,
): Promise<ProxyResult<{ lineType: string; carrier: string; valid: boolean }>> {
  const res = await callProxy(env,
    { action: "lookup-line-type", phone }, fetchFn);
  if (!res || res.data.ok !== true) return failure(res);
  return { ok: true, value: {
    lineType: String(res.data.lineType ?? "unknown"),
    carrier: String(res.data.carrier ?? ""),
    valid: res.data.valid === true,
  } };
}

export interface VoiceTokenResult {
  token: string;
  identity: string;
  expiresAt: number;
  applicationSid: string;
  pushConfigured: boolean;
}

/** Mint a Voice SDK AccessToken for direct app calling. The proxy
 * ensures the roamready-direct-app TwiML App and signs the JWT
 * with the Twilio API key secret (Vercel env only). */
export async function proxyVoiceToken(
  env: TwilioProxyEnv,
  opts: { identity: string; pushCredentialSid?: string },
  fetchFn: FetchFn = fetch,
): Promise<ProxyResult<VoiceTokenResult>> {
  const res = await callProxy(env, {
    action: "voice-token",
    identity: opts.identity,
    pushCredentialSid: opts.pushCredentialSid || undefined,
  }, fetchFn);
  if (!res || res.data.ok !== true) return failure(res);
  return {
    ok: true,
    value: {
      token: String(res.data.token ?? ""),
      identity: String(res.data.identity ?? opts.identity),
      expiresAt: Number(res.data.expiresAt ?? 0),
      applicationSid: String(res.data.applicationSid ?? ""),
      pushConfigured: res.data.pushConfigured === true,
    },
  };
}

/** Create the Twilio FCM Push Credential from a Firebase
 * service-account JSON object. The JSON transits Worker -> proxy
 * -> Twilio once and is never stored or logged on our side;
 * only the credential SID returns. */
export async function proxyCreatePushCredential(
  env: TwilioProxyEnv,
  serviceAccount: Record<string, unknown>,
  fetchFn: FetchFn = fetch,
): Promise<ProxyResult<{ pushCredentialSid: string }>> {
  const res = await callProxy(env, {
    action: "create-push-credential",
    serviceAccount,
  }, fetchFn);
  if (!res || res.data.ok !== true) return failure(res);
  return {
    ok: true,
    value: { pushCredentialSid: String(res.data.pushCredentialSid ?? "") },
  };
}
