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
  /** Creem customer from a paid checkout; saved card charges
   * auto top-up via card-on-file. Test variant kept separate. */
  creemCustomerId?: string;
  creemTestCustomerId?: string;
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
      creemCustomerId: typeof account.creemCustomerId === "string" && account.creemCustomerId
        ? account.creemCustomerId.slice(0, 100) : undefined,
      creemTestCustomerId: typeof account.creemTestCustomerId === "string" && account.creemTestCustomerId
        ? account.creemTestCustomerId.slice(0, 100) : undefined,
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

/** Creem told us 21/12/2026 card-on-file is early/limited access
 * and not enabled for RoamReady (live or test): saved-card charges
 * are refused 422 consent_revoked. Until Creem expands access the
 * Auto top-up panel is locked as "Coming soon" and no charge is
 * attempted; flip this to false to re-enable the existing flow. */
export const AUTO_TOP_UP_COMING_SOON = true;

const AUTO_TOPUP_FAILURE_COOLDOWN_MS = 60 * 60 * 1000;
const AUTO_TOPUP_INFLIGHT_STALE_MS = 10 * 60 * 1000;

/** True when the saved card should be charged right now. */
export function shouldAutoTopUp(account: BillingAccount, now = Date.now()): boolean {
  const auto = account.autoTopUp;
  if (!auto?.enabled) return false;
  if (!account.polarCustomerId && !account.creemCustomerId &&
      !account.creemTestCustomerId) return false;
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
  termMonths = 1,
): boolean {
  if (!Number.isInteger(credits) || credits <= 0 || account.balance < credits) return false;
  account.balance -= credits;
  account.entries.unshift({
    id: `number:${now}:${phoneNumber}`,
    kind: "usage", credits: -credits, packId: "number",
    note: `${phoneNumber} · ${termMonths} month${termMonths > 1 ? "s" : ""} prepaid${termMonths === 12 ? " · yearly discount: pay 10 months, 2 months free" : ""}`, at: now,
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
/** Prepaid number term / extension charge, idempotent per key. */
export function chargeNumberTerm(
  account: BillingAccount, credits: number, phoneNumber: string,
  key: string, note: string, now = Date.now(),
): "charged" | "already" | "insufficient" {
  const id = `number-term:${key}`;
  if (!key) return "insufficient";
  if (account.entries.some((e) => e.id === id)) return "already";
  if (!Number.isInteger(credits) || credits <= 0 || account.balance < credits) {
    return "insufficient";
  }
  account.balance -= credits;
  account.entries.unshift({
    id, kind: "usage", credits: -credits, packId: "number-term",
    note: `${phoneNumber} · ${note}`.slice(0, 200), at: now,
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

/** Manual admin -> user credit top-up cap per transfer. */
export const MAX_CREDIT_TRANSFER = 100_000;
export type TransferCreditsResult =
  | { ok: true; adminBalance: number; userBalance: number }
  | { ok: false; code: "invalid_amount" | "insufficient_admin_balance" };
/**
 * Move credits from the admin account to a user account (manual
 * top-up, Lee 17/12/2026). Admin credits exist only for this.
 * Both sides get an entry; on refusal nothing changes.
 */
export function transferCredits(
  adminAccount: BillingAccount,
  userAccount: BillingAccount,
  amount: number,
  meta: { toEmail: string; fromEmail?: string },
  now = Date.now(),
): TransferCreditsResult {
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_CREDIT_TRANSFER) {
    return { ok: false, code: "invalid_amount" };
  }
  if (adminAccount.balance < amount) {
    return { ok: false, code: "insufficient_admin_balance" };
  }
  const id = `transfer:${now}:${meta.toEmail}`;
  adminAccount.balance -= amount;
  adminAccount.entries.unshift({
    id: id + ":out", kind: "usage", credits: -amount,
    packId: "transfer-out", note: meta.toEmail, at: now,
  });
  adminAccount.entries = adminAccount.entries.slice(0, MAX_ENTRIES);
  userAccount.balance += amount;
  userAccount.entries.unshift({
    id: id + ":in", kind: "grant", credits: amount,
    packId: "admin-topup",
    note: meta.fromEmail ? `Admin top-up from ${meta.fromEmail}` : "Admin top-up",
    at: now,
  });
  userAccount.entries = userAccount.entries.slice(0, MAX_ENTRIES);
  return {
    ok: true,
    adminBalance: adminAccount.balance,
    userBalance: userAccount.balance,
  };
}

export type TopUpAdminResult =
  | { ok: true; adminBalance: number }
  | { ok: false; code: "invalid_amount" };
/** Manual top-up of an admin account's credit pool (Lee 17/12/2026):
 * admin credits are the pool user top-ups are deducted from. */
export function topUpAdminCredits(
  adminAccount: BillingAccount,
  amount: number,
  meta: { toEmail: string; fromEmail?: string },
  now = Date.now(),
): TopUpAdminResult {
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_CREDIT_TRANSFER) {
    return { ok: false, code: "invalid_amount" };
  }
  adminAccount.balance += amount;
  adminAccount.entries.unshift({
    id: `admin-topup:${now}:${meta.toEmail}`, kind: "grant",
    credits: amount, packId: "admin-topup",
    note: meta.fromEmail
      ? `Admin pool top-up by ${meta.fromEmail}` : "Admin pool top-up",
    at: now,
  });
  adminAccount.entries = adminAccount.entries.slice(0, MAX_ENTRIES);
  return { ok: true, adminBalance: adminAccount.balance };
}

/** Reset a user balance to 0 (Lee 17/12/2026). Removed credits are
 * NOT returned to the admin pool. Idempotent at 0, never negative. */
export function resetUserCredits(
  userAccount: BillingAccount,
  meta: { email: string; fromEmail?: string },
  now = Date.now(),
): { previousBalance: number; userBalance: number } {
  const previousBalance = Math.max(0, Math.floor(userAccount.balance) || 0);
  userAccount.balance = 0;
  if (previousBalance > 0) {
    userAccount.entries.unshift({
      id: `credit-reset:${now}:${meta.email}`, kind: "usage",
      credits: -previousBalance, packId: "credit-reset",
      note: meta.fromEmail
        ? `Credits reset to 0 by admin ${meta.fromEmail}`
        : "Credits reset to 0 by admin",
      at: now,
    });
    userAccount.entries = userAccount.entries.slice(0, MAX_ENTRIES);
  }
  return { previousBalance, userBalance: 0 };
}

/** Inbound call rate: 18 credits per started minute, exactly
 *  like Twilio bills voice: any partial minute rounds up to a
 *  full minute per call leg (Twilio support 223132307; Lee
 *  17/12/2026 asked to mirror Twilio billing). */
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
  const seconds = Math.max(0, Math.ceil(input.seconds));
  // Missed-call grace (Lee 17/12/2026): <=10s "nhá máy" is free
  // even though Twilio bills us a full minute for it.
  const minutes = seconds > 10 ? Math.ceil(seconds / 60) : 0;
  const charged = Math.min(account.balance,
    minutes * CALL_CREDITS_PER_MINUTE);
  if (charged > 0) {
    account.balance -= charged;
    account.entries.unshift({
      id, kind: "usage", credits: -charged, packId: "call",
      note: `${input.phoneNumber} · ${seconds}s · ${minutes} min`,
      at: input.at ?? Date.now(),
    });
    account.entries = account.entries.slice(0, 100);
  }
  return { charged, balance: account.balance, minutes };
}

/** Outbound AI call rate (Lee 20/12/2026): 20 credits per
 *  started minute for BOTH admin and regular-user campaign
 *  owners. Answered calls (human or voicemail/AMD) cost at
 *  least one minute; busy/no-answer/failed/canceled cost 0.
 *  Twilio's real balance charge still applies on top. */
export const OUTBOUND_CALL_CREDITS_PER_MINUTE = 20;
export function outboundCallMinutesForBalance(balance: number): number {
  return Math.max(0,
    Math.floor(balance / OUTBOUND_CALL_CREDITS_PER_MINUTE));
}
export function outboundCallCreditsDue(input: {
  answered: boolean; seconds: number;
}): { minutes: number; due: number } {
  if (!input.answered) return { minutes: 0, due: 0 };
  const seconds = Math.max(0, Math.ceil(input.seconds || 0));
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return { minutes, due: minutes * OUTBOUND_CALL_CREDITS_PER_MINUTE };
}
/** Charge a finished outbound call to the campaign owner,
 *  idempotent per CallSid, never negative. A shortfall (call
 *  ran longer than the balance covered) is recorded in the
 *  history note instead of driving the balance below zero. */
export function chargeOutboundCallMinutes(
  account: BillingAccount,
  input: {
    callSid: string; answered: boolean; seconds: number;
    phoneNumber: string; campaignName?: string; at?: number;
  },
): {
  charged: number; due: number; shortfall: number;
  balance: number; minutes: number; duplicate: boolean;
} {
  const id = `outbound-call:${input.callSid}`;
  const { minutes, due } = outboundCallCreditsDue(input);
  if (!input.callSid || account.entries.some((e) => e.id === id)) {
    return {
      charged: 0, due, shortfall: 0, balance: account.balance,
      minutes, duplicate: true,
    };
  }
  if (due <= 0) {
    return {
      charged: 0, due: 0, shortfall: 0, balance: account.balance,
      minutes: 0, duplicate: false,
    };
  }
  const charged = Math.min(account.balance, due);
  const shortfall = due - charged;
  if (charged > 0) {
    account.balance -= charged;
    const seconds = Math.max(0, Math.ceil(input.seconds || 0));
    account.entries.unshift({
      id, kind: "usage", credits: -charged, packId: "outbound-call",
      note: `Outbound call ${input.phoneNumber} · ${seconds}s · ` +
        `${minutes} min × ${OUTBOUND_CALL_CREDITS_PER_MINUTE} credits` +
        (input.campaignName ? ` · campaign ${input.campaignName}` : "") +
        (shortfall > 0
          ? ` · due ${due}, charged ${charged}, shortfall ${shortfall}`
          : ""),
      at: input.at ?? Date.now(),
    });
    account.entries = account.entries.slice(0, 100);
  }
  return {
    charged, due, shortfall, balance: account.balance,
    minutes, duplicate: false,
  };
}

/** Direct app call rates (Android, human-to-human, NO AI).
 * PROVISIONAL (24/12/2026, Lee approved the Android test; final
 * pricing not yet decided): inbound 5 credits/started minute,
 * outbound 10 credits/started minute, browser->app 5/minute.
 * Answered talk only
 * (seconds > 0, ceil to minutes); ringing/busy/no-answer free.
 * Change ONLY these constants to reprice. */
export const DIRECT_CALL_CREDITS_PER_MINUTE = {
  inbound: 5,
  outbound: 10,
  // Browser dashboard -> own Android app: same rate as inbound
  // PSTN -> app (human-to-human, no AI, no PSTN leg).
  web: 5,
  // Android app -> web app (hotline 8686 / own number): same
  // human-to-human rate, charged to the Android caller.
  "app-web": 5,
} as const;
export type DirectCallDirection = keyof typeof DIRECT_CALL_CREDITS_PER_MINUTE;
export function directCallMinutesForBalance(
  balance: number, direction: DirectCallDirection,
): number {
  return Math.max(0, Math.floor(
    balance / DIRECT_CALL_CREDITS_PER_MINUTE[direction]));
}
/** Charge a finished direct call exactly once per
 * CallSid+direction, never negative. The registry also claims
 * (deletes) the pending entry before charging, so a status
 * callback + Dial action race cannot double-charge; this entry
 * id is the second lock. Shortfall is noted, not debited. */
export function chargeDirectCallMinutes(
  account: BillingAccount,
  input: {
    callSid: string;
    direction: DirectCallDirection;
    answered: boolean;
    seconds: number;
    phoneNumber: string;
    at?: number;
  },
): {
  charged: number; due: number; shortfall: number;
  balance: number; minutes: number; duplicate: boolean;
} {
  const id = `direct-call:${input.direction}:${input.callSid}`;
  const rate = DIRECT_CALL_CREDITS_PER_MINUTE[input.direction];
  const seconds = Math.max(0, Math.ceil(input.seconds || 0));
  const minutes = input.answered && seconds > 0
    ? Math.ceil(seconds / 60) : 0;
  const due = minutes * rate;
  if (!input.callSid || account.entries.some((e) => e.id === id)) {
    return {
      charged: 0, due, shortfall: 0, balance: account.balance,
      minutes, duplicate: true,
    };
  }
  if (due <= 0) {
    return {
      charged: 0, due: 0, shortfall: 0, balance: account.balance,
      minutes: 0, duplicate: false,
    };
  }
  const charged = Math.min(account.balance, due);
  const shortfall = due - charged;
  if (charged > 0) {
    account.balance -= charged;
    account.entries.unshift({
      id, kind: "usage", credits: -charged, packId: "direct-call",
      note: `Direct app call (${input.direction}) ${input.phoneNumber} · ` +
        `${seconds}s · ${minutes} min × ${rate} credits` +
        (shortfall > 0
          ? ` · due ${due}, charged ${charged}, shortfall ${shortfall}`
          : ""),
      at: input.at ?? Date.now(),
    });
    account.entries = account.entries.slice(0, 100);
  }
  return {
    charged, due, shortfall, balance: account.balance,
    minutes, duplicate: false,
  };
}

/** SMS rates: credits per segment. Inbound is flat worldwide;
 * outbound varies by destination country (Twilio cost differs a
 * lot: US/CA ~$0.0125/segment incl. carrier fees, VN ~$0.29).
 * Outbound credits = ceil(twilioCostUsd * 200), US/CA flat 3. */
export const SMS_CREDITS_INBOUND_PER_SEGMENT = 2;
/** Base outbound rate (US/CA); also the no-destination default. */
export const SMS_CREDITS_OUTBOUND_PER_SEGMENT = 3;
export const SMS_OUTBOUND_DEFAULT_CREDITS_PER_SEGMENT = 16;
export const SMS_OUTBOUND_CREDITS_BY_COUNTRY: Record<string, number> = {
  US: 3, CA: 3, GB: 12, DE: 23, AU: 11, FR: 16, IN: 17, BR: 12,
  SG: 12, VN: 58, AE: 24, PK: 95, NG: 78,
};
/** E.164 calling code -> ISO country, for destination pricing.
 * Countries not in the price table use the default rate. +1 is
 * US/CA (same rate), reported as US. */
export const SMS_CALLING_CODE_TO_COUNTRY: Record<string, string> = {
  "1": "US", "20": "EG", "27": "ZA", "31": "NL", "33": "FR",
  "34": "ES", "39": "IT", "41": "CH", "43": "AT", "44": "GB",
  "45": "DK", "46": "SE", "47": "NO", "48": "PL", "49": "DE",
  "52": "MX", "55": "BR", "60": "MY", "61": "AU", "62": "ID",
  "63": "PH", "64": "NZ", "65": "SG", "66": "TH", "81": "JP",
  "82": "KR", "84": "VN", "86": "CN", "90": "TR", "91": "IN",
  "92": "PK", "95": "MM", "234": "NG", "353": "IE", "358": "FI",
  "852": "HK", "855": "KH", "856": "LA", "880": "BD", "886": "TW",
  "966": "SA", "971": "AE", "972": "IL", "974": "QA",
};

/** Destination ISO country from an E.164 number, longest calling
 * code prefix first; null when the code is not recognised. */
export function destinationCountryFromE164(
  number: string | null | undefined,
): string | null {
  const digits = String(number ?? "").replace(/\D/g, "");
  if (!digits) return null;
  for (const len of [3, 2, 1]) {
    const country = SMS_CALLING_CODE_TO_COUNTRY[digits.slice(0, len)];
    if (country) return country;
  }
  return null;
}

/** Outbound credits/segment for a destination number. No
 * destination given => base US/CA rate (backward compatible);
 * unrecognised country => default rate. */
export function smsOutboundCreditsPerSegment(
  toNumber?: string | null,
): number {
  if (!toNumber) return SMS_CREDITS_OUTBOUND_PER_SEGMENT;
  const country = destinationCountryFromE164(toNumber);
  return (country && SMS_OUTBOUND_CREDITS_BY_COUNTRY[country]) ||
    SMS_OUTBOUND_DEFAULT_CREDITS_PER_SEGMENT;
}

// GSM 03.38 basic charset (1 septet each). Extension-table chars
// below cost 2 septets (escape + char). Anything else forces UCS-2.
const GSM7_BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./" +
  "0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿" +
  "abcdefghijklmnopqrstuvwxyzäöñüà",
);
const GSM7_EXTENSION = new Set("^{}\\[]~|€\f");

/**
 * SMS segments for a body. GSM-7: 160 septets single, 153/part
 * concatenated, extension chars count 2. Any non-GSM char => UCS-2
 * counted in UTF-16 code units (emoji = 2): 70 single, 67/part.
 * Empty body counts as 1 segment (Twilio bills at least one).
 */
export function countSmsSegments(body: string): number {
  const text = typeof body === "string" ? body : "";
  if (!text) return 1;
  let septets = 0;
  for (const ch of text) {
    if (GSM7_BASIC.has(ch)) septets += 1;
    else if (GSM7_EXTENSION.has(ch)) septets += 2;
    else {
      const units = text.length; // UTF-16 code units
      return units <= 70 ? 1 : Math.ceil(units / 67);
    }
  }
  return septets <= 160 ? 1 : Math.ceil(septets / 153);
}

export type SmsDirection = "in" | "out";

/** Credits due for an SMS, from its body or a segment count.
 * Outbound pricing uses the destination number's country when
 * given; inbound is flat for every country. */
export function smsCreditsFor(
  direction: SmsDirection, bodyOrSegments: string | number,
  destination?: string | null,
): number {
  const segments = typeof bodyOrSegments === "number"
    ? Math.max(1, Math.floor(bodyOrSegments) || 1)
    : countSmsSegments(bodyOrSegments);
  return segments * (direction === "in"
    ? SMS_CREDITS_INBOUND_PER_SEGMENT
    : smsOutboundCreditsPerSegment(destination));
}

/** Charge an SMS, idempotent per MessageSid, never negative. */
export function chargeSms(
  account: BillingAccount,
  input: {
    messageSid: string; direction: SmsDirection; segments: number;
    phoneNumber: string; destination?: string; at?: number;
  },
): { charged: number; balance: number; segments: number } {
  const segments = Math.max(1, Math.floor(input.segments) || 1);
  const id = `sms:${input.messageSid}`;
  if (!input.messageSid || account.entries.some((e) => e.id === id)) {
    return { charged: 0, balance: account.balance, segments };
  }
  const due = smsCreditsFor(input.direction, segments, input.destination);
  const country = input.direction === "out"
    ? destinationCountryFromE164(input.destination) : null;
  const charged = Math.min(account.balance, due);
  if (charged > 0) {
    account.balance -= charged;
    account.entries.unshift({
      id, kind: "usage", credits: -charged,
      packId: input.direction === "in" ? "sms-in" : "sms-out",
      note: `${input.phoneNumber} · ${segments} seg` +
        (country ? ` · ${country}` : ""),
      at: input.at ?? Date.now(),
    });
    account.entries = account.entries.slice(0, 100);
  }
  return { charged, balance: account.balance, segments };
}

/** Refund an outbound SMS whose Twilio send failed. Idempotent
 * per messageSid (the local idempotency id used at charge time). */
export function refundSms(
  account: BillingAccount,
  credits: number,
  input: { messageSid: string; phoneNumber: string; at?: number },
): { refunded: number; balance: number } {
  const amount = Math.max(0, Math.floor(credits) || 0);
  const id = `sms-refund:${input.messageSid}`;
  if (!amount || !input.messageSid ||
      account.entries.some((e) => e.id === id)) {
    return { refunded: 0, balance: account.balance };
  }
  account.balance += amount;
  account.entries.unshift({
    id, kind: "refund", credits: amount, packId: "sms-out",
    note: input.phoneNumber, at: input.at ?? Date.now(),
  });
  account.entries = account.entries.slice(0, 100);
  return { refunded: amount, balance: account.balance };
}

/** Line-type Lookup: 1 credit per number checked (Lee 21/12/2026).
 * Idempotent per campaign+phone: a number is never charged twice. */
export const LINE_TYPE_CREDITS_PER_NUMBER = 1;
export function chargeLineTypeLookups(
  account: BillingAccount,
  input: { campaignId: string; campaignName?: string;
    phones: string[]; at?: number },
): { charged: number; balance: number } {
  const fresh = input.phones.filter((phone) =>
    !account.entries.some((e) =>
      e.id === `line-type:${input.campaignId}:${phone}`));
  const charged = Math.min(account.balance, fresh.length);
  if (charged > 0) {
    account.balance -= charged;
    for (const phone of fresh.slice(0, charged)) {
      account.entries.unshift({
        id: `line-type:${input.campaignId}:${phone}`,
        kind: "usage", credits: -LINE_TYPE_CREDITS_PER_NUMBER,
        packId: "line-type-lookup",
        note: `Line type check ${phone}` +
          (input.campaignName ? ` · campaign ${input.campaignName}` : ""),
        at: input.at ?? Date.now(),
      });
    }
    account.entries = account.entries.slice(0, 500);
  }
  return { charged, balance: account.balance };
}
