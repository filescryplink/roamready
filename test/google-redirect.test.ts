import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  buildGoogleAuthUrl,
  googleRedirectUri,
  oauthCookie,
  parseCookies,
} from "../src/google-redirect";

test("google redirect: auth URL uses id_token flow with state+nonce", () => {
  const url = new URL(buildGoogleAuthUrl({
    clientId: "client-123",
    origin: "https://roamready.balvhx.workers.dev",
    state: "state-abc",
    nonce: "nonce-xyz",
  }));
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("client_id"), "client-123");
  assert.equal(url.searchParams.get("redirect_uri"),
    "https://roamready.balvhx.workers.dev/auth/google/callback");
  assert.equal(url.searchParams.get("response_type"), "id_token");
  assert.equal(url.searchParams.get("scope"), "openid email profile");
  assert.equal(url.searchParams.get("prompt"), "select_account");
  assert.equal(url.searchParams.get("state"), "state-abc");
  assert.equal(url.searchParams.get("nonce"), "nonce-xyz");
  assert.equal(googleRedirectUri("https://x.example/"), "https://x.example/auth/google/callback");
});

test("google redirect: state/nonce cookies are HttpOnly Secure Lax", () => {
  const cookie = oauthCookie("roamready_oauth_state", "a b");
  assert.match(cookie, /HttpOnly; Secure; SameSite=Lax/);
  assert.match(cookie, /Path=\/;/);
  assert.deepEqual(parseCookies("a=1; roamready_oauth_state=a%20b"),
    { a: "1", roamready_oauth_state: "a b" });
});

test("google redirect: browser cookie jar sends cookies to callback POST", () => {
  // Simulate RFC 6265 path matching: a cookie is only sent when the
  // request path equals the cookie Path or is under it. The callback
  // POSTs to /api/auth/google/redirect, so Path=/auth/google cookies
  // were stored but never sent — the "session expired" bug.
  const jar = [
    oauthCookie("roamready_oauth_state", "state-abc"),
    oauthCookie("roamready_oauth_nonce", "nonce-xyz"),
  ].map((header) => {
    const [pair, ...attrs] = header.split(";").map((s) => s.trim());
    const path = attrs.find((a) => a.startsWith("Path="))?.slice(5) ?? "/";
    return { pair, path };
  });
  const sentTo = (requestPath: string) => jar
    .filter(({ path }) => requestPath === path ||
      (requestPath.startsWith(path) && (path.endsWith("/") || requestPath[path.length] === "/")))
    .map(({ pair }) => pair).join("; ");
  assert.deepEqual(parseCookies(sentTo("/api/auth/google/redirect")), {
    roamready_oauth_state: "state-abc",
    roamready_oauth_nonce: "nonce-xyz",
  });
  assert.deepEqual(parseCookies(sentTo("/auth/google/callback")), {
    roamready_oauth_state: "state-abc",
    roamready_oauth_nonce: "nonce-xyz",
  });
});

test("google redirect: worker checks state+nonce, callback clears fragment", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  const callback = await readFile("public/auth-callback.js", "utf8");
  assert.match(worker, /url\.pathname === "\/auth\/google\/start"/);
  assert.match(worker, /url\.pathname === "\/api\/auth\/google\/redirect"/);
  assert.match(worker, /timingSafeEqual\(state, expectedState\)/);
  assert.match(worker, /expectedNonce/);
  assert.match(callback, /history\.replaceState\(null, "", "\/auth\/google\/callback"\)/);
  assert.match(callback, /fetch\("\/api\/auth\/google\/redirect"/);
  assert.match(callback, /sessionStorage\.setItem\("roamreadyUserToken"/);
  // Disabled account still blocked (403 from registry auth).
  assert.match(callback, /result\.status === 403/);
});

test("google redirect: session cookie survives blocked sessionStorage", async () => {
  const { sessionCookie, sessionMarkerCookie, clearSessionCookies, SESSION_COOKIE } =
    await import("../src/google-redirect");
  assert.equal(SESSION_COOKIE, "roamready_session");
  assert.match(sessionCookie("a b"), /^roamready_session=a%20b; Path=\/; Max-Age=7200; HttpOnly; Secure; SameSite=Lax$/);
  assert.match(sessionMarkerCookie(), /^roamready_signed_in=1; Path=\/; Max-Age=7200; Secure; SameSite=Lax$/);
  assert.equal(clearSessionCookies().length, 2);
  const worker = await readFile("worker/index.ts", "utf8");
  const app = await readFile("public/app.js", "utf8");
  // Callback POST sets the cookie; bootstrap/API accept it when the
  // Bearer copy is missing or stale; logout clears it server-side.
  assert.match(worker, /headers\.append\("Set-Cookie", sessionCookie\(data\.token\)\)/);
  assert.match(worker, /parseCookies\(request\.headers\.get\("cookie"\)\)\[SESSION_COOKIE\]/);
  assert.match(worker, /verifySessionToken\(await this\.signingKey\(\), cookieToken\)/);
  assert.match(worker, /url\.pathname === "\/api\/auth\/logout"/);
  assert.match(app, /credentials: "same-origin"/);
  assert.match(app, /hasSessionMarker\(\)/);
  // Storage access can throw (blocked site data) and must not crash
  // the dashboard before bootstrap.
  assert.doesNotMatch(app, /(?<!storageGet\(")(?:localStorage|sessionStorage)\.(?:getItem|setItem|removeItem)/);
  assert.doesNotMatch(app, /initGoogleClient/);
});
