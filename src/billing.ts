/**
 * Polar.sh billing for RoamReady credit top-ups (live org RoamReady).
 *
 * Polar is the merchant of record for the SaaS credit packs; the
 * Worker only creates checkout sessions and reacts to signed
 * webhooks. Credits are RoamReady-internal units (1 credit =
 * $0.01 of call usage), granted idempotently per Polar order id
 * so webhook retries never double-grant. Pure logic, unit-tested;
 * the Durable Object persists accounts and calls Polar's API.
 */

export interface CreditPack {
  id: string;
  usd: number;
  credits: number;
  bonusPercent: number;
  bonusCredits: number;
  /** Env var holding the Polar product id for this pack. */
  productEnv: string;
}

/** Bonus tiers (max 30%): bigger top-up, bigger bonus. */
export function bonusPercentForUsd(usd: number): number {
  if (usd >= 50) return 30;
  if (usd >= 25) return 15;
  if (usd >= 10) return 5;
  return 0;
}
export function creditsForUsd(usd: number): {
  base: number; bonusPercent: number; bonusCredits: number; total: number;
} {
  const base = Math.round(usd * 100);
  const bonusPercent = bonusPercentForUsd(usd);
  const bonusCredits = Math.floor(base * bonusPercent / 100);
  return { base, bonusPercent, bonusCredits, total: base + bonusCredits };
}
const pack = (id: string, usd: number, productEnv: string): CreditPack => {
  const c = creditsForUsd(usd);
  return { id, usd, credits: c.total, bonusPercent: c.bonusPercent,
    bonusCredits: c.bonusCredits, productEnv };
};
export const CREDIT_PACKS: CreditPack[] = [
  pack("credit-5", 5, "POLAR_PRODUCT_CREDIT_5"),
  pack("credit-10", 10, "POLAR_PRODUCT_CREDIT_10"),
  pack("credit-25", 25, "POLAR_PRODUCT_CREDIT_25"),
  pack("credit-50", 50, "POLAR_PRODUCT_CREDIT_50"),
];

/** Custom top-up: user-chosen amount, $5-$500, 1 credit = $0.01. */
export const CUSTOM_TOPUP_MIN_USD = 5;
export const CUSTOM_TOPUP_MAX_USD = 500;
export function sanitizeCustomAmountUsd(raw: unknown): number | null {
  const usd = Math.round(Number(raw) * 100) / 100;
  if (!Number.isFinite(usd) || usd < CUSTOM_TOPUP_MIN_USD ||
      usd > CUSTOM_TOPUP_MAX_USD) return null;
  return usd;
}

export function creditPack(id: unknown): CreditPack | undefined {
  return CREDIT_PACKS.find((p) => p.id === id);
}

/** Sandbox unless the API base is exactly Polar's live host. */
export function isPolarSandboxBase(apiBase: string | undefined): boolean {
  return !(apiBase ?? "").includes("://api.polar.sh");
}

/** Drop a Polar customer id from the other environment (sandbox <->
 * live). Balance, entries and auto top-up settings are untouched.
 * Returns true when something was cleared. */
export function clearStalePolarCustomer(
  account: BillingAccount, sandbox: boolean,
): boolean {
  if (!account.polarCustomerId) return false;
  const customerSandbox = account.polarCustomerSandbox ?? true;
  if (customerSandbox === sandbox) return false;
  account.polarCustomerId = undefined;
  account.polarCustomerSandbox = undefined;
  return true;
}

export interface BillingEntry {
  id: string;
  kind: "grant" | "refund" | "usage";
  credits: number; // signed delta actually applied
  packId?: string;
  orderId?: string;
  note?: string;
  at: number;
}

export interface AutoTopUp {
  enabled: boolean;
  /** Charge when balance drops to or below this many credits. */
  threshold: number;
  packId: string;
  lastAttemptAt?: number;
  lastError?: string;
  inflightOrderId?: string;
  inflightAt?: number;
}

export interface BillingAccount {
  balance: number;
  entries: BillingEntry[];
  /** Polar customer created by the first checkout; its saved card
   * is what auto top-up charges off-session. */
  polarCustomerId?: string;
  /** True if polarCustomerId belongs to Polar sandbox. Undefined on
   * legacy accounts created in the sandbox era (treated as sandbox),
   * so a live switch clears the stale customer instead of charging
   * or opening the portal against the wrong environment. The credit
   * balance itself is environment-independent and never reset. */
  polarCustomerSandbox?: boolean;
  autoTopUp?: AutoTopUp;
}

export type BillingAccounts = Record<string, BillingAccount>;

const MAX_ENTRIES = 100;

