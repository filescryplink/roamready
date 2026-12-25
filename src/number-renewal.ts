/* Monthly number renewal charged in credits.
   Twilio auto-renews the number against the admin balance on the
   monthly anniversary; RoamReady charges the owner 1 day before,
   warns 3 days before the charge, retries through a 7-day grace
   period after the anniversary, then releases the number. */
export const RENEWAL_CHARGE_DAYS_BEFORE = 1;
export const RENEWAL_WARN_DAYS_BEFORE_CHARGE = 3;
export const RENEWAL_GRACE_DAYS = 7;
const DAY = 86_400_000;

export interface OwnedNumberRecord {
  phoneNumber: string;
  sid: string;
  credits?: number;
  at: number;
  renewalCyclesCharged?: number;
  renewalStatus?: "active" | "warn" | "grace";
  autoRenew?: boolean;
  lastRenewalChargeAt?: number;
  /** Prepaid term chosen at purchase (1/3/6/12 months). */
  termMonths?: number;
  /** Term charged at each auto-renewal. */
  renewalTermMonths?: number;
  /** Paid-through timestamp: no renewal charge before this. */
  paidThrough?: number;
  lastExtendKey?: string;
  [key: string]: unknown;
}

/** Monthly anniversary (UTC) `cycles` months after purchase. */
export function renewalAnniversary(purchasedAt: number, cycles: number): number {
  const d = new Date(purchasedAt);
  const day = d.getUTCDate();
  const target = new Date(Date.UTC(
    d.getUTCFullYear(), d.getUTCMonth() + cycles, 1,
    d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
  const lastDay = new Date(Date.UTC(
    target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.getTime();
}

export type RenewalState = "active" | "warn" | "charge" | "grace" | "release";

export function renewalState(rec: OwnedNumberRecord, now: number): {
  state: RenewalState; anniversary: number; chargeAt: number; warnAt: number;
} {
  const anniversary = paidThroughFor(rec);
  const chargeAt = anniversary - RENEWAL_CHARGE_DAYS_BEFORE * DAY;
  const warnAt = chargeAt - RENEWAL_WARN_DAYS_BEFORE_CHARGE * DAY;
  let state: RenewalState = "active";
  if (now >= anniversary + RENEWAL_GRACE_DAYS * DAY) state = "release";
  else if (now >= anniversary) state = "grace";
  else if (now >= chargeAt) state = "charge";
  else if (now >= warnAt) state = "warn";
  return { state, anniversary, chargeAt, warnAt };
}

export const NUMBER_TERM_MONTHS = [1, 3, 6, 12] as const;
export function sanitizeTermMonths(raw: unknown): number {
  const n = Math.floor(Number(raw));
  return (NUMBER_TERM_MONTHS as readonly number[]).includes(n) ? n : 1;
}
/** Yearly discount (Lee 20/12/2026): 12-month term pays 10 months,
 * 2 months free (~16.7% off); paidThrough still extends 12 months.
 * 1/3/6-month terms pay full price. */
export const YEARLY_TERM_MONTHS = 12;
export const YEARLY_CHARGED_MONTHS = 10;
export function termChargedMonths(months: number): number {
  const m = sanitizeTermMonths(months);
  return m === YEARLY_TERM_MONTHS ? YEARLY_CHARGED_MONTHS : m;
}
export interface TermPricing {
  months: number;
  chargedMonths: number;
  monthlyCredits: number;
  listCredits: number;
  totalCredits: number;
  savedCredits: number;
  yearlyDiscount: boolean;
}
export function termPricing(monthlyCredits: number, months: number): TermPricing {
  const m = sanitizeTermMonths(months);
  const monthly = Math.max(0, Math.floor(monthlyCredits) || 0);
  const chargedMonths = termChargedMonths(m);
  return {
    months: m,
    chargedMonths,
    monthlyCredits: monthly,
    listCredits: monthly * m,
    totalCredits: monthly * chargedMonths,
    savedCredits: monthly * (m - chargedMonths),
    yearlyDiscount: m === YEARLY_TERM_MONTHS,
  };
}
/** Total credits charged for a prepaid term (yearly: 10 of 12). */
export function termTotalCredits(monthlyCredits: number, months: number): number {
  return termPricing(monthlyCredits, months).totalCredits;
}
export function addMonthsUtc(at: number, months: number): number {
  return renewalAnniversary(at, months);
}
/** Paid-through date, deriving it for legacy monthly records. */
export function paidThroughFor(rec: OwnedNumberRecord): number {
  if (typeof rec.paidThrough === "number" && rec.paidThrough > 0) return rec.paidThrough;
  return renewalAnniversary(rec.at, (rec.renewalCyclesCharged ?? 0) + 1);
}
export function monthsRemaining(rec: OwnedNumberRecord, now: number): number {
  return paidThroughRemaining(rec, now).months;
}
export interface PaidThroughRemaining {
  expired: boolean;
  months: number;
  days: number;
}
/** Calendar-accurate remaining paid term for display: full months
 * plus leftover days (ceil), so 28 days never reads "0 months". */
export function paidThroughRemaining(
  rec: OwnedNumberRecord, now: number,
): PaidThroughRemaining {
  const until = paidThroughFor(rec);
  if (!Number.isFinite(until) || until <= now) {
    return { expired: true, months: 0, days: 0 };
  }
  let months = 0;
  while (months < 120 && addMonthsUtc(now, months + 1) <= until) months += 1;
  const anchor = addMonthsUtc(now, months);
  const days = Math.max(0, Math.ceil((until - anchor) / DAY));
  return { expired: false, months, days };
}
