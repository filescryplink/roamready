import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { ANDROID_APP_VERSION } from "../src/android-app";
import {
  appendDirectCallHistory,
  buildDirectCallHistoryEntry,
  buildDirectCallErrorTwiml,
  directCallHistoryForUser,
  parseDirectCallHistory,
  buildDirectDialClientTwiml,
  buildDirectOutboundFailedTwiml,
  directCallLogMessage,
  maskDirectPhone,
  normalizeDirectDestination,
  buildDirectDialNumberTwiml,
  buildDirectVoicemailTwiml,
  buildDirectWebUnavailableTwiml,
  decideAndroidToWebRoute,
  decideDirectWebCheck,
  directCallIdentity,
  normalizeDirectPhone,
  parseDirectWebIdentities,
  identityFromClientFrom,
  isDirectCallExcluded,
  parseDirectAppNumbers,
  parseDirectCallConfig,
  validateDirectDestination,
} from "../src/direct-call";
import {
  DIRECT_CALL_CREDITS_PER_MINUTE,
  chargeDirectCallMinutes,
  directCallMinutesForBalance,
  type BillingAccount,
} from "../src/billing";
import {
  androidDeepLink,
  validAndroidState,
} from "../src/google-redirect";
import { proxyCreatePushCredential, proxyVoiceToken } from "../src/twilio-proxy";

test("identity is stable, rr_ + 24 hex, per-user distinct", async () => {
  const a = await directCallIdentity("google-sub-123");
  const b = await directCallIdentity("google-sub-123");
  const c = await directCallIdentity("google-sub-456");
  assert.equal(a, b);
  assert.match(a, /^rr_[0-9a-f]{24}$/);
  assert.notEqual(a, c);
  assert.equal(identityFromClientFrom("client:" + a), a);
  assert.equal(identityFromClientFrom(a), "");
  assert.equal(identityFromClientFrom("client:evil"), "");
  assert.equal(identityFromClientFrom("+14155550100"), "");
});

test("destination validation: E164 ok, emergency/premium/short blocked", () => {
  assert.deepEqual(validateDirectDestination("+1 (415) 555-0100"),
    { ok: true, destination: "+14155550100" });
  assert.equal(validateDirectDestination("+84901234567").ok, true);
  assert.equal(validateDirectDestination("+442071234567").ok, true);
  assert.equal(validateDirectDestination("+919876543210").ok, true);
  // India is +91 + exactly 10 digits; NANP is +1 + exactly 10.
  for (const badLength of ["+91987654321", "+9198765432100",
    "+1415555010", "+141555501000"]) {
    const r = validateDirectDestination(badLength);
    assert.equal(r.ok, false, badLength);
    if (!r.ok) assert.equal(r.code, "invalid_destination");
  }
  for (const bad of ["911", "112", "999", "+1911", "12345", "",
    "4155550100", "+0123", "client:rr_x"]) {
    assert.equal(validateDirectDestination(bad).ok, false, bad);
  }
  for (const premium of ["+19005550100", "+19765550100",
    "+449001234567", "+499001234567", "+611902123456",
    "+33891234567", "+319001234567"]) {
    const r = validateDirectDestination(premium);
    assert.equal(r.ok, false, premium);
    if (!r.ok) assert.equal(r.code, "premium_number");
  }
});

test("destination normalization: VN trunk / 00 / bare 84 -> E164", () => {
  assert.equal(normalizeDirectDestination("0901234567"), "+84901234567");
  assert.equal(normalizeDirectDestination("0976 254 731"), "+84976254731");
  assert.equal(normalizeDirectDestination("84976254731"), "+84976254731");
  assert.equal(normalizeDirectDestination("00849123456789"),
    "+849123456789");
  assert.equal(normalizeDirectDestination("+919876543210"),
    "+919876543210");
  assert.deepEqual(validateDirectDestination("0901234567"),
    { ok: true, destination: "+84901234567" });
  // Non-VN national formats are not guessed.
  assert.equal(validateDirectDestination("4155550100").ok, false);
  assert.equal(validateDirectDestination("09876543210").ok, false);
});

test("refusal + outbound-failed TwiML explain why bilingually", () => {
  const kyc = buildDirectCallErrorTwiml("kyc_required");
  assert.match(kyc, /Identity verification is required/);
  assert.match(kyc, /xác minh danh tính/);
  assert.match(kyc, /<Hangup\/>/);
  const credits = buildDirectCallErrorTwiml("insufficient_credits");
  assert.match(credits, /Không đủ credits/);
  const failed = buildDirectOutboundFailedTwiml("failed");
  assert.match(failed, /destination country may not be enabled/);
  assert.match(failed, /chưa được bật quyền gọi ra/);
  assert.match(failed, /không bị trừ credits/);
  // Twilio ErrorCode distinguishes geo-block from provider block
  // from an invalid destination (India retry, 24/12).
  assert.match(buildDirectOutboundFailedTwiml("failed", "13227"),
    /destination country is not enabled/);
  assert.match(buildDirectOutboundFailedTwiml("failed", "13225"),
    /blocked by the phone provider/);
  assert.match(buildDirectOutboundFailedTwiml("failed", "13225"),
    /liên hệ hỗ trợ/);
  assert.match(buildDirectOutboundFailedTwiml("failed", "13224"),
    /destination number is not valid/);
  assert.match(buildDirectOutboundFailedTwiml("failed", "13247"),
    /caller number cannot be used/);
  assert.match(buildDirectOutboundFailedTwiml("busy"), /đang bận/);
  assert.match(buildDirectOutboundFailedTwiml("no-answer"),
    /không có người nghe máy/);
});

test("diagnostic log masks destination, keeps route/code/status", () => {
  assert.equal(maskDirectPhone("+919876543210"), "+919•••10");
  const msg = directCallLogMessage({
    event: "prepare-ok", route: "hotline-web",
    destination: "+17473468686", callerNumber: "+17822976262",
    webRegistered: true,
  });
  assert.match(msg, /route=hotline-web/);
  assert.match(msg, /webRegistered=true/);
  assert.ok(!msg.includes("7473468686"));
  assert.ok(!msg.includes("7822976262"));
  const status = directCallLogMessage({
    event: "status", route: "outbound",
    destination: "+919876543210", status: "failed",
    errorCode: "13225", seconds: 0, charged: 0,
  });
  assert.match(status, /status=failed errorCode=13225 seconds=0 charged=0/);
  assert.ok(!status.includes("9876543210"));
});

