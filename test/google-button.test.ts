import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  verifyGoogleAccessToken,
  GOOGLE_TOKENINFO_URL,
  GOOGLE_USERINFO_URL,
} from "../src/google-auth";
import { adminAccess } from "../src/users";

const NOW = 1_800_000_000_000;

function mockGoogle(info: Record<string, unknown>, user: Record<string, unknown>) {
  return async (url: string) => ({
    ok: true,
    json: async () => (url === GOOGLE_TOKENINFO_URL ? info : user),
  });
}

const goodInfo = {
  aud: "client-123",
  sub: "sub-1",
  scope: "openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile",
  exp: NOW / 1000 + 3600,
};
const goodUser = {
  sub: "sub-1",
  email: "breaths.bale@gmail.com",
  email_verified: true,
  name: "Ba Le",
};

test("google button: valid access token yields claims and admin gate passes", async () => {
  const claims = await verifyGoogleAccessToken(
    "tok",
    "client-123",
    mockGoogle(goodInfo, goodUser),
    NOW,
  );
  assert.equal(claims?.email, "breaths.bale@gmail.com");
  assert.equal(claims?.emailVerified, true);
  assert.deepEqual(
    adminAccess({ email: claims!.email }, "breaths.bale@gmail.com", true),
    { ok: true },
  );
  assert.deepEqual(
    adminAccess({ email: "someone@example.com" }, "breaths.bale@gmail.com", true),
    { ok: false, status: 403 },
  );
});

test("google button: wrong audience is rejected", async () => {
  const claims = await verifyGoogleAccessToken(
    "tok",
    "client-123",
    mockGoogle({ ...goodInfo, aud: "other-client" }, goodUser),
    NOW,
  );
  assert.equal(claims, null);
});

test("google button: expired token is rejected", async () => {
  const claims = await verifyGoogleAccessToken(
    "tok",
    "client-123",
    mockGoogle({ ...goodInfo, exp: NOW / 1000 - 10 }, goodUser),
    NOW,
  );
  assert.equal(claims, null);
});

test("google button: unverified email does not pass the login gate", async () => {
  const claims = await verifyGoogleAccessToken(
    "tok",
    "client-123",
    mockGoogle(goodInfo, { ...goodUser, email_verified: false }),
    NOW,
  );
  // Worker requires claims.emailVerified; mirror that gate here.
  assert.equal(Boolean(claims && claims.emailVerified && claims.email), false);
});

test("google button: userinfo is called with bearer and sub must match", async () => {
  let sawUserinfoAuth = "";
  const fetchFn = async (url: string, init?: { headers?: Record<string, string> }) => {
    if (url === GOOGLE_USERINFO_URL) sawUserinfoAuth = init?.headers?.Authorization ?? "";
    return {
      ok: true,
      json: async () => (url === GOOGLE_TOKENINFO_URL ? goodInfo : { ...goodUser, sub: "other" }),
    };
  };
  const claims = await verifyGoogleAccessToken("tok", "client-123", fetchFn, NOW);
  assert.equal(sawUserinfoAuth, "Bearer tok");
  assert.equal(claims, null);
});

test("google button: custom button replaces GIS iframe renderButton", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  assert.match(html, /id="google-signin" class="google-btn"/);
  assert.match(html, />Login</);
  assert.match(html, /class="google-g"/);
  assert.doesNotMatch(html, /id="google-button"/);
  assert.doesNotMatch(js, /renderButton/);
  assert.doesNotMatch(js, /initTokenClient|requestAccessToken/);
  assert.match(html, /id="google-signin" class="google-btn" href="\/auth\/google\/start"/);
  assert.doesNotMatch(html, /id="google-signin"[^>]*disabled/);
  assert.match(css, /\.google-btn\{[^}]*min-height:46px/);
  assert.match(css, /\.google-btn:focus-visible/);
  // Logo size is pinned in markup too, so stale cached CSS cannot blow it up.
  assert.match(html, /class="google-g" width="20" height="20"/);
  assert.match(css, /\.google-g\{[^}]*flex:0 0 20px[^}]*max-width:20px[^}]*max-height:20px/);
  assert.match(html, /styles\.css\?v=/);
  assert.match(html, /app\.js\?v=/);
  // Logged in: Google button hidden, user chip + Sign out shown instead.
  assert.match(html, /id="user-box" hidden/);
  assert.match(html, /id="sign-out"[^>]*>Logout</);
  assert.match(js, /\$\("user-box"\)\.hidden = false;\s*\$\("google-signin"\)\.hidden = true;/);
  assert.match(js, /if \(userToken\) \{ \$\("google-signin"\)\.hidden = true;/);
});
