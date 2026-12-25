import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  applyOutboundCampaignSettings,
  applyOutboundStatus,
  createOutboundCampaign,
  exportOutboundCampaignCsv,
  isOutboundOptOut,
  outboundCallAnswered,
  outboundCampaignSummary,
  outboundContactDue,
  normalizeOutboundDelay,
  outboundRandomDelayMs,
  outboundDailyLimitReached,
  recordOutboundConversation,
  outboundBlockingRunningCampaign,
  outboundContactColorGroup,
  outboundClassifyPrompt,
  outboundContactLanguage,
  OUTBOUND_MAX_CONTACTS,
  outboundOutcomeFromStatus,
  parseOutboundClassification,
  outboundContactTimezone,
  outboundAccessAllowed,
  outboundCallerAllowed,
  outboundCampaignVisibleTo,
  normalizeOutboundDocuments,
  outboundDocumentMeta,
  outboundDocumentsForView,
  outboundGreeting,
  outboundPromptContext,
  parseOutboundStore,
  sliceOutboundCampaigns,
  visibleOutboundCampaigns,
  previewOutboundCsv,
} from "../src/outbound-calls";
import {
  proxyCreateOutboundCall,
  proxyUpdateOutboundCall,
} from "../src/twilio-proxy";

const CSV = [
  "name,phone,language,purpose,notes,consent,timezone,scheduled_at",
  '"Nguyen, A",+84 912 345 678,vi,nhắc lịch,"đã đồng ý",yes,Asia/Ho_Chi_Minh,',
  '"US Customer",0014155550123,en-US,confirm appointment,existing customer,yes,America/Los_Angeles,',
  '"Duplicate",+84912345678,vi,again,,yes,Asia/Ho_Chi_Minh,',
  '"Bad",0912345678,vi,local only,,yes,Asia/Ho_Chi_Minh,',
  '"No consent",+14155550124,en,sales,,no,America/New_York,',
  '"Suppressed",+14155550125,en,reminder,,yes,America/New_York,',
].join("\n");

test("outbound CSV preview normalizes, dedupes and reports row errors", () => {
  const result = previewOutboundCsv(CSV, { suppression: ["+14155550125"] });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.preview.contacts.length, 2);
  assert.equal(result.preview.contacts[0].phone, "+84912345678");
  assert.equal(result.preview.contacts[0].language, "vi-VN");
  assert.equal(result.preview.contacts[1].phone, "+14155550123");
  assert.equal(result.preview.duplicates.length, 1);
  assert.equal(result.preview.errors.length, 3);
  assert.ok(result.preview.estimatedTwoMinuteCostUsd > 0);
});

test("outbound campaign defaults are safe and due checks respect window/schedule", () => {
  const preview = previewOutboundCsv(CSV);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  const campaign = createOutboundCampaign({
    id: "camp-test", fromNumber: "+17473468686",
    contacts: preview.preview.contacts,
  });
  assert.equal(campaign.status, "draft");
  assert.equal(campaign.concurrency, 1);
  assert.equal(campaign.maxAttempts, 2);
  assert.equal(campaign.windowStart, "08:00");
  assert.equal(campaign.windowEnd, "17:00");
  campaign.status = "running";
  const vnContact = campaign.contacts[0];
  // 2026-12-21 03:00 UTC = 10:00 Asia/Ho_Chi_Minh.
  assert.equal(outboundContactDue(campaign, vnContact, Date.UTC(2026, 11, 21, 3)), true);
  // 20:00 UTC = 03:00 next day in Vietnam: outside safe window.
  assert.equal(outboundContactDue(campaign, vnContact, Date.UTC(2026, 11, 21, 20)), false);
  vnContact.scheduledAt = Date.UTC(2026, 11, 22, 3);
  assert.equal(outboundContactDue(campaign, vnContact, Date.UTC(2026, 11, 21, 3)), false);
});

test("outbound retry, voicemail, opt-out and export are bounded/safe", () => {
  const preview = previewOutboundCsv(CSV);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  const campaign = createOutboundCampaign({
    id: "camp-test", fromNumber: "+17473468686", maxAttempts: 2,
    contacts: preview.preview.contacts,
  });
  campaign.status = "running";
  const contact = campaign.contacts[0];
  contact.attempts = 1;
  const retry = applyOutboundStatus(campaign, contact, {
    status: "no-answer", now: 1_000_000,
  });
  assert.equal(contact.status, "retry");
  assert.equal(retry.retryAt, 1_000_000 + 15 * 60_000);
  contact.attempts = 2;
  applyOutboundStatus(campaign, contact, { status: "busy", now: 2_000_000 });
  assert.equal(contact.status, "busy");

  const machine = campaign.contacts[1];
  machine.attempts = 1;
  machine.answeredBy = "machine_end_beep";
  applyOutboundStatus(campaign, machine, {
    status: "completed", durationSeconds: 8, answeredBy: machine.answeredBy,
  });
  assert.equal(machine.status, "voicemail");
  assert.equal(isOutboundOptOut("Please do not call me again"), true);
  assert.equal(isOutboundOptOut("Đừng gọi nữa"), true);
  contact.name = "=formula";
  contact.transcript = [{ speaker: "agent", text: "Hello, AI assistant", at: 1 }];
  const exported = exportOutboundCampaignCsv(campaign);
  assert.ok(exported.includes("'=formula"));
  assert.ok(exported.includes("agent: Hello, AI assistant"));
  assert.ok(exported.includes("duration_seconds"));
});

test("outbound greeting is warm, no AI self-intro, no opt-out line", () => {
  const greeting = outboundGreeting({
    agentName: "Sarah", companyName: "RoamReady", contactName: "Anh",
    purpose: "Giới thiệu RoamReady cho tiệm nail", language: "vi-VN",
  });
  assert.match(greeting,
    /Dạ cho em hỏi, đây có phải Anh không ạ\? Em là Sarah đến từ RoamReady ạ\./);
  assert.doesNotMatch(greeting, /trợ lý/);
  assert.doesNotMatch(greeting, /đừng gọi nữa|mình/);
  const english = outboundGreeting({
    agentName: "James", companyName: "RoamReady",
    contactName: "Golden Fork",
    purpose: "Introduce RoamReady AI voice concierge for restaurants in California",
    language: "en-US",
  });
  assert.equal(english,
    "Hi, is this Golden Fork? This is James calling from RoamReady.");
  assert.doesNotMatch(english, /AI voice assistant|virtual assistant/);
  assert.doesNotMatch(english, /do not call|I will stop/i);
  const nounPurpose = outboundGreeting({
    agentName: "James", companyName: "RoamReady", contactName: "Test",
    purpose: "Your appointment tomorrow", language: "en-US",
  });
  assert.match(nounPurpose, /Hi there,/);
  assert.match(nounPurpose, /I'm calling about your appointment tomorrow\./);
  assert.deepEqual(parseOutboundStore({ campaigns: [{ id: "x" }], suppression: ["bad"] }),
    { campaigns: [], suppression: [] });
});

test("worker proxy sends only fixed outbound call operations (mock, no real call)", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return { status: 200, json: async () => ({
      ok: true, callSid: "CA" + "a".repeat(32), status: "queued",
    }) };
  }) as unknown as typeof fetch;
  const env = {
    LLM_PROXY_URL: "https://roamready-llm-proxy.vercel.app/api/chat",
    LLM_PROXY_SECRET: "test-secret",
  };
  const created = await proxyCreateOutboundCall(env, {
    from: "+17473468686", to: "+14155550123",
    url: "https://roamready.cv/twiml/outbound?campaign=c1&contact=x1&attempt=1",
    statusCallbackUrl: "https://roamready.cv/twilio/outbound-status?campaign=c1&contact=x1&attempt=1",
  }, fetchFn);
  assert.equal(created.ok, true);
  assert.equal(JSON.parse(String(calls[0].init.body)).action, "create-call");
  const updated = await proxyUpdateOutboundCall(env, {
    callSid: "CA" + "a".repeat(32), status: "canceled",
  }, fetchFn);
  assert.equal(updated.ok, true);
  assert.equal(JSON.parse(String(calls[1].init.body)).action, "update-call");
});