test("excluded hotline/consult never direct; stored map sanitized", () => {
  assert.equal(isDirectCallExcluded("+17473468686"), true);
  assert.equal(isDirectCallExcluded("+19302006868"), true);
  assert.equal(isDirectCallExcluded("+17822976262"), false);
  assert.deepEqual(parseDirectAppNumbers({
    sub1: ["+17822976262", "+17473468686", "junk", "+17822976262"],
    sub2: "nope",
    sub3: [],
  }), { sub1: ["+17822976262"] });
  assert.deepEqual(parseDirectAppNumbers(null), {});
  assert.deepEqual(parseDirectCallConfig({
    twimlAppSid: "AP" + "a".repeat(32),
    pushCredentialSid: "CR" + "b".repeat(32),
  }), {
    twimlAppSid: "AP" + "a".repeat(32),
    pushCredentialSid: "CR" + "b".repeat(32),
  });
  assert.deepEqual(parseDirectCallConfig({ twimlAppSid: "x" }),
    { twimlAppSid: "", pushCredentialSid: "" });
});

test("direct TwiML: Dial Client / Dial Number / voicemail, no AI", () => {
  const client = buildDirectDialClientTwiml({
    identity: "rr_" + "a".repeat(24),
    timeLimitSeconds: 600,
    actionUrl: "https://roamready.cv/twiml/direct-result?dir=in",
    statusCallbackUrl: "https://roamready.cv/twilio/direct-status",
  });
  assert.match(client, /<Dial timeout="25" timeLimit="600"/);
  assert.match(client, /<Client>rr_a{24}<\/Client>/);
  assert.match(client, /statusCallbackEvent="completed"/);
  assert.ok(!client.includes("ConversationRelay"));
  const number = buildDirectDialNumberTwiml({
    destination: "+14155550100",
    callerId: "+17822976262",
    timeLimitSeconds: 60,
    actionUrl: "https://roamready.cv/twiml/direct-result?dir=out",
    statusCallbackUrl: "https://roamready.cv/twilio/direct-status",
  });
  assert.match(number, /callerId="\+17822976262"/);
  assert.match(number, /<Number>\+14155550100<\/Number>/);
  assert.match(number,
    /statusCallbackEvent="initiated ringing answered completed"/);
  const vm = buildDirectVoicemailTwiml({
    recordActionUrl: "https://roamready.cv/twiml/direct-result?dir=in",
  });
  assert.match(vm, /<Record maxLength="60"/);
  assert.ok(!vm.includes("ConversationRelay"));
});

test("metering: provisional 5/10, answered-only, ceil, exactly once", () => {
  assert.deepEqual({ ...DIRECT_CALL_CREDITS_PER_MINUTE },
    { inbound: 5, outbound: 10, web: 5, "app-web": 5 });
  assert.equal(directCallMinutesForBalance(49, "outbound"), 4);
  assert.equal(directCallMinutesForBalance(49, "inbound"), 9);
  const account: BillingAccount = { balance: 100, entries: [] };
  const first = chargeDirectCallMinutes(account, {
    callSid: "CA1", direction: "inbound", answered: true,
    seconds: 61, phoneNumber: "+17822976262",
  });
  assert.equal(first.minutes, 2);
  assert.equal(first.charged, 10);
  assert.equal(account.balance, 90);
  const dup = chargeDirectCallMinutes(account, {
    callSid: "CA1", direction: "inbound", answered: true,
    seconds: 61, phoneNumber: "+17822976262",
  });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.charged, 0);
  assert.equal(account.balance, 90);
  // Same CallSid, other direction is a different charge.
  const out = chargeDirectCallMinutes(account, {
    callSid: "CA1", direction: "outbound", answered: true,
    seconds: 30, phoneNumber: "+14155550100",
  });
  assert.equal(out.charged, 10);
  // Missed / zero-second answered: free.
  for (const [answered, seconds] of [[false, 120], [true, 0]] as const) {
    const r = chargeDirectCallMinutes(account, {
      callSid: "CA" + answered + seconds, direction: "inbound",
      answered, seconds, phoneNumber: "+17822976262",
    });
    assert.equal(r.charged, 0);
    assert.equal(r.minutes, 0);
  }
  // Never negative; shortfall noted.
  const poor: BillingAccount = { balance: 7, entries: [] };
  const r = chargeDirectCallMinutes(poor, {
    callSid: "CA9", direction: "outbound", answered: true,
    seconds: 180, phoneNumber: "+14155550100",
  });
  assert.equal(r.due, 30);
  assert.equal(r.charged, 7);
  assert.equal(r.shortfall, 23);
  assert.equal(poor.balance, 0);
});

test("android handoff state + fixed deep link", () => {
  assert.equal(validAndroidState("abcDEF123-_xyzABC456"), "abcDEF123-_xyzABC456");
  assert.equal(validAndroidState("short"), "");
  assert.equal(validAndroidState("has space in it........"), "");
  assert.equal(validAndroidState(42), "");
  assert.equal(
    androidDeepLink("tok en", "state-1234567890ab"),
    "cv.roamready.app://auth?token=tok%20en&state=state-1234567890ab");
});

test("proxy client: voice-token + push-credential payloads", async () => {
  const env = {
    LLM_PROXY_URL: "https://proxy.example/api/chat",
    LLM_PROXY_SECRET: "shh",
  };
  const calls: Array<{ url: string; body: unknown }> = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    const action = (calls[calls.length - 1].body as { action: string }).action;
    return {
      status: 200,
      json: async () => action === "voice-token"
        ? { ok: true, token: "jwt", identity: "rr_x", expiresAt: 1,
            applicationSid: "APx", pushConfigured: true }
        : { ok: true, pushCredentialSid: "CRx" },
    };
  }) as unknown as typeof fetch;
  const tok = await proxyVoiceToken(env,
    { identity: "rr_x", pushCredentialSid: "CRy" }, fetchFn);
  assert.equal(tok.ok, true);
  assert.deepEqual(calls[0].body, {
    action: "voice-token", identity: "rr_x", pushCredentialSid: "CRy",
  });
  const push = await proxyCreatePushCredential(env,
    { type: "service_account" }, fetchFn);
  assert.equal(push.ok, true);
  if (push.ok) assert.equal(push.value.pushCredentialSid, "CRx");
});

test("browser identity: distinct from Android, stable, same charset", async () => {
  const android = await directCallIdentity("google-sub-123", "android");
  const androidDefault = await directCallIdentity("google-sub-123");
  const web = await directCallIdentity("google-sub-123", "web");
  const webAgain = await directCallIdentity("google-sub-123", "web");
  const otherWeb = await directCallIdentity("google-sub-456", "web");
  assert.equal(android, androidDefault); // shipped APK unchanged
  assert.notEqual(web, android); // browser never rings itself
  assert.equal(web, webAgain);
  assert.notEqual(web, otherWeb);
  assert.match(web, /^rr_[0-9a-f]{24}$/);
  assert.equal(identityFromClientFrom("client:" + web), web);
});