export function parseBillingAccounts(data: unknown): BillingAccounts {
  if (!data || typeof data !== "object") return {};
  const out: BillingAccounts = {};
  for (const [sub, raw] of Object.entries(data as Record<string, unknown>)) {
    if (!raw || typeof raw !== "object") continue;
    const account = raw as Partial<BillingAccount>;
    out[sub] = {
      balance: Math.max(0, Math.floor(Number(account.balance) || 0)),
      polarCustomerId: typeof account.polarCustomerId === "string" && account.polarCustomerId
        ? account.polarCustomerId.slice(0, 100) : undefined,
      polarCustomerSandbox: typeof account.polarCustomerSandbox === "boolean"
        ? account.polarCustomerSandbox : undefined,
      autoTopUp: sanitizeAutoTopUp(account.autoTopUp) ?? undefined,
      entries: Array.isArray(account.entries)
        ? account.entries
            .filter((e) => e && typeof e === "object")
            .slice(0, MAX_ENTRIES)
            .map((e) => ({
              id: String(e.id ?? ""),
              kind: e.kind === "refund" || e.kind === "usage" ? e.kind : "grant",
              credits: Math.floor(Number(e.credits) || 0),
              packId: typeof e.packId === "string" ? e.packId : undefined,
              orderId: typeof e.orderId === "string" ? e.orderId : undefined,
              note: typeof e.note === "string" ? e.note.slice(0, 200) : undefined,
              at: Number(e.at) || 0,
            }))
        : [],
    };
  }
  return out;
}

/** Validate auto top-up settings from storage or the dashboard. */
export function sanitizeAutoTopUp(raw: unknown): AutoTopUp | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Partial<AutoTopUp>;
  const pack = creditPack(a.packId) ?? CREDIT_PACKS[0];
  return {
    enabled: a.enabled === true,
    threshold: Math.min(100000, Math.max(0, Math.floor(Number(a.threshold) || 0))),
    packId: pack.id,
    lastAttemptAt: Number(a.lastAttemptAt) || undefined,
    lastError: typeof a.lastError === "string" ? a.lastError.slice(0, 200) : undefined,
    inflightOrderId: typeof a.inflightOrderId === "string" && a.inflightOrderId
      ? a.inflightOrderId.slice(0, 100) : undefined,
    inflightAt: Number(a.inflightAt) || undefined,
  };
}

const AUTO_TOPUP_FAILURE_COOLDOWN_MS = 60 * 60 * 1000;
const AUTO_TOPUP_INFLIGHT_STALE_MS = 10 * 60 * 1000;

/** True when the saved card should be charged right now. */
export function shouldAutoTopUp(account: BillingAccount, now = Date.now()): boolean {
  const auto = account.autoTopUp;
  if (!auto?.enabled || !account.polarCustomerId) return false;
  if (account.balance > auto.threshold) return false;
  if (auto.inflightOrderId && auto.inflightAt &&
      now - auto.inflightAt < AUTO_TOPUP_INFLIGHT_STALE_MS) return false;
  if (auto.lastError && auto.lastAttemptAt &&
      now - auto.lastAttemptAt < AUTO_TOPUP_FAILURE_COOLDOWN_MS) return false;
  if (!auto.lastError && auto.lastAttemptAt &&
      now - auto.lastAttemptAt < AUTO_TOPUP_INFLIGHT_STALE_MS) return false;
  return true;
}

function accountFor(accounts: BillingAccounts, sub: string): BillingAccount {
  if (!accounts[sub]) accounts[sub] = { balance: 0, entries: [] };
  return accounts[sub];
}

/** Grant a pack's credits for a paid Polar order. Idempotent. */
export function applyOrderPaid(
  accounts: BillingAccounts,
  input: { sub: string; packId: string; orderId: string; at?: number; customerId?: string; customerSandbox?: boolean; credits?: number },
): { applied: boolean; balance: number } {
  const pack = creditPack(input.packId);
  const account = accountFor(accounts, input.sub);
  if (input.customerId) {
    account.polarCustomerId = input.customerId.slice(0, 100);
    if (typeof input.customerSandbox === "boolean") {
      account.polarCustomerSandbox = input.customerSandbox;
    }
  }
  if (account.autoTopUp?.inflightOrderId === input.orderId) {
    account.autoTopUp.inflightOrderId = undefined;
    account.autoTopUp.inflightAt = undefined;
    account.autoTopUp.lastError = undefined;
  }
  const grantCredits = input.packId === "custom"
    ? Math.min(65000, Math.max(0, Math.floor(input.credits ?? 0)))
    : pack?.credits ?? 0;
  if (!grantCredits || !input.orderId) return { applied: false, balance: account.balance };
  if (account.entries.some((e) => e.kind === "grant" && e.orderId === input.orderId)) {
    return { applied: false, balance: account.balance };
  }
  account.balance += grantCredits;
  account.entries.unshift({
    id: `grant:${input.orderId}`,
    kind: "grant",
    credits: grantCredits,
    packId: input.packId,
    orderId: input.orderId,
    at: input.at ?? Date.now(),
  });
  account.entries = account.entries.slice(0, MAX_ENTRIES);
  return { applied: true, balance: account.balance };
}

