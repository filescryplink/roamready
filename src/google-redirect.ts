/** Google OAuth redirect (implicit id_token) helpers.
 * No GIS script and no popup: Login is a plain link to
 * /auth/google/start, which 302s to accounts.google.com. Google
 * returns to /auth/google/callback with the id_token in the URL
 * fragment; the callback page clears the fragment immediately and
 * POSTs the token once to /api/auth/google/redirect, where the
 * Worker checks the HttpOnly state/nonce cookies set at start.
 */

export const GOOGLE_AUTH_ENDPOINT =
  "https://accounts.google.com/o/oauth2/v2/auth";
export const OAUTH_STATE_COOKIE = "roamready_oauth_state";
export const OAUTH_NONCE_COOKIE = "roamready_oauth_nonce";
export const OAUTH_COOKIE_MAX_AGE = 600;
export const SESSION_COOKIE = "roamready_session";
export const SESSION_MARKER_COOKIE = "roamready_signed_in";
export const SESSION_COOKIE_MAX_AGE = 2 * 60 * 60;

export function googleRedirectUri(origin: string): string {
  return `${origin.replace(/\/$/, "")}/auth/google/callback`;
}

export function buildGoogleAuthUrl(args: {
  clientId: string;
  origin: string;
  state: string;
  nonce: string;
}): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set("client_id", args.clientId);
  url.searchParams.set("redirect_uri", googleRedirectUri(args.origin));
  url.searchParams.set("response_type", "id_token");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("prompt", "select_account");
  url.searchParams.set("state", args.state);
  url.searchParams.set("nonce", args.nonce);
  return url.toString();
}

export function oauthCookie(name: string, value: string): string {
  // Path must cover the callback POST at /api/auth/google/redirect.
  // The old Path=/auth/google meant browsers stored the cookies but
  // never sent them to that API route, so every login looked expired.
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${OAUTH_COOKIE_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearOauthCookie(name: string, path = "/"): string {
  return `${name}=; Path=${path}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    try { out[name] = decodeURIComponent(part.slice(eq + 1).trim()); }
    catch { out[name] = part.slice(eq + 1).trim(); }
  }
  return out;
}

/** Primary dashboard session: HttpOnly cookie set by the callback POST.
 * sessionStorage is only a secondary copy for the WebSocket/Bearer
 * path; Brave/site-data settings can silently drop it, which used to
 * bounce a successful Google login straight back to the Login gate. */
export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_COOKIE_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}
export function sessionMarkerCookie(): string {
  // Non-secret UI hint only (homepage Login/Dashboard label).
  return `${SESSION_MARKER_COOKIE}=1; Path=/; Max-Age=${SESSION_COOKIE_MAX_AGE}; Secure; SameSite=Lax`;
}
export function clearSessionCookies(): string[] {
  return [
    `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
    `${SESSION_MARKER_COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`,
    `${OAUTH_STATE_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
    `${OAUTH_NONCE_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
  ];
}

/** Android app sign-in handoff: the app opens
 * /auth/android/start?state=<random>; after the normal Google
 * redirect flow the callback page POSTs with the Android cookies
 * present and the Worker answers with a fixed deep link
 * cv.roamready.app://auth?token=<session>&state=<same>. The app
 * state is tied to the OAuth state in an HttpOnly cookie, lives
 * 10 minutes, and the deep link target is hard-coded — no
 * caller-supplied redirect is ever honoured. */
export const ANDROID_AUTH_STATE_COOKIE = "roamready_android_state";
export const ANDROID_DEEP_LINK = "cv.roamready.app://auth";
export const ANDROID_STATE_RE = /^[A-Za-z0-9_-]{16,128}$/;

export function validAndroidState(raw: unknown): string {
  return typeof raw === "string" && ANDROID_STATE_RE.test(raw) ? raw : "";
}

export function androidDeepLink(token: string, state: string): string {
  return `${ANDROID_DEEP_LINK}?token=${encodeURIComponent(token)}` +
    `&state=${encodeURIComponent(state)}`;
}