test("browser->app metering: 5/min answered only, exactly once", () => {
  assert.equal(directCallMinutesForBalance(49, "web"), 9);
  assert.equal(directCallMinutesForBalance(4, "web"), 0);
  const account: BillingAccount = { balance: 100, entries: [] };
  const first = chargeDirectCallMinutes(account, {
    callSid: "CAweb1", direction: "web", answered: true,
    seconds: 61, phoneNumber: "+17822976262",
  });
  assert.equal(first.minutes, 2);
  assert.equal(first.charged, 10);
  const dup = chargeDirectCallMinutes(account, {
    callSid: "CAweb1", direction: "web", answered: true,
    seconds: 61, phoneNumber: "+17822976262",
  });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.charged, 0);
  assert.equal(account.balance, 90);
  const missed = chargeDirectCallMinutes(account, {
    callSid: "CAweb2", direction: "web", answered: false,
    seconds: 25, phoneNumber: "+17822976262",
  });
  assert.equal(missed.charged, 0);
});

test("browser->app TwiML: Dial Client with purchased caller ID", () => {
  const xml = buildDirectDialClientTwiml({
    identity: "rr_" + "b".repeat(24),
    callerId: "+17822976262",
    timeLimitSeconds: 600,
    actionUrl: "https://roamready.cv/twiml/direct-result?dir=web",
    statusCallbackUrl: "https://roamready.cv/twilio/direct-status",
  });
  assert.match(xml, /callerId="\+17822976262"/);
  assert.match(xml, /<Client>rr_b{24}<\/Client>/);
  assert.ok(!xml.includes("<Number>"));
  assert.ok(!xml.includes("ConversationRelay"));
});

test("worker guards: web identity only to own app, token device", async () => {
  const worker = await readFile(
    "worker/index.ts", "utf8");
  // Browser branch keyed on the explicit directTarget param.
  assert.match(worker, /params\.directTarget/);
  assert.match(worker, /mode: "web-app"/);
  // Cross-device rejection + selected-number enforcement.
  assert.match(worker, /code: "wrong_device"/);
  assert.match(worker, /webApp !== \(callerDevice === "web"\)/);
  assert.match(worker, /!directAppNumbers\.includes\(requested\)/);
  assert.match(worker, /isDirectCallExcluded\(requested\)/);
  // Web metering pending entry + rate limit + balance timeLimit.
  assert.match(worker, /direction: "web"/);
  assert.match(worker, /direct-web:/);
  assert.match(worker, /directCallMinutesForBalance\(\s*await balanceOf\(ownerSub\), "web"\)/);
  // Token: device through, web identity, no push credential.
  assert.match(worker, /url\.searchParams\.get\("device"\) === "web"/);
  assert.match(worker, /directCallIdentity\(session\.sub, device\)/);
  assert.match(worker, /device === "web"\s*\? "" : config\.pushCredentialSid/);
  // Missed web call hangs up, never voicemail/AI.
  assert.match(worker, /url\.searchParams\.get\("dir"\) === "web"/);
  // CSP + microphone for the Voice JS SDK.
  assert.match(worker, /wss:\/\/voice-js\.roaming\.twilio\.com/);
  assert.match(worker, /microphone=\(self\)/);
});

test("dashboard Direct app subtab/panel + SDK lazy load + i18n", async () => {
  const html = await readFile(
    "public/dashboard.html", "utf8");
  const app = await readFile(
    "public/app.js", "utf8");
  const headers = await readFile(
    "public/_headers", "utf8");
  // Subtab sits after Calls & transcript, before Rule.
  const callsAt = html.indexOf('data-outbound-subtab="calls"');
  const directAt = html.indexOf('data-outbound-subtab="direct"');
  const ruleAt = html.indexOf('data-outbound-subtab="rule"');
  assert.ok(callsAt > 0 && directAt > callsAt && ruleAt > directAt);
  assert.match(html, /id="outbound-subpanel-direct"/);
  assert.match(html, /id="direct-web-number"/);
  assert.match(html, /id="direct-web-call"/);
  assert.match(html, /id="direct-web-mute"/);
  assert.match(html, /id="direct-web-hangup"/);
  assert.match(html, /id="direct-web-timer"/);
  // Reload persistence: direct is a known subtab, restored like others.
  assert.match(app,
    /OUTBOUND_SUBTABS = \["setup", "campaigns", "calls", "direct", "rule"\]/);
  assert.match(app, /roamreadyOutboundSubTab/);
  // Lazy SDK + connect params + mic + token refresh + double guard.
  assert.match(app, /\/vendor\/twilio-voice-2\.19\.2\.min\.js/);
  assert.match(app, /directTarget: "app", callerNumber: number/);
  assert.match(app, /getUserMedia/);
  assert.match(app, /tokenWillExpire/);
  assert.match(app, /device=web/);
  // en + vi strings present.
  assert.match(app, /"directWebCall": "Call app"/);
  assert.match(app, /"directWebCall": "Gọi app"/);
  assert.match(app, /5 credits\/minute/);
  assert.match(app, /5 credits\/phút/);
  assert.match(headers, /microphone=\(self\)/);
  assert.match(headers, /voice-js\.roaming\.twilio\.com/);
});


test("web-check decision: own/admin/other/off/excluded/not-found", () => {
  const base = {
    phoneNumber: "+17822976262", found: true, directApp: true,
    mine: true, callerIsAdmin: false, callerCreditsOk: true,
  };
  assert.deepEqual(decideDirectWebCheck(base),
    { canCall: true, reason: "ok", canEnable: false });
  // Admin calling a user's app (support/test) is allowed.
  assert.equal(decideDirectWebCheck({
    ...base, mine: false, callerIsAdmin: true }).canCall, true);
  // Regular user calling another user's app is blocked.
  assert.deepEqual(decideDirectWebCheck({ ...base, mine: false }),
    { canCall: false, reason: "not_your_number", canEnable: false });
  // Own number off: can enable in-panel. Other's off: admin
  // cannot enable for them, owner must turn it on.
  assert.deepEqual(decideDirectWebCheck({ ...base, directApp: false }),
    { canCall: false, reason: "direct_app_off", canEnable: true });
  assert.deepEqual(decideDirectWebCheck({
    ...base, directApp: false, mine: false, callerIsAdmin: true }),
    { canCall: false, reason: "direct_app_off", canEnable: false });
  assert.equal(decideDirectWebCheck({
    ...base, found: false }).reason, "not_found");
  assert.equal(decideDirectWebCheck({
    ...base, phoneNumber: "+17473468686" }).reason, "excluded_number");
  assert.equal(decideDirectWebCheck({
    ...base, phoneNumber: "+19302006868" }).reason, "excluded_number");
  assert.equal(decideDirectWebCheck({
    ...base, phoneNumber: "6262" }).reason, "invalid_number");
  assert.equal(decideDirectWebCheck({
    ...base, callerCreditsOk: false }).reason, "insufficient_credits");
  assert.equal(decideDirectWebCheck({
    ...base, callerGuardCode: "kyc_required" }).reason, "kyc_required");
  assert.equal(normalizeDirectPhone("+1 (782) 297-6262"),
    "+17822976262");
  assert.equal(normalizeDirectPhone("0017822976262"), "+17822976262");
  assert.equal(normalizeDirectPhone("7822976262"), "");
});

