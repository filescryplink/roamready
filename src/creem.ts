/**
 * Creem.io billing for RoamReady credit top-ups (Lee 17/12/2026).
 * Creem is merchant of record; the Worker creates hosted checkouts
 * against one base one-time product with a per-checkout custom_price
 * and grants credits only from the signed checkout.completed webhook.
 * Pure logic, unit-tested; secrets never leave the Worker.
 */

export interface PaymentSettings {
  polar: boolean;
  creem: boolean;
  /** Creem TEST mode: checkouts/charges use test keys, grants
   * tagged creemtest:. Default OFF (production safety). */
  creemTestMode: boolean;
}

/** Exactly ONE active provider (Lee 17/12/2026): choosing Creem
 * in Setting > Payment must hide Polar from user checkout. */
export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  polar: false,
  creem: true,
  creemTestMode: false,
};

export function parsePaymentSettings(raw: unknown): PaymentSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PAYMENT_SETTINGS };
  const r = raw as Record<string, unknown>;
  const polar = r.polar === true;
  const creem = r.creem !== false;
  const creemTestMode = r.creemTestMode === true;
  // Legacy both-on resolves to Creem only.
  if (creem) return { polar: false, creem: true, creemTestMode };
  return { polar, creem: false, creemTestMode };
}

/** Test keys (creem_test_…) hit the test API, live keys production. */
export function creemApiBase(apiKey: string | undefined): string {
  return (apiKey ?? "").startsWith("creem_test_")
    ? "https://test-api.creem.io"
    : "https://api.creem.io";
}

export function creemCheckoutBody(input: {
  productId: string;
  amountUsd: number;
  credits: number;
  packId: string;
  sub: string;
  email: string;
  successUrl: string;
  requestId: string;
}): Record<string, unknown> {
  return {
    product_id: input.productId,
    custom_price: Math.round(input.amountUsd * 100),
    success_url: input.successUrl,
    customer: { email: input.email },
    metadata: {
      user_sub: input.sub,
      pack_id: input.packId,
      credits: String(Math.floor(input.credits)),
    },
    request_id: input.requestId,
  };
}

/** Base product every credit checkout is created against; the real
 * amount is overridden per checkout with custom_price. Creem's
 * billing_type enum value is "onetime" (docs.creem.io). */
export function creemProductBody(): Record<string, unknown> {
  return {
    name: "RoamReady credits",
    description:
      "RoamReady AI voice concierge credits for call minutes and SMS.",
    price: 500,
    currency: "USD",
    billing_type: "onetime",
    // Card-on-file auto top-up: checkout saves the card, later
    // charges go through POST /v1/customers/{id}/charge.
    top_ups_enabled: true,
  };
}

function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(clean) || clean.length % 2) return null;
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Verify a Creem webhook: header creem-signature is the hex
 * HMAC-SHA256 of the raw body keyed with the webhook secret.
 */
export async function verifyCreemWebhook(
  rawBody: string,
  signature: string | undefined,
  secret: string | undefined,
): Promise<boolean> {
  if (!signature || !secret) return false;
  const given = hexToBytes(signature);
  if (!given) return false;
  try {
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const mac = new Uint8Array(await crypto.subtle.sign(
      "HMAC", key, new TextEncoder().encode(rawBody),
    ));
    if (given.length !== mac.length) return false;
    let diff = 0;
    for (let i = 0; i < mac.length; i++) diff |= given[i] ^ mac[i];
    return diff === 0;
  } catch {
    return false;
  }
}

export interface CreemOrderRef {
  sub: string;
  packId: string;
  credits: number;
  orderId: string;
  /** Paid amount in cents from the order object (audit: credits are
   *  derived from this, never trusted from metadata alone). */
  amountCents: number;
  currency: string;
  mode: string;
}

/**
 * Extract sub/pack/credits/order from a Creem webhook payload
 * ({ eventType, object }). Metadata set at checkout creation comes
 * back on the object (or its order/checkout sub-objects). The order
 * id is prefixed "creem:" so it can never collide with a Polar
 * order id in the idempotent grant ledger.
 */
export function creemOrderRef(event: unknown): CreemOrderRef | null {
  if (!event || typeof event !== "object") return null;
  const e = event as Record<string, any>;
  const object = (e.object ?? e.data ?? {}) as Record<string, any>;
  const metadata = (object.metadata ??
    object.order?.metadata ??
    object.checkout?.metadata ??
    {}) as Record<string, unknown>;
  const sub = String(metadata.user_sub ?? "");
  const packId = String(metadata.pack_id ?? "custom") || "custom";
  const credits = Math.floor(Number(metadata.credits) || 0);
  const rawOrderId = String(
    object.order?.id ?? object.order_id ?? object.id ??
    object.checkout?.id ?? object.checkout_id ?? "",
  );
  // amount_paid is what the customer actually paid (after any
  // discount); order.amount is pre-discount. Prefer amount_paid so
  // a discount code can never mint full-price credits.
  const amountCents = Math.floor(Number(
    object.order?.amount_paid ?? object.amount_paid ??
    object.order?.amount ?? object.amount ?? 0) || 0);
  const currency = String(
    object.order?.currency ?? object.currency ?? "").toUpperCase();
  const mode = String(object.mode ?? object.order?.mode ?? "");
  if (!sub || !rawOrderId || !credits) return null;
  return { sub, packId, credits, orderId: `creem:${rawOrderId}`,
    amountCents, currency, mode };
}

export function creemEventType(event: unknown): string {
  if (!event || typeof event !== "object") return "";
  const e = event as Record<string, unknown>;
  return String(e.eventType ?? e.type ?? "");
}

/** Customer id from a Creem webhook event (checkout.completed
 * carries order + customer). Stored for card-on-file charges. */
export function creemCustomerId(event: unknown): string {
  if (!event || typeof event !== "object") return "";
  const e = event as Record<string, any>;
  const o = (e.object ?? e.data ?? {}) as Record<string, any>;
  const id = o.customer?.id ?? o.customer_id ??
    o.order?.customer?.id ?? o.order?.customer_id ??
    o.checkout?.customer?.id ?? o.checkout?.customer_id ?? "";
  return typeof id === "string" ? id.slice(0, 100) : "";
}

/** Card-on-file charge body: POST /v1/customers/{customer_id}/charge
 * (docs.creem.io/api-reference/charge-customer). Amount is pre-tax
 * cents; tax added by Creem. No metadata field exists, so credits
 * are granted directly by order id, idempotent with the webhook. */
export function creemChargeBody(input: {
  productId: string; amountCents: number;
}): Record<string, unknown> {
  return {
    product_id: input.productId,
    currency: "USD",
    amount: Math.round(input.amountCents),
  };
}

/** Human reason for a refused/declined card-on-file charge. */
export function creemChargeError(status: number, code: string): string {
  if (status === 403 || code === "saved_card_charges_unavailable")
    return "Card-on-file charges are not enabled for this store yet — contact support@creem.io to enable auto top-up.";
  if (code === "product_not_top_up_enabled")
    return "Auto top-ups are not switched on for the Creem product yet.";
  if (code === "consent_revoked" || code === "card_unavailable" ||
      code === "card_do_not_retry")
    return "Saved card can no longer be charged. Top up once via Creem checkout to save a new card.";
  if (code === "reattempt_limit")
    return "Too many recent card declines; auto top-up paused by Creem.";
  if (code.startsWith("over_"))
    return "Creem card-on-file limit reached; try again later.";
  if (status === 402)
    return "Saved card was declined. Check your card or top up manually.";
  return `Automatic charge failed (Creem ${status}${code ? " " + code : ""}). Top up manually.`;
}
