/**
 * Google Identity Services ID-token verification (server side).
 * Verifies RS256 signature against Google's JWKS, issuer, audience
 * (our OAuth client ID, public) and expiry. No Google password or
 * raw token is ever stored; only sub/email/name claims are kept.
 */

export interface GoogleClaims {
  sub: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

export interface Jwk {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
}

const GOOGLE_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

function fromB64url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function decodeJson(part: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(fromB64url(part))) as Record<
    string,
    unknown
  >;
}

export type JwksFetcher = () => Promise<Jwk[]>;

export async function fetchGoogleJwks(): Promise<Jwk[]> {
  const res = await fetch(GOOGLE_JWKS_URL);
  if (!res.ok) throw new Error("JWKS fetch failed");
  const data = (await res.json()) as { keys: Jwk[] };
  return data.keys;
}

let jwksCache: { keys: Jwk[]; at: number } | null = null;

export async function cachedGoogleJwks(): Promise<Jwk[]> {
  if (jwksCache && Date.now() - jwksCache.at < 60 * 60 * 1000) {
    return jwksCache.keys;
  }
  const keys = await fetchGoogleJwks();
  jwksCache = { keys, at: Date.now() };
  return keys;
}

/**
 * Verify a Google ID token. Returns claims or null (never throws on
 * bad input). `fetchJwks` is injectable for tests with a mock JWKS.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  clientId: string,
  fetchJwks: JwksFetcher = cachedGoogleJwks,
  now = Date.now(),
  expectedNonce?: string,
): Promise<GoogleClaims | null> {
  if (!clientId || typeof idToken !== "string") return null;
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = decodeJson(parts[0]);
    payload = decodeJson(parts[1]);
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") return null;
  if (typeof payload.iss !== "string" || !GOOGLE_ISSUERS.has(payload.iss)) return null;
  if (payload.aud !== clientId) return null;
  if (typeof payload.exp !== "number" || payload.exp * 1000 <= now) return null;
  if (typeof payload.sub !== "string" || !payload.sub) return null;
  if (expectedNonce !== undefined && payload.nonce !== expectedNonce) return null;

  let keys: Jwk[];
  try {
    keys = await fetchJwks();
  } catch {
    return null;
  }
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      fromB64url(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    if (!ok) return null;
  } catch {
    return null;
  }
  return {
    sub: payload.sub,
    email: typeof payload.email === "string" ? payload.email : "",
    name: typeof payload.name === "string" ? payload.name : "",
    emailVerified: payload.email_verified === true || payload.email_verified === "true",
  };
}

/* ---------- OAuth2 access-token verification (custom button flow) ---------- */

export const GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo";
export const GOOGLE_USERINFO_URL =
  "https://openidconnect.googleapis.com/v1/userinfo";

export type GoogleFetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/**
 * Verify a Google OAuth2 access token from the custom sign-in button.
 * 1) tokeninfo: audience must be our client ID and the token unexpired.
 * 2) userinfo: sub/email/name/email_verified claims.
 * The access token itself is never stored. Returns claims or null.
 */
export async function verifyGoogleAccessToken(
  accessToken: string,
  clientId: string,
  fetchFn: GoogleFetch = (url, init) => fetch(url, init),
  now = Date.now(),
): Promise<GoogleClaims | null> {
  if (!clientId || typeof accessToken !== "string" || !accessToken) return null;
  if (accessToken.length > 4096) return null;
  try {
    const infoRes = await fetchFn(GOOGLE_TOKENINFO_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "access_token=" + encodeURIComponent(accessToken),
    });
    if (!infoRes.ok) return null;
    const info = (await infoRes.json()) as Record<string, unknown>;
    const audience = info.aud ?? info.audience ?? info.issued_to;
    if (audience !== clientId) return null;
    const exp = typeof info.exp === "number" ? info.exp : Number(info.exp);
    if (Number.isFinite(exp) && exp > 0) {
      if (exp * 1000 <= now) return null;
    } else {
      const expiresIn = Number(info.expires_in);
      if (!Number.isFinite(expiresIn) || expiresIn <= 0) return null;
    }
    const scope = typeof info.scope === "string" ? info.scope : "";
    if (scope && !/(openid|email|profile)/.test(scope)) return null;

    const userRes = await fetchFn(GOOGLE_USERINFO_URL, {
      headers: { Authorization: "Bearer " + accessToken },
    });
    if (!userRes.ok) return null;
    const user = (await userRes.json()) as Record<string, unknown>;
    if (typeof user.sub !== "string" || !user.sub) return null;
    if (typeof info.sub === "string" && info.sub && info.sub !== user.sub) {
      return null;
    }
    return {
      sub: user.sub,
      email: typeof user.email === "string" ? user.email : "",
      name: typeof user.name === "string" ? user.name : "",
      emailVerified: user.email_verified === true || user.email_verified === "true",
    };
  } catch {
    return null;
  }
}
