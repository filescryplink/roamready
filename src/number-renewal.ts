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
  const cycles = (rec.renewalCyclesCharged ?? 0) + 1;
  const anniversary = renewalAnniversary(rec.at, cycles);
  const chargeAt = anniversary - RENEWAL_CHARGE_DAYS_BEFORE * DAY;
  const warnAt = chargeAt - RENEWAL_WARN_DAYS_BEFORE_CHARGE * DAY;
  let state: RenewalState = "active";
  if (now >= anniversary + RENEWAL_GRACE_DAYS * DAY) state = "release";
  else if (now >= anniversary) state = "grace";
  else if (now >= chargeAt) state = "charge";
  else if (now >= warnAt) state = "warn";
  return { state, anniversary, chargeAt, warnAt };
}