/** Revoke a pack's credits after a Polar refund. Idempotent,
 * balance never goes below zero. */
export function applyOrderRefunded(
  accounts: BillingAccounts,
  input: { sub: string; packId: string; orderId: string; at?: number },
): { applied: boolean; balance: number } {
  const pack = creditPack(input.packId);
  const account = accountFor(accounts, input.sub);
  const granted = account.entries.find(
    (e) => e.kind === "grant" && e.orderId === input.orderId)?.credits;
  const revoke = granted ?? 0; // only revoke a recorded grant
  if (!revoke || !input.orderId) return { applied: false, balance: account.balance };
  if (account.entries.some((e) => e.kind === "refund" && e.orderId === input.orderId)) {
    return { applied: false, balance: account.balance };
  }
  const delta = -Math.min(account.balance, revoke);
  account.balance += delta;
  account.entries.unshift({
    id: `refund:${input.orderId}`,
    kind: "refund",
    credits: delta,
    packId: input.packId,
    orderId: input.orderId,
    at: input.at ?? Date.now(),
  });
  account.entries = account.entries.slice(0, MAX_ENTRIES);
  return { applied: true, balance: account.balance };
}

/** Deduct call-usage credits. Returns credits actually deducted. */
export function deductCredits(
  accounts: BillingAccounts,
  input: { sub: string; credits: number; note?: string; at?: number },
): { deducted: number; balance: number } {
  const account = accountFor(accounts, input.sub);
  const want = Math.max(0, Math.floor(input.credits) || 0);
  const deducted = Math.min(account.balance, want);
  if (deducted > 0) {
    account.balance -= deducted;
    account.entries.unshift({
      id: `usage:${input.at ?? Date.now()}:${deducted}`,
      kind: "usage",
      credits: -deducted,
      note: input.note?.slice(0, 200),
      at: input.at ?? Date.now(),
    });
    account.entries = account.entries.slice(0, MAX_ENTRIES);
  }
  return { deducted, balance: account.balance };
}

/** Body for Polar POST /v1/checkouts/ (sandbox or production). */
export function polarCheckoutBody(input: {
  pack: CreditPack;
  productId: string;
  sub: string;
  email: string;
  successUrl: string;
  /** User-chosen USD amount; overrides the pack price ad-hoc. */
  customAmountUsd?: number;
}): Record<string, unknown> {
  const body: Record<string, unknown> = {
    products: [input.productId],
    success_url: input.successUrl,
    customer_email: input.email,
    external_customer_id: input.sub,
    metadata: { user_sub: input.sub, pack_id: input.pack.id },
  };
  if (input.customAmountUsd) {
    const cents = Math.round(input.customAmountUsd * 100);
    body.prices = {
      [input.productId]: [
        { amount_type: "fixed", price_amount: cents, price_currency: "usd" },
      ],
    };
    body.metadata = {
      user_sub: input.sub, pack_id: "custom", credits: String(creditsForUsd(input.customAmountUsd).total),
    };
  }
  return body;
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

/**
 * Verify a Polar webhook (Standard Webhooks scheme): headers
 * webhook-id / webhook-timestamp / webhook-signature
 * ("v1,<base64 hmac-sha256>"), secret "whsec_<base64>".
 * Signed content is `${id}.${timestamp}.${rawBody}`.
 */
export async function verifyPolarWebhook(
  rawBody: string,
  headers: { id?: string; timestamp?: string; signature?: string },
  secret: string,
  nowMs = Date.now(),
): Promise<boolean> {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature || !secret) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > 300) return false;
  try {
    const keyBytes = base64ToBytes(secret.replace(/^whsec_/, ""));
    const key = await crypto.subtle.importKey(
      "raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const signed = new TextEncoder().encode(`${id}.${timestamp}.${rawBody}`);
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, signed));
    const expected = bytesToBase64(mac);
    return signature
      .split(" ")
      .map((part) => part.replace(/^v1,/, ""))
      .some((candidate) => {
        if (candidate.length !== expected.length) return false;
        let diff = 0;
        for (let i = 0; i < candidate.length; i++) {
          diff |= candidate.charCodeAt(i) ^ expected.charCodeAt(i);
        }
        return diff === 0;
      });
  } catch {
    return false;
  }
}

