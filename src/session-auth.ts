/**
 * HMAC session tokens for Google-signed-in dashboard users.
 *
 * Administration is Google-login only (Lee, 2026-12-14): after the
 * Worker verifies a Google ID token server-side, it issues this
 * short-lived (2h) HMAC-SHA256 session token carrying sub/email/name.
 * Admin rights are decided per request by checking the session email
 * against ADMIN_EMAILS — there is no admin password anywhere.
 * The signing key is generated once and kept in DO storage, never
 * exposed; the raw Google token is never stored.
 * Uses Web Crypto only, so the same code runs in Workers and Node 20+.
 */

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const SESSION_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;

async function hmacHex(key: string, data: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(data));
  return b64url(new Uint8Array(sig));
}

export interface SessionClaims {
  sub: string;
  email: string;
  name: string;
  exp: number;
}

export async function signSessionToken(
  signingKey: string,
  claims: Omit<SessionClaims, "exp">,
  now = Date.now(),
): Promise<string> {
  const payload = b64url(
    enc.encode(JSON.stringify({ ...claims, exp: now + SESSION_TOKEN_TTL_MS })),
  );
  const sig = await hmacHex(signingKey, payload);
  return `${payload}.${sig}`;
}

export async function verifySessionToken(
  signingKey: string,
  token: string | null | undefined,
  now = Date.now(),
): Promise<SessionClaims | null> {
  if (!token || typeof token !== "string") return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = await hmacHex(signingKey, payload);
  if (!timingSafeEqual(sig, expected)) return null;
  try {
    const claims = JSON.parse(
      new TextDecoder().decode(fromB64url(payload)),
    ) as SessionClaims;
    if (typeof claims.sub !== "string" || !claims.sub) return null;
    if (typeof claims.email !== "string" || !claims.email) return null;
    if (typeof claims.exp !== "number" || claims.exp <= now) return null;
    return claims;
  } catch {
    return null;
  }
}
