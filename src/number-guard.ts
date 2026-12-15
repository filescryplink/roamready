/* Guards for number purchases paid from the shared admin Twilio
   balance: cap per user, operating reserve, high-price block. */
export const MAX_NUMBERS_PER_USER = 5;
export const TWILIO_RESERVE_USD = 10;
export const MAX_USER_NUMBER_USD = 10;
export const LOW_BALANCE_ALERT_USD = 20;

export type NumberGuardResult =
  | { ok: true }
  | { ok: false; code: string; error: string };

export function guardNumberPurchase(input: {
  isAdmin: boolean;
  ownedCount: number;
  basePriceUsd: number;
  twilioBalanceUsd: number | null;
}): NumberGuardResult {
  if (!input.isAdmin && input.ownedCount >= MAX_NUMBERS_PER_USER) {
    return {
      ok: false, code: "number_cap",
      error: `You already have ${MAX_NUMBERS_PER_USER} numbers. Contact support to add more.`,
    };
  }
  if (!input.isAdmin && input.basePriceUsd > MAX_USER_NUMBER_USD) {
    return {
      ok: false, code: "number_unavailable",
      error: "This number is not available for self-service purchase. Please choose another number.",
    };
  }
  if (input.twilioBalanceUsd === null) {
    return {
      ok: false, code: "number_unavailable",
      error: "Numbers are temporarily unavailable. Please try again later.",
    };
  }
  if (input.twilioBalanceUsd < input.basePriceUsd + TWILIO_RESERVE_USD) {
    return {
      ok: false, code: "number_unavailable",
      error: "Numbers are temporarily unavailable. Please try again later.",
    };
  }
  return { ok: true };
}