/** Extract sub/pack/order from a Polar order webhook payload. */
export function polarOrderRef(data: unknown): {
  sub: string; packId: string; orderId: string; customerId?: string; credits?: number;
} | null {
  if (!data || typeof data !== "object") return null;
  const order = data as Record<string, any>;
  const metadata = (order.metadata ?? {}) as Record<string, unknown>;
  const sub = String(
    metadata.user_sub ?? order.external_customer_id ??
    order.customer?.external_id ?? "",
  );
  const packId = String(metadata.pack_id ?? "");
  const orderId = String(order.id ?? "");
  const credits = Math.floor(Number(metadata.credits) || 0);
  if (!sub || !orderId) return null;
  if (packId !== "custom" && !creditPack(packId)) return null;
  if (packId === "custom" && !credits) return null;
  const customerId = String(order.customer_id ?? order.customer?.id ?? "");
  return {
    sub, packId, orderId,
    ...(customerId ? { customerId } : {}),
    ...(packId === "custom" ? { credits } : {}),
  };
}

/** Number resale markup: user pays base Twilio price + markup%. */
export const DEFAULT_NUMBER_MARKUP_PERCENT = 30;
export function sanitizeMarkupPercent(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 500) return null;
  return Math.round(n * 10) / 10;
}
/** Credits charged for a number: ceil(base USD x (1+markup%) x 100). */
export function numberPriceCredits(
  monthlyUsd: number, markupPercent = DEFAULT_NUMBER_MARKUP_PERCENT,
): number | null {
  if (!Number.isFinite(monthlyUsd) || monthlyUsd <= 0 || monthlyUsd > 100) return null;
  const markup = sanitizeMarkupPercent(markupPercent) ?? DEFAULT_NUMBER_MARKUP_PERCENT;
  return Math.ceil(monthlyUsd * (1 + markup / 100) * 100);
}
/** Deduct credits for a number purchase; false when balance is short. */
export function chargeNumberPurchase(
  account: BillingAccount, credits: number, phoneNumber: string, now = Date.now(),
): boolean {
  if (!Number.isInteger(credits) || credits <= 0 || account.balance < credits) return false;
  account.balance -= credits;
  account.entries.unshift({
    id: `number:${now}:${phoneNumber}`,
    kind: "usage", credits: -credits, packId: "number",
    note: phoneNumber, at: now,
  });
  account.entries = account.entries.slice(0, 100);
  return true;
}
/** Monthly renewal charge, idempotent per cycle entry id. */
export function chargeNumberRenewal(
  account: BillingAccount, credits: number, phoneNumber: string,
  cycle: number, now = Date.now(),
): "charged" | "already" | "insufficient" {
  const id = `number-renewal:${phoneNumber}:${cycle}`;
  if (account.entries.some((e) => e.id === id)) return "already";
  if (!Number.isInteger(credits) || credits <= 0 || account.balance < credits) {
    return "insufficient";
  }
  account.balance -= credits;
  account.entries.unshift({
    id, kind: "usage", credits: -credits, packId: "number-renewal",
    note: phoneNumber, at: now,
  });
  account.entries = account.entries.slice(0, 100);
  return "charged";
}
/** Refund a failed number purchase (Twilio buy did not go through). */
export function refundNumberPurchase(
  account: BillingAccount, credits: number, phoneNumber: string, now = Date.now(),
): void {
  account.balance += credits;
  account.entries.unshift({
    id: `number-refund:${now}:${phoneNumber}`,
    kind: "refund", credits, packId: "number", note: phoneNumber, at: now,
  });
  account.entries = account.entries.slice(0, 100);
}

/** Inbound call rate: credits per started minute. */
export const CALL_CREDITS_PER_MINUTE = 18;
export function callMinutesForBalance(balance: number): number {
  return Math.max(0, Math.floor(balance / CALL_CREDITS_PER_MINUTE));
}
/** Charge a finished call, idempotent per CallSid, never negative. */
export function chargeCallMinutes(
  account: BillingAccount,
  input: { callSid: string; seconds: number; phoneNumber: string; at?: number },
): { charged: number; balance: number; minutes: number } {
  const id = `call:${input.callSid}`;
  if (account.entries.some((e) => e.id === id)) {
    return { charged: 0, balance: account.balance, minutes: 0 };
  }
  const minutes = Math.max(1, Math.ceil(Math.max(0, input.seconds) / 60));
  const charged = Math.min(account.balance, minutes * CALL_CREDITS_PER_MINUTE);
  if (charged > 0) {
    account.balance -= charged;
    account.entries.unshift({
      id, kind: "usage", credits: -charged, packId: "call",
      note: `${input.phoneNumber} · ${minutes} min`,
      at: input.at ?? Date.now(),
    });
    account.entries = account.entries.slice(0, 100);
  }
  return { charged, balance: account.balance, minutes };
}
