import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("dashboard requires Google sign-in, guests see only login gate", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");

  assert.match(html, /<body class="auth-checking">/);
  assert.match(html, /id="login-gate"/);
  assert.match(html, /id="gate-login"[^>]*class="google-btn"/);
  assert.match(css, /body\.guest>main[^}]*display:none!important/);
  assert.match(css, /body\.guest #login-gate\{display:grid/);

  // Gate follows bootstrap role; signed-in opens dashboard + live WS.
  assert.match(js, /setAuthGate\("guest"\)/);
  assert.match(js, /setAuthGate\("authed"\);\s*connect\(\);/);
  // Login is an always-enabled OAuth redirect link: no GIS, no popup,
  // never disabled waiting for a Google script Brave may block.
  assert.match(html, /id="gate-login" class="google-btn" href="\/auth\/google\/start"/);
  assert.match(html, /id="google-signin" class="google-btn" href="\/auth\/google\/start"/);
  assert.doesNotMatch(html, /id="(gate-login|google-signin)"[^>]*disabled/);
  assert.doesNotMatch(html, /accounts\.google\.com\/gsi\/client/);
  assert.doesNotMatch(js, /initTokenClient|requestAccessToken/);
  assert.doesNotMatch(js, /\$\("google-signin"\)\.click\(\)/);
  assert.equal((js.match(/"loginGateText":/g) || []).length, 10);

  // No dashboard data for guests server-side.
  assert.match(worker, /sessionInvalid: Boolean\(token\), phone: null/);
  assert.match(worker, /if \(path === "\/phone\/state"\) \{\s*if \(!session\)/);
  assert.match(worker, /Sign in with Google to open the dashboard\." \},\s*\{ status: 401 \}/);

  // Live transcript WebSocket requires a valid session subprotocol.
  assert.match(js, /\["roamready-dashboard", token\]/);
  assert.match(js, /if \(!token && !hasSessionMarker\(\)\) return; \/\/ dashboard requires sign-in/);
  assert.match(worker, /sec-websocket-protocol/);
  assert.match(worker, /verifySessionToken\(await this\.signingKey\(\), wsToken\)/);
  assert.match(worker, /"Sign in required", \{ status: 401 \}/);
  assert.match(worker, /"Sec-WebSocket-Protocol": "roamready-dashboard"/);
});

test("app.js init order: section state declared before syncMobileMenu runs", async () => {
  const js = await readFile("public/app.js", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  // Regression: selectPhoneSection() init calls hoisted syncMobileMenu(),
  // which reads settingSection. When its `let` sat later in the file the
  // TDZ ReferenceError killed app.js before loadBootstrap(), so a verified
  // login bounced to "Dashboard could not load your session."
  const decl = js.indexOf("let settingSection =");
  const phoneInit = js.indexOf("selectPhoneSection(phoneSection, false);", decl);
  const boot = js.indexOf("loadBootstrap();", js.indexOf("__roamreadyAppReady"));
  assert.ok(decl > 0 && phoneInit > decl, "settingSection must be declared before phone init");
  assert.ok(boot > phoneInit);
  // Signing key: one shared generation promise, persisted in DO storage.
  assert.match(worker, /signingKeyPromise/);
  assert.match(worker, /storage\.get<string>\("adminSigningKey"\)/);
  assert.match(worker, /storage\.put\("adminSigningKey", key\)/);
  // Invalid presented session clears cookie + marker even without cookie.
  assert.match(worker, /if \(data\.sessionInvalid && !data\.signedIn\)/);
});
