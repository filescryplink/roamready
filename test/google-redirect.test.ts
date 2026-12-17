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
  assert.equal(clearSessionCookies().length, 4);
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

test("callback verifies session then redirects dashboard?login=ok&v=20261214ag", async () => {
  const vm = await import("node:vm");
  const callback = await readFile("public/auth-callback.js", "utf8");
  const run = async (bootstrapSignedIn: boolean) => {
    const calls: Array<{ url: string; init?: any }> = [];
    const redirects: string[] = [];
    const stored = new Map<string, string>();
    const status = { textContent: "" };
    const sandbox: any = {
      URLSearchParams,
      document: { getElementById: () => status },
      location: {
        hash: "#id_token=cred-123&state=state-abc",
        replace: (url: string) => redirects.push(url),
      },
      history: { replaceState: () => {} },
      sessionStorage: { setItem: (k: string, v: string) => stored.set(k, v) },
      setTimeout: (fn: () => void) => { fn(); return 0; },
      fetch: async (url: string, init?: any) => {
        calls.push({ url, init });
        if (url === "/api/auth/google/redirect") {
          return { status: 200, json: async () => ({ ok: true, token: "session-token" }) };
        }
        return {
          status: 200,
          json: async () => ({ ok: true, signedIn: bootstrapSignedIn }),
        };
      },
    };
    vm.runInNewContext(callback, sandbox);
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    return { calls, redirects, stored, status };
  };

  const ok = await run(true);
  assert.deepEqual(ok.calls.map((c) => c.url),
    ["/api/auth/google/redirect", "/api/bootstrap"]);
  assert.equal(ok.calls[1].init.credentials, "same-origin");
  assert.equal(ok.calls[1].init.headers.Authorization, "Bearer session-token");
  assert.equal(ok.stored.get("roamreadyUserToken"), "session-token");
  assert.deepEqual(ok.redirects, ["/dashboard?login=ok&v=20261214ag"]);

  const bad = await run(false);
  assert.match(bad.status.textContent, /session was not saved/);
  assert.deepEqual(bad.redirects, ["/dashboard?login_error=session_not_saved"]);
});

test("dashboard login marker, bfcache refresh, visible boot errors", async () => {
  const app = await readFile("public/app.js", "utf8");
  const html = await readFile("public/dashboard.html", "utf8");
  const boot = await readFile("public/dashboard-boot.js", "utf8");
  const headers = await readFile("public/_headers", "utf8");
  assert.match(app, /get\("login"\) === "ok"/);
  assert.match(app, /loginJustCompleted/);
  assert.match(app, /timeoutMs: 10000/);
  assert.match(app, /addEventListener\("pageshow"[\s\S]*event\.persisted[\s\S]*loadBootstrap\(\)/);
  assert.match(app, /dashboard could not read the saved session/);
  assert.match(html, /dashboard-boot\.js\?v=20261214ag/);
  assert.match(html, /app\.js\?v=20261217capability2/);
  assert.match(html, /styles\.css\?v=20261217searchrow2/);
  assert.match(html, /form-grid number-search-grid/);
  assert.match(html, /panel-head-actions/);
  assert.match(html, /btn-row save-row/);
  assert.match(boot, /Dashboard could not load your session/);
  assert.match(headers, /\/dashboard\n  Cache-Control: no-store/);
  assert.match(headers, /\/auth-callback\.js\n  Cache-Control: no-store/);
});