test("Call tab visibility follows admin toggle in frontend and server code", () => {
  const html = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  const worker = readFileSync("worker/index.ts", "utf8");
  assert.match(html, /class="phone-nav-item call-tab-item" id="phone-nav-call"/);
  assert.match(html, /class="phone-panel call-tab-item"[^>]*id="phone-panel-call"/);
  assert.match(app, /\["overview","hours","limits"\]/);
  assert.match(app, /name === "call" && !callTabVisible\(\)/);
  assert.match(worker, /handleOutboundAdmin/);
  assert.match(worker, /Admin only\." \}, \{ status: 403 \}/);
  assert.match(worker, /outboundCallsV1/);
  assert.match(worker, /ownerSub: session\?\.sub/);
  assert.match(worker, /enqueueOutboundWhatsAppSummary/);
  assert.match(worker, /\/twiml\/outbound/);
  assert.doesNotMatch(worker, /Secondary Customer Profile|secondaryCustomerProfile/);
  const outboundApp = app.slice(
    app.indexOf("Admin-only outbound AI calling"),
    app.indexOf("async function loadPhoneSetup()"),
  );
  assert.match(outboundApp, /outboundPendingConfirm/);
  assert.match(outboundApp, /outboundConfirmDelete/);
  assert.doesNotMatch(outboundApp, /\bconfirm\(/);
});

test("campaign ownerSub is stored/parsed, legacy campaigns stay ownerless", () => {
  const preview = previewOutboundCsv(CSV);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  const campaign = createOutboundCampaign({
    id: "camp-owner", ownerSub: "owner-sub-1",
    fromNumber: "+17473468686", contacts: preview.preview.contacts,
  });
  assert.equal(campaign.ownerSub, "owner-sub-1");
  // Owner sub is internal routing data, not part of the public summary.
  assert.equal("ownerSub" in outboundCampaignSummary(campaign), false);
  const parsed = parseOutboundStore({
    campaigns: [campaign], suppression: [],
  });
  assert.equal(parsed.campaigns[0].ownerSub, "owner-sub-1");
  assert.equal(parsed.campaigns[0].contacts[0].relayEndedAt, null);
  assert.equal(parsed.campaigns[0].contacts[0].statusTerminalAt, null);
  const legacy = parseOutboundStore({
    campaigns: [{ ...campaign, ownerSub: undefined }], suppression: [],
  });
  assert.equal(legacy.campaigns[0].ownerSub, "");
});

test("outbound duration never regresses on an answered callback", () => {
  const preview = previewOutboundCsv(CSV);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  const campaign = createOutboundCampaign({
    id: "camp-duration", fromNumber: "+17473468686",
    contacts: preview.preview.contacts,
  });
  campaign.status = "running";
  const contact = campaign.contacts[0];
  contact.attempts = 1;
  contact.durationSeconds = 42; // Relay-measured
  applyOutboundStatus(campaign, contact, {
    status: "answered", durationSeconds: 0, answeredBy: "human",
  });
  assert.equal(contact.durationSeconds, 42);
  applyOutboundStatus(campaign, contact, {
    status: "completed", durationSeconds: 65, answeredBy: "human",
  });
  assert.equal(contact.durationSeconds, 65);
  assert.equal(contact.status, "completed");
});

test("outbound answered detection: voicemail/human billable, unanswered free", () => {
  const preview = previewOutboundCsv(CSV);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  const campaign = createOutboundCampaign({
    id: "camp-bill", fromNumber: "+17473468686",
    contacts: preview.preview.contacts,
  });
  campaign.status = "running";
  const contact = campaign.contacts[0];
  contact.attempts = 3;
  for (const status of ["busy", "no-answer", "failed", "canceled"]) {
    contact.status = "queued";
    contact.answeredBy = "";
    contact.durationSeconds = 0;
    contact.transcript = [];
    contact.startedAt = null;
    applyOutboundStatus(campaign, contact, { status });
    assert.equal(outboundCallAnswered(contact), false, status);
  }
  // Voicemail/AMD counts as answered (minimum 20 credits).
  const machine = campaign.contacts[1];
  machine.attempts = 1;
  machine.answeredBy = "machine_end_beep";
  applyOutboundStatus(campaign, machine, {
    status: "completed", durationSeconds: 8,
    answeredBy: machine.answeredBy,
  });
  assert.equal(machine.status, "voicemail");
  assert.equal(outboundCallAnswered(machine), true);
  // Human conversation, and Relay-ended with 0s Twilio duration.
  const human = { ...machine, status: "completed" as const,
    answeredBy: "human", durationSeconds: 30, transcript: [] };
  assert.equal(outboundCallAnswered(human), true);
  const relayOnly = { ...machine, status: "completed" as const,
    answeredBy: "", durationSeconds: 0, transcript: [],
    startedAt: 1000, relayEndedAt: 2000 };
  assert.equal(outboundCallAnswered(relayOnly), true);
  // 2-minute credit estimate: 40 credits/contact at 20/min.
  assert.equal(preview.preview.estimatedTwoMinuteCredits,
    preview.preview.contacts.length * 40);
  assert.equal(outboundCampaignSummary(campaign).estimatedTwoMinuteCredits,
    campaign.contacts.length * 40);
});

test("outbound 20 credits/minute wiring: gate, charge, UI strings", () => {
  const html = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  const worker = readFileSync("worker/index.ts", "utf8");
  assert.doesNotMatch(html, /outboundCallIntro/); // intro note removed 21/12
  // Call tab translates to the selected UI language (Lee, 21/12/2026):
  // English outbound strings live only in the en dictionary; vi is Vietnamese.
  assert.ok((app.match(/20 credits\/minute \(admin included\)/g) || []).length >= 2);
  assert.match(app, /"outboundRate": "Outbound rate: \{rate\} credits\/minute/);
  assert.equal((app.match(/"outboundRate": "Outbound rate: \{rate\} credits\/minute/g) || []).length, 1);
  assert.equal((app.match(/"outboundCallTitle": "Call — outbound AI agent \(admin only\)"/g) || []).length, 1);
  assert.match(app, /"outboundCallTitle": "Gọi — agent AI gọi ra \(chỉ admin\)"/);
  assert.doesNotMatch(app, /Khách mẫu|nhắc lịch hẹn ngày mai/);
  assert.doesNotMatch(app, /Admin credits will not be deducted/);
  assert.doesNotMatch(app, /admin credits are not deducted/);
  assert.doesNotMatch(html, /admin credits are not deducted/);
  // Server: charge helper, start gate, queue pause, duration cap.
  assert.match(worker, /chargeOutboundCallMinutes/);
  assert.match(worker, /Insufficient credits: outbound calls cost/);
  assert.match(worker, /campaign\.status = "paused"/);
  assert.match(worker, /outboundCallMinutesForBalance\(owner\.balance\)/);
  assert.match(worker, /creditsBalance:/);
});

test("outbound Call tab i18n: every outbound key in all 10 dictionaries", () => {
  const app = readFileSync("public/app.js", "utf8");
  const html = readFileSync("public/dashboard.html", "utf8");
  const dictStart = app.indexOf("const I18N = {");
  const dictEnd = app.indexOf("\n};\nlet uiLang", dictStart);
  assert.ok(dictStart >= 0 && dictEnd > dictStart);
  const dict = app.slice(dictStart, dictEnd);
  const codes = ["en", "vi", "ja", "ko", "zh", "es", "fr", "de", "pt", "hi"];
  const segments = new Map<string, string>();
  codes.forEach((code, i) => {
    const start = dict.indexOf('\n  "' + code + '": {');
    assert.ok(start >= 0, code);
    const end = i + 1 < codes.length
      ? dict.indexOf('\n  "' + codes[i + 1] + '": {') : dict.length;
    segments.set(code, dict.slice(start, end));
  });
  const outboundKeys = (segment: string) =>
    new Set([...segment.matchAll(/"(outbound[A-Za-z]+)":/g)].map((m) => m[1]));
  const enKeys = outboundKeys(segments.get("en")!);
  assert.ok(enKeys.size >= 90, "outbound keys: " + enKeys.size);
  const valueOf = (segment: string, key: string) =>
    segment.match(new RegExp('"' + key + '": "([^"]*)"'))?.[1];
  const placeholders = (value: string) =>
    [...value.matchAll(/\{[a-zA-Z]+\}/g)].map((m) => m[0]).sort();
  for (const code of codes) {
    const segment = segments.get(code)!;
    assert.deepEqual([...outboundKeys(segment)].sort(), [...enKeys].sort(), code);
    for (const key of enKeys) {
      const value = valueOf(segment, key);
      assert.ok(value && value.trim(), code + " " + key);
      assert.deepEqual(placeholders(value!),
        placeholders(valueOf(segments.get("en")!, key)!), code + " " + key);
    }
    if (code !== "en") {
      assert.notEqual(valueOf(segment, "outboundCallTitle"),
        valueOf(segments.get("en")!, "outboundCallTitle"), code + " title");
      assert.notEqual(valueOf(segment, "outboundCallIntro"),
        valueOf(segments.get("en")!, "outboundCallIntro"), code + " intro");
    }
  }
  // Static panel strings are wired through data-i18n / placeholders, and
  // language switching re-renders the dynamic outbound parts.
  for (const key of ["outboundSubSetup", "outboundSubCalls",
    "outboundCampaignName", "outboundConsent", "outboundSaveCampaign"]) {
    assert.ok(html.includes('data-i18n="' + key + '"'), key);
  }
  assert.ok(html.includes('data-i18n-placeholder="outboundCampaignNamePh"'));
  assert.ok(html.includes('data-i18n-placeholder="outboundDefaultPurposePh"'));
  assert.match(app, /typeof renderOutboundPreview === "function"/);
  assert.match(app, /typeof renderOutboundState === "function"/);
  // Pending confirm stores action/id/phone only; text rebuilt per language.
  assert.match(app, /function outboundConfirmText\(pending, campaign\)/);
  assert.doesNotMatch(app, /outboundPendingConfirm\.message/);
  assert.doesNotMatch(app, /outboundPendingConfirm\.confirmLabel/);
});

test("outbound Call panel sub-tabs: instant switch, shared status, consent in Campaigns", () => {
  const html = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  const css = readFileSync("public/styles.css", "utf8");
  const tabs = [...html.matchAll(/data-outbound-subtab="([a-z]+)"/g)]
    .map((m) => m[1]);
  assert.deepEqual(tabs, ["setup", "campaigns", "calls", "direct", "rule"]);
  const panels = [...html.matchAll(/data-outbound-subpanel="([a-z]+)"/g)]
    .map((m) => m[1]);
  assert.deepEqual(panels, ["setup", "campaigns", "calls", "direct", "rule"]);
  // Campaign setup splits into two inner sub-tabs: Main + Documents.
  const innerTabs = [...html.matchAll(/data-outbound-setup-subtab="([a-z]+)"/g)]
    .map((m) => m[1]);
  assert.deepEqual(innerTabs, ["main", "documents"]);
  const innerPanels = [...html.matchAll(/data-outbound-setup-subpanel="([a-z]+)"/g)]
    .map((m) => m[1]);
  assert.deepEqual(innerPanels, ["main", "documents"]);
  const setupPanelAt = html.indexOf('id="outbound-subpanel-setup"');
  const innerBarAt = html.indexOf('class="outbound-subtabs outbound-setup-subtabs"');
  const mainPanelAt = html.indexOf('id="outbound-setup-subpanel-main"');
  const docsPanelAt = html.indexOf('id="outbound-subpanel-documents"');
  const campaignsPanelAt = html.indexOf('id="outbound-subpanel-campaigns"');
  assert.ok(setupPanelAt >= 0 && innerBarAt > setupPanelAt &&
    mainPanelAt > innerBarAt && docsPanelAt > mainPanelAt &&
    campaignsPanelAt > docsPanelAt);
  assert.match(app, /function selectOutboundSetupSubTab\(name, focus\)/);
  assert.match(html, /class="outbound-subtabs" role="tablist"/);
  assert.match(html, /id="outbound-subtab-setup"[^>]*aria-selected="true"/);
  assert.match(html, /id="outbound-subpanel-campaigns"[^>]*hidden/);
  assert.match(html, /id="outbound-subpanel-calls"[^>]*hidden/);
  // Status line is shared: after the sub-tab bar, before the setup panel.
  const barAt = html.indexOf('class="outbound-subtabs"');
  const statusAt = html.indexOf('id="outbound-status"');
  const setupAt = html.indexOf('id="outbound-subpanel-setup"');
  assert.ok(barAt >= 0 && statusAt > barAt && setupAt > statusAt);
  // Consent checkbox lives in the Campaigns sub-panel, above the list.
  const campaignsAt = html.indexOf('id="outbound-subpanel-campaigns"');
  const consentAt = html.indexOf('id="outbound-consent"');
  const listAt = html.indexOf('id="outbound-campaigns"');
  const callsAt = html.indexOf('id="outbound-subpanel-calls"');
  assert.ok(consentAt > campaignsAt && consentAt < listAt && listAt < callsAt);
  // Switching toggles hidden only; save/view auto-switch sub-tabs.
  assert.match(app, /function selectOutboundSubTab\(name, focus\)/);
  assert.match(app, /panel\.hidden = panel\.dataset\.outboundSubpanel !== name/);
  assert.match(app, /selectOutboundSubTab\("campaigns", false\)/);
  assert.match(app, /selectOutboundSubTab\("calls", false\)/);
  assert.match(css, /\.outbound-subtab\[aria-selected="true"\]/);
  assert.match(css, /\.outbound-subtabs\{flex-wrap:nowrap;overflow-x:auto/);
});

test("outbound Call panel: mobile responsive CSS + time input styling", () => {
  const css = readFileSync("public/styles.css", "utf8");
  // Time inputs get the same base styling as text/tel/number fields.
  assert.match(css, /#phone-panel-call input\[type="time"\]\{width:100%/);
  assert.match(css, /#phone-panel-call code\{overflow-wrap:anywhere/);
  // Mobile: full-width 16px/48px fields (no iOS zoom), wrapping buttons,
  // table scrolls inside its own wrap only.
  assert.match(css, /@media\(max-width:640px\)\{[\s\S]*#phone-panel-call input\[type="time"\][^}]*font-size:16px;min-height:48px/);
  assert.match(css, /#phone-panel-call \.btn-row \.primary-btn,#phone-panel-call \.btn-row \.ghost-btn\{flex:1 1 42%;min-height:48px\}/);
  assert.match(css, /\.outbound-table-wrap\{overflow-x:auto/);
  assert.match(css, /\.outbound-table-wrap\{max-width:100%\}/);
  // Mobile design: Save campaign is the full-width primary action, labels
  // align with inputs in the single-column form, consent is easy to tap.
  assert.match(css, /#phone-panel-call #outbound-save\{order:-1;flex:1 1 100%;min-height:52px/);
  assert.match(css, /#phone-panel-call \.form-grid \.field-label\{margin:0 0 6px\}/);
  assert.match(css, /\.outbound-consent input\{width:24px;height:24px\}/);
});

test("outbound caller number and timezone are dropdowns", () => {
  const html = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  // Caller number: select dropdown of owned numbers, no free text.
  assert.match(html, /<select id="outbound-from">/);
  assert.doesNotMatch(html, /<input id="outbound-from"/);
  assert.doesNotMatch(html, /outbound-from-list/);
  assert.match(app, /loadOutboundFromOptions/);
  assert.match(app, /\/api\/phone-setup\/numbers\/owned/);
  assert.match(app, /opt\.value = n\.phoneNumber/);
  assert.match(app, /fromNumber: outboundFromValue\(\)/);
  // Default timezone: select built from the shared timezone groups.
  assert.match(html, /<select id="outbound-timezone">/);
  assert.doesNotMatch(html, /<input id="outbound-timezone"/);
  assert.match(app, /buildOutboundTimezoneOptions/);
  assert.match(app, /for \(const \[group, zones\] of TIMEZONE_GROUPS\) \{\n    const og = document\.createElement\("optgroup"\);\n    og\.label = group;\n    for \(const \[zone, label\] of zones\) \{\n      const opt = document\.createElement\("option"\);\n      opt\.value = zone;\n      opt\.textContent = label \+ " \(" \+ tzOffsetLabel\(zone, now\)/);
});

test("outbound user-access toggle: access, isolation, slicing helpers", () => {
  // Default OFF: user blocked, admin always allowed.
  assert.equal(outboundAccessAllowed(
    { isAdmin: false, signedIn: true, enabledForUsers: false, action: "state" }), false);
  assert.equal(outboundAccessAllowed(
    { isAdmin: true, signedIn: true, enabledForUsers: false, action: "state" }), true);
  // Toggle ON: signed-in user allowed, guest still blocked.
  assert.equal(outboundAccessAllowed(
    { isAdmin: false, signedIn: true, enabledForUsers: true, action: "start" }), true);
  assert.equal(outboundAccessAllowed(
    { isAdmin: false, signedIn: false, enabledForUsers: true, action: "state" }), false);
  // The toggle action itself is admin-only even when ON.
  assert.equal(outboundAccessAllowed(
    { isAdmin: false, signedIn: true, enabledForUsers: true, action: "user-access" }), false);
  assert.equal(outboundAccessAllowed(
    { isAdmin: true, signedIn: true, enabledForUsers: true, action: "user-access" }), true);

  const mk = (id: string, ownerSub: string) =>
    createOutboundCampaign({
      id, ownerSub, name: id, fromNumber: "+14155550123", contacts: [],
    });
  const campaigns = [mk("a1", "user-a"), mk("b1", "user-b"),
    mk("legacy", ""), mk("a2", "user-a")];
  // Isolation: user sees only own; legacy ownerless is admin-only.
  assert.deepEqual(
    visibleOutboundCampaigns(campaigns, false, "user-a").map((c) => c.id),
    ["a1", "a2"]);
  assert.deepEqual(visibleOutboundCampaigns(campaigns, true, "admin").map((c) => c.id), ["legacy"]);
  assert.equal(outboundCampaignVisibleTo(campaigns[1], false, "user-a"), false);
  assert.equal(outboundCampaignVisibleTo(campaigns[2], false, "user-a"), false);

  // Per-owner slicing: user-b's campaigns survive user-a's overflow.
  const many = [
    ...Array.from({ length: 35 }, (_, i) => mk("a" + i, "user-a")),
    mk("b-keep", "user-b"),
    ...Array.from({ length: 35 }, (_, i) => mk("legacy" + i, "")),
  ];
  const sliced = sliceOutboundCampaigns(many);
  assert.equal(sliced.filter((c) => c.ownerSub === "user-a").length, 30);
  assert.ok(sliced.some((c) => c.id === "b-keep"));
  assert.equal(sliced.filter((c) => !c.ownerSub).length, 30);
  assert.ok(sliceOutboundCampaigns(many, 30, 10).length <= 10);
});

test("outbound toggle wiring: UI, persistence, bootstrap, isolation", () => {
  const html = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  const css = readFileSync("public/styles.css", "utf8");
  const worker = readFileSync("worker/index.ts", "utf8");
  // Toggle beside title, admin-only wrap, switch semantics.
  assert.match(html, /id="outbound-call-title"/);
  assert.match(html, /id="outbound-user-toggle-wrap" hidden/);
  assert.match(html, /class="toggle-switch" id="outbound-user-toggle" role="switch" aria-checked="false"/);
  assert.match(html, /data-i18n="outboundShowForUsers"/);
  assert.match(css, /body:not\(\.call-tab-visible\) \.call-tab-item\{display:none!important\}/);
  assert.match(app, /function applyCallTabVisibility\(\)/);
  assert.match(app, /outboundApi\("user-access", \{ enabled: next \}\)/);
  assert.match(app, /outboundCallTitleUsers/);
  assert.match(app, /data\.outboundForUsers/);
  // Server: persisted flag, default off, bootstrap + state responses.
  assert.match(worker, /storage\.get\("outboundUserAccess"\)/);
  assert.match(worker, /storage\.put\("outboundUserAccess"/);
  assert.match(worker, /action === "user-access"/);
  assert.match(worker, /outboundAccessAllowed\(\{/);
  assert.match(worker, /outboundForUsers,/);
  // Isolation: filtered state, 404 for other owner's campaign,
  // user caller number must be their own, queue skips when off.
  assert.match(worker, /visibleOutboundCampaigns\(\s*store\.campaigns, viewer\.isAdmin, viewer\.sub\)/);
  assert.match(worker, /outboundCampaignVisibleTo\(\s*foundCampaign, viewer\.isAdmin, viewer\.sub\)/);
  assert.match(worker, /userNumbers\[viewer\.sub\]/);
  assert.match(worker, /!enabledForUsers && campaign\.ownerSub/);
  assert.match(worker, /sliceOutboundCampaigns\(store\.campaigns\)/);
});

test("caller number scoping: each account only its own numbers", () => {
  const base = {
    adminNumbers: ["+17473468686", "+14155550111", "+17822976262"],
    userOwnedNumbers: ["+17822976262", "+14155550222"],
    ownNumbers: ["+14155550222"],
  };
  // Admin: hotline + admin-owned OK, user-owned never (even if it is
  // in the Twilio owned list).
  assert.equal(outboundCallerAllowed(
    { isAdmin: true, from: "+17473468686", ...base }), true);
  assert.equal(outboundCallerAllowed(
    { isAdmin: true, from: "+14155550111", ...base }), true);
  assert.equal(outboundCallerAllowed(
    { isAdmin: true, from: "+17822976262", ...base }), false);
  assert.equal(outboundCallerAllowed(
    { isAdmin: true, from: "+14155550222", ...base }), false);
  // User: only own number; hotline/admin/other-user numbers refused.
  assert.equal(outboundCallerAllowed(
    { isAdmin: false, from: "+14155550222", ...base }), true);
  assert.equal(outboundCallerAllowed(
    { isAdmin: false, from: "+17473468686", ...base }), false);
  assert.equal(outboundCallerAllowed(
    { isAdmin: false, from: "+14155550111", ...base }), false);
  assert.equal(outboundCallerAllowed(
    { isAdmin: false, from: "+17822976262", ...base }), false);

  const app = readFileSync("public/app.js", "utf8");
  const worker = readFileSync("worker/index.ts", "utf8");
  // Dropdown filtering both ways.
  assert.match(app, /outboundFromNumbers\.filter\(\(n\) => n\.ownerType !== "user"\)/);
  assert.match(app, /n\.mine === true \|\|\s*n\.ownerType === "user"/);
  // Backend enforces the same scoping on create + start.
  assert.match(worker, /outboundCallerAllowed\(\{/);
  assert.match(worker, /userOwnedNumbers\.push\(r\.phoneNumber\)/);
});

test("campaign documents: normalize caps, metadata, parse back-compat", () => {
  const ok = normalizeOutboundDocuments([
    { name: "Price list", text: "Basic $5\nPro $10" },
    { id: "doc-x", name: "FAQ", text: "Open 8-17", addedAt: 123 },
  ], { now: 999 });
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.documents.length, 2);
  assert.equal(ok.documents[0].addedAt, 999);
  assert.equal(ok.documents[1].id, "doc-x");
  assert.deepEqual(normalizeOutboundDocuments(undefined),
    { ok: true, documents: [] });
  assert.equal(normalizeOutboundDocuments("nope").ok, false);
  assert.equal(normalizeOutboundDocuments([{ name: "", text: "x" }]).ok, false);
  assert.equal(normalizeOutboundDocuments(
    Array.from({ length: 11 }, (_, i) => ({ name: "d" + i, text: "x" }))).ok,
    false);
  assert.equal(normalizeOutboundDocuments(
    [{ name: "big", text: "x".repeat(100_001) }]).ok, false);
  assert.equal(normalizeOutboundDocuments([
    { name: "a", text: "x".repeat(100_000) },
    { name: "b", text: "x".repeat(100_000) },
    { name: "c", text: "x".repeat(100_000) },
    { name: "d", text: "x" },
  ]).ok, false);
  // Duplicate ids are made unique so delete-by-id stays exact.
  const dup = normalizeOutboundDocuments([
    { id: "same", name: "a", text: "1" },
    { id: "same", name: "b", text: "2" },
  ]);
  assert.equal(dup.ok, true);
  if (dup.ok) assert.notEqual(dup.documents[0].id, dup.documents[1].id);
  // Metadata carries no full text.
  const meta = outboundDocumentMeta({
    id: "d1", name: "Long", text: "y".repeat(5000), addedAt: 5,
  });
  assert.equal(meta.chars, 5000);
  assert.ok(meta.preview.length <= 200);
  assert.equal("text" in meta, false);
  // Summary exposes metadata only.
  const campaign = createOutboundCampaign({
    id: "camp-docs", name: "Docs", contacts: [],
    documents: [{ name: "Guide", text: "secret full text here" }],
  });
  assert.equal(campaign.documents.length, 1);
  const summary = outboundCampaignSummary(campaign);
  assert.equal(summary.documentCount, 1);
  assert.equal(summary.documents[0].name, "Guide");
  assert.equal(JSON.stringify(summary).includes("secret full text"), true);
  assert.equal("text" in summary.documents[0], false);
  // Legacy stored campaign without documents parses to [].
  const legacy = parseOutboundStore({
    campaigns: [{ id: "old", name: "Old", contacts: [] }], suppression: [],
  });
  assert.deepEqual(legacy.campaigns[0].documents, []);
  const stored = parseOutboundStore({
    campaigns: [{
      id: "new", name: "New", contacts: [],
      documents: [{ id: "d1", name: "Guide", text: "hello", addedAt: 7 }],
    }],
    suppression: [],
  });
  assert.equal(stored.campaigns[0].documents[0].text, "hello");
});

test("campaign documents reach the call prompt, truncated to budget", () => {
  const preview = previewOutboundCsv(CSV);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  const contact = preview.preview.contacts[0];
  assert.ok(contact);
  const plain = outboundPromptContext({
    campaignPurpose: "remind", contact,
  });
  assert.doesNotMatch(plain, /CAMPAIGN DOCUMENTS/);
  assert.match(plain, /Opening: greeting asks if this is the contact/);
  assert.match(plain, /No\/wrong person: apologize, say you're calling to introduce the purpose/);
  assert.match(plain, /Never introduce yourself as AI/);
  const withDocs = outboundPromptContext({
    campaignPurpose: "remind", contact,
    documents: [{ name: "Price list", text: "Pro plan is $10/month." }],
  });
  assert.match(withDocs, /CAMPAIGN DOCUMENTS — information for THIS campaign only/);
  assert.match(withDocs, /campaign documents win over general knowledge/);
  assert.match(withDocs, /--- Document: Price list ---\nPro plan is \$10\/month\./);
  const huge = outboundPromptContext({
    campaignPurpose: "remind", contact,
    documents: [{ name: "Big", text: "z".repeat(100_000) }],
  });
  assert.match(huge, /\[document truncated\]/);
  assert.ok(huge.length < 31_000, "prompt budget: " + huge.length);
});

test("campaign documents API + UI wiring", () => {
  const html = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  const worker = readFileSync("worker/index.ts", "utf8");
  // Documents is the 2nd inner sub-tab inside Campaign setup
  // (Main + Documents), not a top-level Call sub-tab.
  const setupAt = html.indexOf('data-outbound-subtab="setup"');
  const mainAt = html.indexOf('data-outbound-setup-subtab="main"');
  const docsAt = html.indexOf('data-outbound-setup-subtab="documents"');
  const campaignsAt = html.indexOf('id="outbound-subpanel-campaigns"');
  assert.ok(setupAt >= 0 && mainAt > setupAt && docsAt > mainAt &&
    campaignsAt > docsAt);
  assert.doesNotMatch(html, /data-outbound-subtab="documents"/);
  assert.match(html, /id="outbound-subpanel-documents"/);
  assert.match(html, /id="outbound-docs-campaign"/);
  assert.match(html, /id="outbound-docs-file" type="file" accept="\.md,\.txt,text\/plain,text\/markdown"/);
  assert.match(app, /OUTBOUND_SETUP_SUBTABS = \["main", "documents"\]/);
  assert.match(app, /outboundStagedDocs/);
  assert.match(app, /documents: outboundStagedDocs\.map/);
  assert.match(app, /outboundApi\("docs-add"/);
  assert.match(app, /outboundApi\("docs-delete"/);
  // Backend: validated create + docs actions behind the same
  // visibility check (non-admin only own campaigns -> 404).
  assert.match(worker, /normalizeOutboundDocuments\(body\.documents\)/);
  assert.match(worker, /action === "docs-add" && campaign/);
  assert.match(worker, /action === "docs-delete" && campaign/);
  assert.match(worker, /documents: outbound\.campaign\.documents/);
});

test("envelope popup: full document text on demand, owner-scoped", () => {
  const campaign = {
    ownerSub: "user-a",
    documents: [
      { id: "d1", name: "Guide.md", text: "Full rules\nline 2", addedAt: 7 },
      { id: "d2", name: "Prices.md", text: "Pro $10", addedAt: 8 },
    ],
  };
  // One document by id, and every document when no id (card icon).
  const one = outboundDocumentsForView(campaign, "d2");
  assert.equal(one.ok, true);
  if (one.ok) {
    assert.deepEqual(one.documents.map((d) => d.id), ["d2"]);
    assert.equal(one.documents[0].text, "Pro $10");
    assert.equal(one.documents[0].chars, 7);
  }
  const all = outboundDocumentsForView(campaign, "");
  assert.equal(all.ok, true);
  if (all.ok) {
    assert.deepEqual(all.documents.map((d) => d.text),
      ["Full rules\nline 2", "Pro $10"]);
  }
  const none = outboundDocumentsForView({ documents: [] });
  assert.deepEqual(none, { ok: true, documents: [] });
  // Unknown docId -> not found, never another campaign's text.
  assert.deepEqual(outboundDocumentsForView(campaign, "nope"),
    { ok: false, error: "Document not found." });
  // Ownership gate the worker applies before docs-get: only the
  // owner (admin included) may view; legacy ownerless = admin only.
  assert.equal(outboundCampaignVisibleTo(campaign, false, "user-a"), true);
  assert.equal(outboundCampaignVisibleTo(campaign, false, "user-b"), false);
  assert.equal(outboundCampaignVisibleTo(campaign, true, "admin"), false);
  assert.equal(outboundCampaignVisibleTo(
    { ownerSub: "" }, true, "admin"), true);
  assert.equal(outboundCampaignVisibleTo(
    { ownerSub: "" }, false, "user-a"), false);
  // Rule files stay admin-only for non-admins, rules-get included.
  assert.equal(outboundAccessAllowed({ isAdmin: false, signedIn: true,
    enabledForUsers: true, action: "rules-get" }), false);
  assert.equal(outboundAccessAllowed({ isAdmin: true, signedIn: true,
    enabledForUsers: false, action: "rules-get" }), true);
});

test("envelope icon wiring: documents, campaign cards, rule files", () => {
  const app = readFileSync("public/app.js", "utf8");
  const worker = readFileSync("worker/index.ts", "utf8");
  const css = readFileSync("public/styles.css", "utf8");
  const html = readFileSync("public/dashboard.html", "utf8");
  // Server actions behind the existing visibility/admin checks;
  // state payload stays metadata-only (no full text leak).
  assert.match(worker, /action === "docs-get" && campaign/);
  assert.match(worker, /outboundDocumentsForView\(campaign, body\.docId\)/);
  assert.match(worker, /action === "rules-get"/);
  assert.match(worker, /error: "Rule file not found\."/);
  // Popup: envelope title, textContent-only body, Esc + outside close.
  assert.match(app, /function openOutboundDocsPopup\(title\)/);
  assert.match(app, /heading\.textContent = "✉ " \+ title/);
  assert.match(app, /pre\.textContent = doc\.text/);
  assert.doesNotMatch(app, /outbound-docs-popup-text[^;]*innerHTML/);
  assert.match(app, /if \(e\.key === "Escape"\) dismiss\(\)/);
  assert.match(app, /if \(e\.target === overlay\) dismiss\(\)/);
  assert.match(app, /fillOutboundDocsPopup\(popup\.body, data\.documents\)/);
  // Documents list rows (saved + staged) get the envelope button.
  assert.match(app, /outboundEnvelopeButton\(\s*t\("outboundDocsView"\)/);
  assert.match(app, /viewOutboundCampaignDocuments\(campaign, doc\.id, doc\.name\)/);
  assert.match(app, /fillOutboundDocsPopup\(popup\.body, \[doc\]\)/);
  assert.match(app, /row\.append\(main, view, del\)/);
  // Campaign cards get the envelope button for all documents.
  assert.match(app, /const docsBtn = add\("✉", "docs"\)/);
  assert.match(app, /viewOutboundCampaignDocuments\(campaign\)/);
  // Rule file rows get the envelope button.
  assert.match(app, /t\("outboundRuleView"\) \+ " — " \+ file\.name/);
  assert.match(app, /outboundApi\("rules-get", \{ id: file\.id \}\)/);
  // i18n en/vi labels.
  assert.match(app, /"outboundDocsView": "View document"/);
  assert.match(app, /"outboundDocsView": "Xem tài liệu"/);
  assert.match(app, /"outboundRuleView": "Xem file quy tắc"/);
  // Scrollable popup body + asset version bump.
  assert.match(css, /\.outbound-docs-popup-body\{overflow-y:auto/);
  assert.match(css, /\.outbound-docs-popup-text\{[^}]*white-space:pre-wrap/);
  assert.match(html, /app\.js\?v=20261224directweb5/);
  assert.match(html, /styles\.css\?v=20261224directweb5/);
});


test("campaign timezone = called numbers' timezone, agent calls by it", () => {
  // UK number, no CSV timezone: campaign timezone (chosen for the
  // called list) wins over country-prefix inference.
  const campaign = createOutboundCampaign({
    id: "camp-tz", fromNumber: "+17473468686",
    defaultTimezone: "America/New_York",
    windowStart: "08:00", windowEnd: "17:00",
    contacts: (() => {
      const r = previewOutboundCsv(
        "name,phone,consent\nUK Customer,+442071234567,yes");
      if (!r.ok) throw new Error(r.error);
      return r.preview.contacts;
    })(),
  });
  campaign.status = "running";
  const contact = campaign.contacts[0];
  assert.equal(contact.timezone, "");
  assert.equal(outboundContactTimezone(contact, campaign),
    "America/New_York");
  // 2026-12-21 15:00 UTC = 10:00 New York (inside window),
  // 15:00 London (also inside) — use 21:00 UTC = 16:00 NY inside,
  // 21:00 London outside: due proves New York governs.
  assert.equal(outboundContactDue(campaign, contact,
    Date.UTC(2026, 11, 21, 21)), true);
  // 12:00 UTC = 07:00 NY (outside), 12:00 London (inside): not due.
  assert.equal(outboundContactDue(campaign, contact,
    Date.UTC(2026, 11, 21, 12)), false);
  // CSV row timezone still overrides the campaign timezone.
  const rowTz = { ...contact, timezone: "Europe/London" };
  assert.equal(outboundContactTimezone(rowTz, campaign), "Europe/London");
  // UI label says called-numbers timezone, not the user's (note removed 21/12 for a cleaner panel).
  const html = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  assert.doesNotMatch(html, /data-i18n="outboundTimezoneNote"/);
  assert.doesNotMatch(html, /data-i18n="outboundCallIntro"/);
  assert.doesNotMatch(html, /data-i18n="outboundCallsNote"/);
  assert.match(app, /"outboundDefaultTimezone": "Called numbers' timezone"/);
  assert.match(app, /"outboundDefaultTimezone": "Múi giờ của số cần gọi"/);
  assert.match(app, /not your timezone/);
});

test("Results popup list scrolls inside the modal", () => {
  const css = readFileSync("public/styles.css", "utf8");
  // Body must shrink within the flex modal (min-height:0) or the
  // 200-row list pushes past max-height and cannot scroll.
  assert.match(css, /\.outbound-results-body\{display:flex;flex-direction:column;flex:1;min-height:0\}/);
  assert.match(css, /\.outbound-results-list\{overflow-y:auto;min-height:0;flex:1/);
});

test("Calls & transcript tab mirrors Live call layout", () => {
  const html = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  const css = readFileSync("public/styles.css", "utf8");
  assert.match(html, /class="outbound-calls-layout"/);
  assert.match(html, /id="outbound-calls-campaign"/);
  assert.match(html, /class="outbound-calls-col-title" data-i18n="calls"/);
  assert.match(html, /class="outbound-calls-col-title" data-i18n="transcript"/);
  // Called-number list uses Live call session buttons + live dot.
  assert.match(app, /btn\.className = "session-btn status-" \+ group/);
  assert.match(app, /liveStatuses\.includes\(contact\.status\) \? " live"/);
  // Transcript uses Live call bubbles.
  assert.match(app, /bubble\.className = "bubble "/);
  assert.match(css, /\.outbound-calls-layout\{display:grid;grid-template-columns:350px 1fr/);
});

test("campaign edit settings normalize and keep contacts/documents", () => {
  const campaign = createOutboundCampaign({
    id: "camp-edit", name: "Old", purpose: "old purpose",
    fromNumber: "+17473468686", defaultTimezone: "Asia/Ho_Chi_Minh",
    contacts: [], documents: [{ name: "Guide", text: "hello" }],
  });
  applyOutboundCampaignSettings(campaign, {
    name: "  New name  ", purpose: "new purpose",
    fromNumber: "+1 415 555 0123", concurrency: 99, maxAttempts: 0,
    windowStart: "09:30", windowEnd: "bad",
    defaultTimezone: "America/New_York",
  }, 123456);
  assert.equal(campaign.name, "New name");
  assert.equal(campaign.purpose, "new purpose");
  assert.equal(campaign.fromNumber, "+14155550123");
  // Out-of-range numbers keep the current value.
  assert.equal(campaign.concurrency, 1);
  assert.equal(campaign.maxAttempts, 2);
  assert.equal(campaign.windowStart, "09:30");
  assert.equal(campaign.windowEnd, "17:00");
  assert.equal(campaign.defaultTimezone, "America/New_York");
  assert.equal(campaign.documents.length, 1);
  assert.equal(campaign.updatedAt, 123456);
});

test("Campaigns tab: search, pagination, inline edit wiring", () => {
  const html = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  const worker = readFileSync("worker/index.ts", "utf8");
  assert.match(html, /id="outbound-campaigns-search" type="search"/);
  assert.match(html, /id="outbound-campaigns-pager"/);
  assert.match(app, /OUTBOUND_CAMPAIGNS_PER_PAGE = 5/);
  assert.match(app, /function outboundCampaignEditForm\(campaign\)/);
  assert.match(app, /outboundApi\("update"/);
  assert.match(worker, /action === "update" && campaign/);
  assert.match(worker, /Pause or stop the campaign before editing it/);
});

test("campaign voice: validated, stored, editable, used on calls", () => {
  const campaign = createOutboundCampaign({
    id: "camp-voice", fromNumber: "+17473468686",
    voice: "cgSgspJ2msm6clMCkdW9-v4", contacts: [],
  });
  assert.equal(campaign.voice, "cgSgspJ2msm6clMCkdW9-v4");
  assert.equal(outboundCampaignSummary(campaign).voice,
    "cgSgspJ2msm6clMCkdW9-v4");
  const bad = createOutboundCampaign({
    id: "camp-voice2", fromNumber: "+17473468686",
    voice: "not-a-voice", contacts: [],
  });
  assert.equal(bad.voice, "");
  applyOutboundCampaignSettings(campaign,
    { voice: "foH7s9fX31wFFH2yqrFa-v4" });
  assert.equal(campaign.voice, "foH7s9fX31wFFH2yqrFa-v4");
  applyOutboundCampaignSettings(campaign, { voice: "" });
  assert.equal(campaign.voice, "");
  const html = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  const worker = readFileSync("worker/index.ts", "utf8");
  const mainAt = html.indexOf('id="outbound-setup-subpanel-main"');
  const voiceAt = html.indexOf('id="outbound-voice"');
  const docsAt = html.indexOf('id="outbound-subpanel-documents"');
  assert.ok(mainAt >= 0 && voiceAt > mainAt && docsAt > voiceAt);
  assert.match(app, /voice: \$\("outbound-voice"\)\?\.value/);
  assert.match(worker, /voice: campaign\.voice/);
  assert.match(worker, /setup\.voice = outbound\.campaign\.voice/);
});

test("campaign advising language is hard-fixed to English (US)", () => {
  // Lee 22/12/2026: target customers speak English, Vietnamese
  // only for his testing. Create/edit/stored values all normalize
  // to en-US; only the phone prefix (+84 test) or the customer's
  // actual spoken language can change the call language.
  const campaign = createOutboundCampaign({
    id: "lang1", name: "Lang", fromNumber: "+17473468686",
    language: "vi", contacts: [],
  });
  assert.equal(campaign.language, "en-US");
  assert.equal(outboundCampaignSummary(campaign).language, "en-US");
  applyOutboundCampaignSettings(campaign, { language: "vi-VN" });
  assert.equal(campaign.language, "en-US");
  applyOutboundCampaignSettings(campaign, { language: "" });
  assert.equal(campaign.language, "en-US");
  assert.equal(outboundContactLanguage(
    { language: "vi-VN", phone: "+15592612599" }, campaign, "vi-VN"), "en-US");
  assert.equal(outboundContactLanguage(
    { language: "en-US", phone: "+84976254731" }, campaign, "en-US"), "vi-VN");
  const stored = parseOutboundStore({
    campaigns: [{ ...campaign, language: "vi-VN" }], suppression: [],
  });
  assert.equal(stored.campaigns[0].language, "en-US");
  const html = readFileSync("public/dashboard.html", "utf8");
  assert.match(html, /id="outbound-language" disabled/);
  assert.match(html, /English \(US\) — fixed/);
  assert.doesNotMatch(html, /<option value="vi-VN">Tiếng Việt<\/option>/);
  const app = readFileSync("public/app.js", "utf8");
  assert.match(app, /language: "en-US"/);
});

test("one running campaign per owner + call status colour groups", () => {
  const mk = (id: string, ownerSub: string, status: string) => ({
    ...createOutboundCampaign({ id, name: id, ownerSub, contacts: [] }),
    status: status as never,
  });
  const store = { campaigns: [mk("a", "u1", "running"), mk("b", "u1", "draft"),
    mk("c", "u2", "running")], suppression: [] };
  assert.equal(outboundBlockingRunningCampaign(store, "u1", "b")?.id, "a");
  assert.equal(outboundBlockingRunningCampaign(store, "u1", "a"), null);
  assert.equal(outboundBlockingRunningCampaign(store, "u3", "b"), null);
  assert.equal(outboundContactColorGroup("completed"), "advised");
  assert.equal(outboundContactColorGroup("no_answer"), "noanswer");
  assert.equal(outboundContactColorGroup("voicemail"), "noanswer");
  assert.equal(outboundContactColorGroup("failed"), "wrong");
  assert.equal(outboundContactColorGroup("in_progress"), "live");
  assert.equal(outboundContactColorGroup("queued"), "queued");
  const app = readFileSync("public/app.js", "utf8");
  assert.match(app, /outboundLegendAdvised/);
  assert.match(app, /anotherRunning/);
});

test("customer outcome classification for results popup", () => {
  assert.equal(outboundOutcomeFromStatus({ status: "queued", transcript: [] }), "pending");
  assert.equal(outboundOutcomeFromStatus({ status: "no_answer", transcript: [] }), "no_answer");
  assert.equal(outboundOutcomeFromStatus({ status: "failed", transcript: [] }), "wrong_number");
  assert.equal(outboundOutcomeFromStatus({ status: "opted_out", transcript: [] }), "refused");
  assert.equal(outboundOutcomeFromStatus({ status: "completed",
    transcript: [{ speaker: "contact", text: "ok", at: 1 }] }), "");
  const parsed = parseOutboundClassification(
    '[{"id":"a","outcome":"closed","note":"agreed"},{"id":"b","outcome":"bad"}]');
  assert.deepEqual(parsed, [{ id: "a", outcome: "closed", note: "agreed" }]);
  const app = readFileSync("public/app.js", "utf8");
  assert.match(app, /openOutboundResults/);
  assert.match(app, /outboundOutcomeNeedsAdvice/);
});

test("CSV upload limited to 500 contacts", () => {
  assert.equal(OUTBOUND_MAX_CONTACTS, 500);
  const rows = ["name,phone", ...Array.from({ length: 501 },
    (_, i) => `A${i},+1415555${String(1000 + i)}`)].join("\n");
  const result = previewOutboundCsv(rows);
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.error, /500 contacts/);
});

test("random gap between consecutive dials", () => {
  assert.deepEqual(normalizeOutboundDelay(30, 90),
    { delayMinSeconds: 30, delayMaxSeconds: 120 });
  assert.deepEqual(normalizeOutboundDelay(60, 300),
    { delayMinSeconds: 60, delayMaxSeconds: 300 });
  assert.equal(outboundRandomDelayMs(
    { delayMinSeconds: 0, delayMaxSeconds: 0 }), 0);
  assert.equal(outboundRandomDelayMs(
    { delayMinSeconds: 30, delayMaxSeconds: 90 }, () => 0), 30_000);
  assert.equal(outboundRandomDelayMs(
    { delayMinSeconds: 30, delayMaxSeconds: 90 }, () => 1), 90_000);
});

test("daily conversation limit 100/day resets next day", () => {
  const campaign = createOutboundCampaign({
    id: "c-daily", name: "Daily", fromNumber: "+17473468686",
    defaultTimezone: "America/Los_Angeles", contacts: [],
  });
  assert.equal(campaign.dailyCallLimit, 100);
  const now = Date.UTC(2026, 11, 21, 18, 0);
  for (let i = 0; i < 100; i++) recordOutboundConversation(campaign, now);
  assert.equal(outboundDailyLimitReached(campaign, now), true);
  assert.equal(outboundDailyLimitReached(campaign, now + 86400_000), false);
});

test("permanent Twilio block is not retried", () => {
  const preview = previewOutboundCsv(CSV);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  const campaign = createOutboundCampaign({
    id: "c-geo", name: "Geo", fromNumber: "+17473468686",
    defaultTimezone: "America/Los_Angeles", maxAttempts: 2,
    contacts: preview.preview.contacts,
  });
  campaign.status = "running";
  const contact = campaign.contacts[0];
  contact.attempts = 1;
  const result = applyOutboundStatus(campaign, contact, {
    status: "failed", now: 1_000_000,
    error: "Account not allowed to call +14155550123 " +
      "(Twilio geo permissions — enable this destination " +
      "in the Twilio console).",
  });
  assert.equal(contact.status, "failed");
  assert.equal(contact.nextAttemptAt, null);
  assert.equal(result.retryAt, null);
});

test("daily limit counts conversations only, exactly once", () => {
  const preview = previewOutboundCsv(CSV);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  const campaign = createOutboundCampaign({
    id: "c-answered", name: "Answered", fromNumber: "+17473468686",
    defaultTimezone: "America/Los_Angeles", maxAttempts: 2,
    contacts: preview.preview.contacts,
  });
  campaign.status = "running";
  const now = Date.UTC(2026, 11, 21, 18, 0);
  const wrong = campaign.contacts[0];
  wrong.attempts = 1;
  applyOutboundStatus(campaign, wrong, {
    status: "failed", now,
    error: "Account not allowed to call (Twilio geo permissions).",
  });
  assert.equal(campaign.dialsToday, 0);
  const noAnswer = campaign.contacts[1];
  noAnswer.attempts = 1;
  applyOutboundStatus(campaign, noAnswer, { status: "no-answer", now });
  assert.equal(campaign.dialsToday, 0);
  const silent = campaign.contacts[2];
  silent.attempts = 1;
  applyOutboundStatus(campaign, silent, { status: "answered", now });
  applyOutboundStatus(campaign, silent, {
    status: "completed", durationSeconds: 20, now,
  });
  assert.equal(campaign.dialsToday, 0);
  const voicemail = noAnswer;
  voicemail.attempts = 2;
  voicemail.answeredBy = "machine_end_beep";
  voicemail.transcript = [{ speaker: "contact",
    text: "Please leave a message", at: now }];
  applyOutboundStatus(campaign, voicemail, {
    status: "completed", durationSeconds: 30,
    answeredBy: "machine_end_beep", now,
  });
  assert.equal(voicemail.status, "voicemail");
  assert.equal(campaign.dialsToday, 0);
  const talked = silent;
  talked.attempts = 2;
  talked.transcript = [
    { speaker: "agent", text: "Hi, is this the restaurant?", at: now },
    { speaker: "contact", text: "Yes, speaking.", at: now },
  ];
  applyOutboundStatus(campaign, talked, { status: "answered", now });
  applyOutboundStatus(campaign, talked, {
    status: "completed", durationSeconds: 65, now,
  });
  applyOutboundStatus(campaign, talked, {
    status: "completed", durationSeconds: 65, now,
  });
  assert.equal(campaign.dialsToday, 1);
  // Legacy store: dialsToday counted every dial/answered call;
  // load recomputes it as conversations-only for the stored day.
  const legacy = parseOutboundStore(JSON.parse(JSON.stringify({
    campaigns: [{ ...campaign, dialCountVersion: undefined,
      dialsToday: 100 }],
    suppression: [],
  })));
  assert.equal(legacy.campaigns[0].dialsToday, 1);
  assert.equal(legacy.campaigns[0].dialCountVersion, 3);
});

test("delay defaults 45-120 and max floor 120", () => {
  assert.deepEqual(normalizeOutboundDelay(undefined, undefined),
    { delayMinSeconds: 45, delayMaxSeconds: 120 });
  assert.deepEqual(normalizeOutboundDelay(30, 60),
    { delayMinSeconds: 30, delayMaxSeconds: 120 });
});

test("campaign queue never dials the test contact", () => {
  const campaign = createOutboundCampaign({
    id: "c-test", name: "T", fromNumber: "+17473468686",
    defaultTimezone: "America/Los_Angeles",
    windowStart: "00:00", windowEnd: "00:00", contacts: [],
  });
  campaign.status = "running";
  const base = {
    id: "x", row: 1, name: "Test", phone: "+84976254731",
    language: "vi", purpose: "", notes: "", consent: true,
    timezone: "America/Los_Angeles", scheduledAt: null,
    status: "queued" as const, attempts: 0, nextAttemptAt: null,
    callSid: "", lastStatus: "", lastError: "", answeredBy: "",
    durationSeconds: 0, startedAt: null, endedAt: null,
    relayEndedAt: null, statusTerminalAt: null, transcript: [],
    outcome: "", outcomeNote: "", isTest: true,
  };
  assert.equal(outboundContactDue(campaign, base, Date.now()), false);
  assert.equal(outboundContactDue(campaign,
    { ...base, name: "Shop", isTest: false }, Date.now()), true);
});

test("country prefix language beats setup, +1 always English", () => {
  assert.equal(outboundContactLanguage(
    { language: "en-US", phone: "+84976254731" },
    { language: "en-US" }, "en-US"), "vi-VN");
  // Target customers speak English; Vietnamese is only for
  // Lee's testing, so a Vietnamese campaign on +1 still greets
  // in English (22/12/2026).
  assert.equal(outboundContactLanguage(
    { language: "vi-VN", phone: "+15592612599" },
    { language: "vi-VN" }, "vi-VN"), "en-US");
  assert.equal(outboundContactLanguage(
    { language: "", phone: "+819012345678" },
    { language: "vi-VN" }, "en-US"), "ja-JP");
});

test("default agent language is English by prefix; documents never decide language", () => {
  // Lee 22/12/2026 live transcript: English greeting, contact
  // "Hello?", agent switched to Vietnamese from Vietnamese
  // Documents/profile. Nothing configured -> English, even when
  // the profile fallback is Vietnamese.
  assert.equal(outboundContactLanguage(
    { language: "", phone: "+15592612599" },
    { language: "" }, "vi-VN"), "en-US");
  assert.equal(outboundContactLanguage(
    { language: "", phone: "" }, { language: "" }, "vi-VN"), "en-US");
  const preview = previewOutboundCsv(CSV);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  const contact = { ...preview.preview.contacts[0], phone: "+15592612599" };
  const ctx = outboundPromptContext({
    campaignPurpose: "giới thiệu dịch vụ",
    contact,
    language: "en-US",
    documents: [{ name: "Giới thiệu", text: "Dịch vụ trợ lý ảo cho nhà hàng." }],
  });
  assert.match(ctx, /Call language: en-US by default/);
  assert.match(ctx, /English-speaking contact = English-only replies, never Vietnamese/);
  assert.match(ctx, /ON FACTS ONLY, never on language/);
  assert.match(ctx, /translate.*reply only in English/);
});