test("web identity registry: parse, prune expired, strict identity", () => {
  const id = "rr_" + "a".repeat(24);
  const parsed = parseDirectWebIdentities({
    [id]: { sub: "admin-sub", isAdmin: true, expiresAt: 2000 },
    ["rr_" + "b".repeat(24)]: { sub: "old", isAdmin: true, expiresAt: 500 },
    evil: { sub: "x", isAdmin: true, expiresAt: 9999 },
    ["rr_" + "c".repeat(24)]: { sub: "", isAdmin: true, expiresAt: 9999 },
  }, 1000);
  assert.deepEqual(parsed, {
    [id]: { sub: "admin-sub", isAdmin: true, expiresAt: 2000 },
  });
  assert.deepEqual(parseDirectWebIdentities(null, 0), {});
});

test("worker web-check + admin-to-user guards, no owner leak", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(worker, /\/api\/direct-call\/web-check/);
  assert.match(worker, /path === "\/direct-call\/web-check"/);
  assert.match(worker, /direct-web-check:/);
  // Registry written at mint, admin requires registry + email.
  assert.match(worker, /directWebIdentities/);
  assert.match(worker, /callerRegistryAdmin && ownerIsAdmin/);
  // Forged params never read by the front door / registry.
  assert.ok(!worker.includes("params.isAdmin"));
  assert.ok(!worker.includes("params.targetIdentity"));
  assert.ok(!worker.includes("body.isAdmin"));
  assert.ok(!worker.includes("body.targetIdentity"));
  // Target identity derived from resolved owner server-side.
  assert.match(worker, /directResolveNumber\(requested\)/);
  assert.match(worker, /directCallIdentity\(targetSub, "android"\)/);
  assert.match(worker, /!mine && !callerIsAdmin/);
  // Metering pending entry charges the browser caller sub.
  assert.match(worker,
    /pendingWeb\[callSid\] = \{\s*sub: ownerSub, direction: "web"/);
  // Web token allowed for admin with no own Direct number.
  assert.match(worker, /device === "web" && isAdmin/);
  assert.match(worker, /directAppNumbers\.length && device !== "web"/);
});

test("dashboard Direct app: typeable input, preflight, enable", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const app = await readFile("public/app.js", "utf8");
  assert.match(html,
    /<input id="direct-web-number" type="tel"[^>]*placeholder="\+17822976262"[^>]*list="direct-web-suggestions"/);
  assert.match(html, /<datalist id="direct-web-suggestions">/);
  assert.match(html, /id="direct-web-enable"/);
  assert.ok(!html.includes('<select id="direct-web-number"'));
  // Input never disabled for empty own-numbers; only mid-call.
  assert.match(app, /input\.disabled = Boolean\(directWeb\.call\)/);
  assert.match(app, /\/api\/direct-call\/web-check/);
  assert.match(app, /directWebSchedulePreflight/);
  assert.match(app, /addEventListener\("blur"/);
  assert.match(app, /\/api\/direct-call\/settings/);
  assert.match(app, /directApp: true/);
  assert.match(app, /"directWebOffOther":/);
  assert.match(app, /"directWebEnable": "Bật Direct app"/);
  assert.match(app, /20261224directweb5|directWebEnter/);
  assert.match(html, /20261224directweb5/);
});

test("android->web route: hotline/own web, consult blocked, other PSTN", () => {
  const base = {
    destination: "+14155550100", callerSub: "user-1",
    destinationOwnerSub: "", destinationAdminOwned: false,
    callerIsAdmin: false,
  };
  // Hotline 8686 -> admin web, whoever the Android caller is.
  assert.equal(decideAndroidToWebRoute({
    ...base, destination: "+17473468686" }), "hotline-web");
  assert.equal(decideAndroidToWebRoute({
    ...base, destination: "+17473468686", callerIsAdmin: true }),
    "hotline-web");
  // Own purchased number -> own web (incl. calling itself).
  assert.equal(decideAndroidToWebRoute({
    ...base, destination: "+17822976262",
    destinationOwnerSub: "user-1" }), "own-web");
  // Admin's own admin-owned number -> own web.
  assert.equal(decideAndroidToWebRoute({
    ...base, destination: "+14155550199",
    destinationAdminOwned: true, callerIsAdmin: true }), "own-web");
  // Consult stays excluded even for admin.
  assert.equal(decideAndroidToWebRoute({
    ...base, destination: "+19302006868", callerIsAdmin: true }),
    "blocked-consult");
  // Another user's number / external: PSTN/AI unchanged.
  assert.equal(decideAndroidToWebRoute({
    ...base, destination: "+17822976262",
    destinationOwnerSub: "user-2" }), "pstn");
  assert.equal(decideAndroidToWebRoute({
    ...base, destination: "+14155550199",
    destinationAdminOwned: true }), "pstn");
  assert.equal(decideAndroidToWebRoute(base), "pstn");
  // Unanswered app->web: bilingual notice, hangup, no AI/vm.
  const xml = buildDirectWebUnavailableTwiml();
  assert.match(xml, /web app is not open or did not answer/);
  assert.match(xml, /Web app chưa mở hoặc không nghe máy/);
  assert.match(xml, /<Hangup\/>/);
  assert.ok(!xml.includes("ConversationRelay"));
  assert.ok(!xml.includes("<Record"));
});

