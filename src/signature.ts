import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Twilio request signature validation.
 * Algorithm per Twilio's official security documentation:
 * https://www.twilio.com/docs/usage/security
 * signedString = full URL Twilio requested
 *              + for POST: each parameter name+value, sorted by name
 *                (case-sensitive), concatenated with no delimiters
 * signature    = base64( HMAC-SHA1(authToken, signedString) )
 * compared against the X-Twilio-Signature header.
 */
export function computeTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string> = {},
): string {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", authToken).update(Buffer.from(data, "utf-8")).digest("base64");
}

export function isValidTwilioSignature(
  authToken: string,
  signature: string | undefined,
  url: string,
  params: Record<string, string> = {},
): boolean {
  if (!authToken || !signature) return false;
  const expected = computeTwilioSignature(authToken, url, params);
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
