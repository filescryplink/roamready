/**
 * Polar.sh sandbox billing for RoamReady credit top-ups.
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
  /** Env var holding the Polar product id for this pack. */
  productEnv: string;
}

export const CREDIT_PACKS: CreditPack[] = [
  { id: "credit-10", usd: 10, credits: 1000, productEnv: "POLAR_PRODUCT_CREDIT_10" },
  { id: "credit-25", usd: 25, credits: 2500, productEnv: "POLAR_PRODUCT_CREDIT_25" },
  { id: "credit-50", usd: 50, credits: 5500, productEnv: "POLAR_PRODUCT_CREDIT_50" },
];

export function creditPack(id: unknown): CreditPack | undefined {
  return CREDIT_PACKS.find((p) => p.id === id);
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

export interface BillingAccount {
  balance: number;
  entries: BillingEntry[];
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

function accountFor(accounts: BillingAccounts, sub: string): BillingAccount {
  if (!accounts[sub]) accounts[sub] = { balance: 0, entries: [] };
  return accounts[sub];
}

/** Grant a pack's credits for a paid Polar order. Idempotent. */
export function applyOrderPaid(
  accounts: BillingAccounts,
  input: { sub: string; packId: string; orderId: string; at?: number },
): { applied: boolean; balance: number } {
  const pack = creditPack(input.packId);
  const account = accountFor(accounts, input.sub);
  if (!pack || !input.orderId) return { applied: false, balance: account.balance };
  if (account.entries.some((e) => e.kind === "grant" && e.orderId === input.orderId)) {
    return { applied: false, balance: account.balance };
  }
  account.balance += pack.credits;
  account.entries.unshift({
    id: `grant:${input.orderId}`,
    kind: "grant",
    credits: pack.credits,
    packId: pack.id,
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
  if (!pack || !input.orderId) return { applied: false, balance: account.balance };
  if (account.entries.some((e) => e.kind === "refund" && e.orderId === input.orderId)) {
    return { applied: false, balance: account.balance };
  }
  const delta = -Math.min(account.balance, pack.credits);
  account.balance += delta;
  account.entries.unshift({
    id: `refund:${input.orderId}`,
    kind: "refund",
    credits: delta,
    packId: pack.id,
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
}): Record<string, unknown> {
  return {
    products: [input.productId],
    success_url: input.successUrl,
    customer_email: input.email,
    external_customer_id: input.sub,
    metadata: { user_sub: input.sub, pack_id: input.pack.id },
  };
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
  sub: string; packId: string; orderId: string;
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
  if (!sub || !creditPack(packId) || !orderId) return null;
  return { sub, packId, orderId };
}