test("app->web metering: 5/min answered only, exactly once", () => {
  assert.equal(directCallMinutesForBalance(49, "app-web"), 9);
  assert.equal(directCallMinutesForBalance(4, "app-web"), 0);
  const account: BillingAccount = { balance: 100, entries: [] };
  const first = chargeDirectCallMinutes(account, {
    callSid: "CAappweb1", direction: "app-web", answered: true,
    seconds: 61, phoneNumber: "+17473468686",
  });
  assert.equal(first.minutes, 2);
  assert.equal(first.charged, 10);
  const dup = chargeDirectCallMinutes(account, {
    callSid: "CAappweb1", direction: "app-web", answered: true,
    seconds: 61, phoneNumber: "+17473468686",
  });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.charged, 0);
  assert.equal(account.balance, 90);
  for (const [status, seconds] of [
    ["no-answer", 25], ["busy", 5], ["failed", 0],
  ] as const) {
    const r = chargeDirectCallMinutes(account, {
      callSid: "CAappweb-" + status, direction: "app-web",
      answered: false, seconds, phoneNumber: "+17473468686",
    });
    assert.equal(r.charged, 0, status);
  }
});

test("worker app->web guards: server-resolved web identity", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(worker, /decideAndroidToWebRoute\(/);
  assert.match(worker, /route === "hotline-web"/);
  assert.match(worker, /route === "own-web"/);
  assert.match(worker, /route === "blocked-consult"/);
  // Target web identity derived server-side; forged params unread.
  assert.match(worker,
    /webIdentity: await directCallIdentity\(webTargetSub, "web"\)/);
  assert.ok(!worker.includes("params.webIdentity"));
  assert.ok(!worker.includes("body.webIdentity"));
  assert.ok(!worker.includes("params.targetIdentity"));
  assert.ok(!worker.includes("body.targetIdentity"));
  // Admin target prefers live web registry, else admin account.
  assert.match(worker, /liveAdmins/);
  assert.match(worker, /listForAdmin\(this\.env\.ADMIN_EMAILS/);
  // Dial Client to browser with purchased caller ID, dir=appweb.
  assert.match(worker, /direct-result\?dir=appweb/);
  assert.match(worker, /buildDirectWebUnavailableTwiml\(\)/);
  // Metering pending entry charges Android caller, app-web rate.
  assert.match(worker, /direction: rateDirection/);
  assert.match(worker, /toWeb \? "app-web" as const/);
  assert.match(worker, /entry\.direction === "app-web"/);
  // Shared anti-spam budget + guard/KYC path unchanged.
  assert.match(worker, /direct-out:" \+ ownerSub, 20/);
});

test("dashboard Direct app: receive register, banner, preflight fix", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const app = await readFile("public/app.js", "utf8");
  assert.match(html, /id="direct-web-incoming"/);
  assert.match(html, /id="direct-web-answer"/);
  assert.match(html, /id="direct-web-reject"/);
  assert.match(html, /id="direct-web-receive-status"/);
  assert.match(html, /20261224directweb5/);
  // Device registers on tab open, incoming banner, busy reject.
  assert.match(app, /ensureDirectWebDevice\(\)/);
  assert.match(app, /device\.on\("incoming", directWebOnIncoming\)/);
  assert.match(app, /directWebAnswerIncoming/);
  assert.match(app, /directWebRejectIncoming/);
  assert.match(app, /directWeb\.call \|\| directWeb\.incomingCall/);
  assert.match(app, /call\.accept\(\)/);
  assert.match(app, /teardownDirectWebDevice\(false\)/);
  assert.match(app, /teardownDirectWebDevice\(true\)/);
  assert.match(app, /tokenWillExpire/);
  // Mic only on Answer/Call click, never on register/incoming.
  const incomingFn = app.slice(app.indexOf("function directWebOnIncoming"),
    app.indexOf("async function directWebAnswerIncoming"));
  assert.ok(!incomingFn.includes("getUserMedia"));
  assert.ok(!incomingFn.includes("Notification"));
  // Preflight: timeout + checking cleared before final status.
  assert.match(app, /web-check"[\s\S]{0,160}timeoutMs: 10000/);
  assert.match(app, /directWeb\.checking = false;\s*\n\s*if \(status === 401\)/);
  assert.match(app, /directWebCheckTimeout/);
  assert.match(app, /"directWebAnswer": "Nghe máy"/);
  assert.match(app, /"directWebReceiveReady":/);
});

test("regression: registered Device can call out, receive, refresh token", async () => {
  // 24/12 both-directions failure: tab-open registration left the
  // Device Registered, then Call app called register() again and
  // the SDK threw InvalidStateError before connect(). Fake Device
  // mirrors the real SDK state rules.
  const app = await readFile("public/app.js", "utf8");
  const slice = app.slice(app.indexOf("let directWeb = {"),
    app.indexOf("function initDirectWebPanel()"));
  class FakeCall {
    handlers: Record<string, Array<(...a: unknown[]) => void>> = {};
    parameters: Record<string, string> = {};
    on(ev: string, fn: (...a: unknown[]) => void) {
      (this.handlers[ev] ??= []).push(fn); return this;
    }
    emit(ev: string, ...a: unknown[]) {
      for (const fn of this.handlers[ev] ?? []) fn(...a);
    }
    disconnect() { this.emit("disconnect"); }
    reject() { this.emit("reject"); }
    accept() { this.emit("accept"); }
    mute() { /* noop */ }
  }
  class FakeDevice {
    static instances: FakeDevice[] = [];
    state = "unregistered";
    token: string;
    registerCalls = 0;
    updateTokenCalls = 0;
    connectCalls = 0;
    connectShouldFail = false;
    lastCall: FakeCall | null = null;
    handlers: Record<string, Array<(...a: unknown[]) => void>> = {};
    constructor(token: string) {
      this.token = token;
      FakeDevice.instances.push(this);
    }
    on(ev: string, fn: (...a: unknown[]) => void) {
      (this.handlers[ev] ??= []).push(fn); return this;
    }
    once(ev: string, fn: (...a: unknown[]) => void) {
      const wrap = (...a: unknown[]) => {
        this.handlers[ev] = (this.handlers[ev] ?? [])
          .filter((f) => f !== wrap);
        fn(...a);
      };
      return this.on(ev, wrap);
    }
    emit(ev: string, ...a: unknown[]) {
      for (const fn of [...(this.handlers[ev] ?? [])]) fn(...a);
    }
    async register() {
      this.registerCalls += 1;
      if (this.state !== "unregistered") {
        const e = new Error("Attempt to register when device is " +
          "in state \"" + this.state + "\"") as Error & { name: string };
        e.name = "InvalidStateError";
        throw e;
      }
      this.state = "registered";
      this.emit("registered");
    }
    async unregister() {
      if (this.state !== "registered") throw new Error("state");
      this.state = "unregistered";
      this.emit("unregistered");
    }
    updateToken(token: string) {
      this.updateTokenCalls += 1;
      this.token = token;
    }
    async connect() {
      this.connectCalls += 1;
      if (this.connectShouldFail) {
        throw Object.assign(new Error("Connection error"),
          { code: 31005, name: "ConnectionError" });
      }
      this.lastCall = new FakeCall();
      return this.lastCall;
    }
    destroy() { this.state = "destroyed"; }
  }
  const els: Record<string, Record<string, unknown>> = {};
  const el = (id: string) => (els[id] ??= {
    value: id === "direct-web-number" ? "+17822976262" : "",
    textContent: "", disabled: false, hidden: false,
    replaceChildren() { /* noop */ },
  });
  let tokenSeq = 0;
  const sandbox: Record<string, unknown> = {
    console: { error() { /* captured via status */ }, log() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
    userToken: "session",
    t: (key: string) => key + " {number} {code}",
    $: (id: string) => el(id),
    document: { title: "RoamReady", createElement: () => ({}) },
    navigator: {
      mediaDevices: {
        getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }),
      },
      vibrate() { /* noop */ },
    },
    window: { Twilio: { Device: FakeDevice } },
    api: async (path: string) => path.includes("/token")
      ? { status: 200, data: { ok: true, token: "tok" + (++tokenSeq),
          expiresAt: Date.now() + 3600_000,
          directAppNumbers: [], numbers: [] } }
      : { status: 200, data: { ok: true, canCall: true,
          directApp: true, mine: false, canEnable: false,
          reason: "ok", phoneNumber: "+17822976262" } },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(slice +
    ";globalThis.__dw = { ensureDirectWebDevice, directWebCallApp," +
    " directWebRejectIncoming, directWeb };", sandbox);
  const dw = sandbox.__dw as {
    ensureDirectWebDevice: () => Promise<boolean>;
    directWebCallApp: () => Promise<void>;
    directWebRejectIncoming: () => void;
    directWeb: { panelActive: boolean; registered: boolean;
      call: unknown; incomingCall: unknown };
  };
  dw.directWeb.panelActive = true;
  // Tab open: registers once.
  assert.equal(await dw.ensureDirectWebDevice(), true);
  const device = FakeDevice.instances[0];
  assert.equal(device.registerCalls, 1);
  assert.equal(dw.directWeb.registered, true);
  // Call click / Refresh ensure again: must NOT re-register.
  assert.equal(await dw.ensureDirectWebDevice(), true);
  assert.equal(device.registerCalls, 1);
  // Outbound web -> app connects on the same Device.
  await dw.directWebCallApp();
  assert.equal(device.connectCalls, 1);
  assert.ok(dw.directWeb.call);
  device.lastCall?.emit("accept");
  device.lastCall?.emit("disconnect");
  assert.equal(dw.directWeb.call, null);
  assert.equal(dw.directWeb.registered, true);
  // Incoming app -> web after outbound: banner state set.
  const incoming = new FakeCall();
  incoming.parameters = { From: "+17822976262" };
  device.emit("incoming", incoming);
  assert.equal(dw.directWeb.incomingCall, incoming);
  dw.directWebRejectIncoming();
  assert.equal(dw.directWeb.incomingCall, null);
  // Token refresh mid-registration: updateToken, stays registered.
  device.emit("tokenWillExpire");
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(device.updateTokenCalls >= 1);
  assert.equal(device.state, "registered");
  assert.equal(await dw.ensureDirectWebDevice(), true);
  assert.equal(device.registerCalls, 1);
  // Connect failure surfaces the Twilio error code, stays Ready.
  device.connectShouldFail = true;
  await dw.directWebCallApp();
  assert.match(String(el("direct-web-status").textContent), /31005/);
  assert.equal(dw.directWeb.registered, true);
});

test("regression: Call click is never dead (blur race, Calling, timeout)", async () => {
  // 24/12 dead click: clicking Call app blurred the number
  // input first; the blur handler re-preflighted and its render
  // disabled the Call button between mousedown and mouseup, so
  // the click event never fired and nothing visibly happened.
  const app = await readFile("public/app.js", "utf8");
  const slice = app.slice(app.indexOf("let directWeb = {"),
    app.indexOf("function initOutboundCall()"));
  class FakeCall2 {
    handlers: Record<string, Array<(...a: unknown[]) => void>> = {};
    parameters: Record<string, string> = {};
    disconnected = false;
    on(ev: string, fn: (...a: unknown[]) => void) {
      (this.handlers[ev] ??= []).push(fn); return this;
    }
    emit(ev: string, ...a: unknown[]) {
      for (const fn of this.handlers[ev] ?? []) fn(...a);
    }
    disconnect() { this.disconnected = true; this.emit("disconnect"); }
    reject() { this.emit("reject"); }
    accept() { this.emit("accept"); }
    mute() { /* noop */ }
  }
  class FakeDevice2 {
    static instances: FakeDevice2[] = [];
    state = "unregistered";
    token: string;
    connectCalls = 0;
    connectDelayMs = 0;
    lastParams: unknown = null;
    lastCall: FakeCall2 | null = null;
    handlers: Record<string, Array<(...a: unknown[]) => void>> = {};
    constructor(token: string) {
      this.token = token;
      FakeDevice2.instances.push(this);
    }
    on(ev: string, fn: (...a: unknown[]) => void) {
      (this.handlers[ev] ??= []).push(fn); return this;
    }
    once(ev: string, fn: (...a: unknown[]) => void) {
      const wrap = (...a: unknown[]) => {
        this.handlers[ev] = (this.handlers[ev] ?? [])
          .filter((f) => f !== wrap);
        fn(...a);
      };
      return this.on(ev, wrap);
    }
    emit(ev: string, ...a: unknown[]) {
      for (const fn of [...(this.handlers[ev] ?? [])]) fn(...a);
    }
    async register() {
      if (this.state !== "unregistered") throw new Error("state");
      this.state = "registered";
      this.emit("registered");
    }
    async unregister() {
      if (this.state !== "registered") throw new Error("state");
      this.state = "unregistered";
      this.emit("unregistered");
    }
    updateToken(token: string) { this.token = token; }
    async connect(opts: { params: Record<string, string> }) {
      this.connectCalls += 1;
      this.lastParams = opts.params;
      if (this.connectDelayMs) {
        await new Promise((r) => setTimeout(r, this.connectDelayMs));
      }
      this.lastCall = new FakeCall2();
      return this.lastCall;
    }
    destroy() { this.state = "destroyed"; }
  }
  type El = {
    value: string; textContent: string; disabled: boolean;
    hidden: boolean; replaceChildren: () => void;
    handlers: Record<string, Array<() => unknown>>;
    addEventListener: (ev: string, fn: () => unknown) => void;
  };
  const els: Record<string, El> = {};
  const el = (id: string): El => (els[id] ??= {
    value: id === "direct-web-number" ? "+17822976262" : "",
    textContent: "", disabled: false, hidden: false,
    replaceChildren() { /* noop */ },
    handlers: {},
    addEventListener(ev, fn) { (this.handlers[ev] ??= []).push(fn); },
  });
  let webChecks = 0;
  let checkGate: Promise<void> | null = null;
  const sandbox: Record<string, unknown> = {
    console: { error() { /* captured via status */ }, log() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
    userToken: "session",
    t: (key: string) => key + " {number} {code}",
    $: (id: string) => el(id),
    document: { title: "RoamReady", createElement: () => ({}) },
    navigator: {
      mediaDevices: {
        getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }),
      },
      vibrate() { /* noop */ },
    },
    window: { Twilio: { Device: FakeDevice2 } },
    api: async (path: string) => {
      if (path.includes("/token")) {
        return { status: 200, data: { ok: true, token: "tok",
          expiresAt: Date.now() + 3600_000,
          directAppNumbers: [], numbers: [] } };
      }
      webChecks += 1;
      if (checkGate) await checkGate;
      return { status: 200, data: { ok: true, canCall: true,
        directApp: true, mine: false, canEnable: false,
        reason: "ok", phoneNumber: "+17822976262" } };
    },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(slice +
    ";globalThis.__dw2 = { initDirectWebPanel, directWeb };",
    sandbox);
  const dw = sandbox.__dw2 as {
    initDirectWebPanel: () => void;
    directWeb: { calling: boolean; call: unknown;
      callTimeoutMs: number; registered: boolean };
  };
  const settle = () => new Promise((r) => setTimeout(r, 30));
  dw.initDirectWebPanel();
  await settle();
  const device = FakeDevice2.instances[0];
  assert.equal(dw.directWeb.registered, true);
  assert.match(el("direct-web-status").textContent, /directWebReady/);
  assert.equal(el("direct-web-call").disabled, false);
  // Blur (mousedown on Call) must NOT re-preflight or disable
  // the button mid-click when the check is already complete.
  const checksBeforeBlur = webChecks;
  for (const fn of el("direct-web-number").handlers.blur ?? []) fn();
  assert.equal(webChecks, checksBeforeBlur);
  assert.equal(el("direct-web-call").disabled, false);
  // Click: "Calling…" synchronously, Call disabled, Hang up
  // enabled, before the preflight resolves. Double click is
  // still exactly one connect with the right params.
  let releaseCheck!: () => void;
  checkGate = new Promise<void>((r) => { releaseCheck = r; });
  const clickHandlers = el("direct-web-call").handlers.click ?? [];
  assert.equal(clickHandlers.length, 1);
  const firstClick = clickHandlers[0]() as Promise<void>;
  assert.match(el("direct-web-status").textContent, /directWebCalling/);
  assert.equal(el("direct-web-call").disabled, true);
  assert.equal(el("direct-web-hangup").disabled, false);
  void (clickHandlers[0]() as Promise<void>);
  releaseCheck();
  checkGate = null;
  await firstClick;
  await settle();
  assert.equal(device.connectCalls, 1);
  assert.equal(JSON.stringify(device.lastParams),
    JSON.stringify({ directTarget: "app",
      callerNumber: "+17822976262" }));
  device.lastCall?.emit("ringing");
  assert.match(el("direct-web-status").textContent, /directWebRinging/);
  device.lastCall?.emit("accept");
  assert.match(el("direct-web-status").textContent, /directWebConnected/);
  device.lastCall?.emit("disconnect");
  assert.equal(dw.directWeb.call, null);
  assert.equal(dw.directWeb.calling, false);
  // Hanging connect(): timeout surfaces an error code, panel
  // returns to Ready, and the late call is disconnected.
  dw.directWeb.callTimeoutMs = 40;
  device.connectDelayMs = 120;
  await (clickHandlers[0]() as Promise<void>);
  assert.match(el("direct-web-status").textContent, /connect_timeout/);
  assert.equal(dw.directWeb.calling, false);
  assert.equal(el("direct-web-call").disabled, false);
  await new Promise((r) => setTimeout(r, 160));
  assert.equal(device.lastCall?.disconnected, true);
});

test("android app version manifest: exact contract, public route", async () => {
  assert.deepEqual({ ...ANDROID_APP_VERSION }, {
    ok: true,
    versionCode: 7,
    versionName: "0.2.4",
    apkUrl:
      "https://drive.google.com/uc?id=17zAoArCKUIPp3oXN3lv73t5EEKtI042T&export=download",
    notes: "Sidebar trái, lịch sử gọi, cập nhật ngay trong app, nhật ký lỗi.",
    updatedAt: "2026-12-24",
  });
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(worker,
    /request\.method === "GET" && url\.pathname === "\/api\/app\/version"/);
  assert.match(worker, /jsonResponse\(\{ \.\.\.ANDROID_APP_VERSION \}\)/);
  // Public: the version route must not forward a session/token.
  const at = worker.indexOf('"/api/app/version"');
  const route = worker.slice(at, worker.indexOf('"/api/direct-call/token"', at));
  assert.ok(!route.includes("token"));
  assert.ok(!route.includes("forward("));
});

test("history entry: peer/own per direction, charged=0 kept, at", () => {
  // Inbound pending: phoneNumber = called (own) number,
  // callerNumber = PSTN caller (peer).
  assert.deepEqual(buildDirectCallHistoryEntry({
    callSid: "CAin1", direction: "inbound",
    phoneNumber: "+17822976262", callerNumber: "+14155550100",
    startedAt: 1000, status: "no-answer", seconds: 25, charged: 0,
  }), {
    id: "inbound:CAin1", direction: "inbound",
    peerNumber: "+14155550100", ownNumber: "+17822976262",
    status: "no-answer", seconds: 25, charged: 0, at: 1000,
  });
  // Outbound / app-web pending: phoneNumber = destination
  // (peer), callerNumber = purchased caller ID (own).
  for (const direction of ["outbound", "app-web"] as const) {
    const e = buildDirectCallHistoryEntry({
      callSid: "CAout1", direction,
      phoneNumber: "+84901234567", callerNumber: "+17822976262",
      startedAt: 2000, status: "completed", seconds: 61, charged: 10,
    });
    assert.equal(e.peerNumber, "+84901234567", direction);
    assert.equal(e.ownNumber, "+17822976262", direction);
    assert.equal(e.id, direction + ":CAout1");
    assert.equal(e.at, 2000);
  }
  // Web pending: phoneNumber = callerNumber = target number.
  const web = buildDirectCallHistoryEntry({
    callSid: "CAweb9", direction: "web",
    phoneNumber: "+17822976262", callerNumber: "+17822976262",
    status: "busy", seconds: 0, charged: 0, now: 3000,
  });
  assert.equal(web.peerNumber, "+17822976262");
  assert.equal(web.ownNumber, "+17822976262");
  assert.equal(web.at, 3000); // no startedAt -> terminal time
  assert.equal(web.charged, 0);
});

test("history store: dedupe, cap 100, newest first, per-user only", () => {
  let store: Record<string, ReturnType<
    typeof buildDirectCallHistoryEntry>[]> = {};
  // User B has one call; it must never appear for user A.
  store = appendDirectCallHistory(store, "user-b",
    buildDirectCallHistoryEntry({
      callSid: "CAb1", direction: "outbound",
      phoneNumber: "+442071234567", callerNumber: "+14155550199",
      startedAt: 5000, status: "completed", seconds: 30, charged: 10,
    })).store;
  for (let i = 0; i < 105; i++) {
    const r = appendDirectCallHistory(store, "user-a",
      buildDirectCallHistoryEntry({
        callSid: "CAa" + i, direction: "inbound",
        phoneNumber: "+17822976262", callerNumber: "+14155550100",
        startedAt: 1000 + i, status: i % 2 ? "completed" : "no-answer",
        seconds: i, charged: i % 2 ? 5 : 0,
      }));
    assert.equal(r.added, true);
    store = r.store;
  }
  const mineA = directCallHistoryForUser(store, "user-a");
  assert.equal(mineA.length, 100); // capped
  assert.equal(mineA[0].id, "inbound:CAa104"); // newest first
  assert.equal(mineA[99].id, "inbound:CAa5"); // oldest 5 dropped
  assert.ok(mineA.every((e) => e.peerNumber === "+14155550100"));
  const mineB = directCallHistoryForUser(store, "user-b");
  assert.equal(mineB.length, 1);
  assert.equal(mineB[0].peerNumber, "+442071234567");
  assert.deepEqual(directCallHistoryForUser(store, "nobody"), []);
  assert.deepEqual(directCallHistoryForUser(store, ""), []);
  // Duplicate terminal event (same direction+CallSid) is a
  // no-op, even if it carries a different status/charged.
  const dup = appendDirectCallHistory(store, "user-a",
    buildDirectCallHistoryEntry({
      callSid: "CAa104", direction: "inbound",
      phoneNumber: "+17822976262", callerNumber: "+19999999999",
      startedAt: 9999, status: "completed", seconds: 999, charged: 99,
    }));
  assert.equal(dup.added, false);
  assert.equal(dup.calls.length, 100);
  assert.equal(dup.calls[0].peerNumber, "+14155550100");
  assert.equal(dup.calls[0].charged, 0);
  // Same CallSid, other direction is a distinct entry.
  const other = appendDirectCallHistory(store, "user-b",
    buildDirectCallHistoryEntry({
      callSid: "CAb1", direction: "web",
      phoneNumber: "+14155550199", callerNumber: "+14155550199",
      startedAt: 6000, status: "completed", seconds: 10, charged: 5,
    }));
  assert.equal(other.added, true);
  assert.equal(other.calls[0].id, "web:CAb1");
  // Malformed stored rows are dropped, never served.
  assert.deepEqual(parseDirectCallHistory({
    "user-a": [{ id: "x" }, null, "junk",
      { id: "inbound:CAok", direction: "inbound",
        peerNumber: "+1", ownNumber: "+2", status: "completed",
        seconds: 3, charged: 5, at: 42 }],
    "user-b": "nope",
  }), { "user-a": [{ id: "inbound:CAok", direction: "inbound",
    peerNumber: "+1", ownNumber: "+2", status: "completed",
    seconds: 3, charged: 5, at: 42 }] });
  assert.deepEqual(parseDirectCallHistory(null), {});
});

test("worker history endpoint: 401 signed-out, session user only", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  // Front door: GET with the Bearer session forwarded.
  assert.match(worker,
    /request\.method === "GET" &&\s*url\.pathname === "\/api\/direct-call\/history"/);
  assert.match(worker,
    /forward\("\/direct-call\/history", \{ token, adminEmails \}\)/);
  // Registry handler: 401 without a session, and the lookup key
  // is the verified session sub — no request-supplied sub/email.
  const at = worker.indexOf('path === "/direct-call/history"');
  assert.ok(at > 0);
  const handler = worker.slice(at,
    worker.indexOf('path === "/direct-call/web-check"', at));
  assert.match(handler, /if \(!session\)/);
  assert.match(handler, /status: 401/);
  assert.match(handler,
    /directCallHistoryForUser\(\s*await this\.ctx\.storage\.get\("directCallHistory"\),\s*session\.sub\)/);
  assert.ok(!handler.includes("body.sub"));
  assert.ok(!handler.includes("body.email"));
  assert.ok(!handler.includes("directGuard")); // history even if toggle off
  // Terminal status records history for the pending owner,
  // including charged=0, deduped/capped by the helper.
  const statusAt = worker.indexOf('path === "/direct-call/status"');
  const status = worker.slice(statusAt,
    worker.indexOf("return Response.json({ ok: false, error: \"Not found.\" }",
      statusAt));
  assert.match(status, /appendDirectCallHistory\(/);
  assert.match(status, /buildDirectCallHistoryEntry\(\{/);
  assert.match(status, /charged: result\.charged/);
  assert.match(status,
    /await this\.ctx\.storage\.put\("directCallHistory", history\.store\)/);
  // History write happens after metering, never instead of it.
  assert.ok(status.indexOf("chargeDirectCallMinutes") <
    status.indexOf("appendDirectCallHistory"));
});

test("worker token: email + balance of the session user only", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  // Registry prepare returns the session's own email/balance.
  const at = worker.indexOf('path === "/direct-call/token-prepare"');
  const prepare = worker.slice(at,
    worker.indexOf('path === "/direct-call/history"', at));
  assert.match(prepare, /email: session\.email/);
  assert.match(prepare, /const balance = await balanceOf\(session\.sub\)/);
  assert.match(prepare, /\n        balance,\n/);
  // Front door passes them through on the ok response only
  // (after the voice token is minted).
  assert.match(worker, /email: prep\.email \?\? ""/);
  assert.match(worker, /balance: prep\.balance \?\? 0/);
  const frontAt = worker.indexOf('"/api/direct-call/token"');
  const front = worker.slice(frontAt,
    worker.indexOf('"/api/direct-call/history"', frontAt));
  assert.ok(front.indexOf("proxyVoiceToken") <
    front.indexOf("email: prep.email"));
});
