import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  applyPhoneSetup,
  defaultPhoneSetup,
  maskPhoneNumber,
  normalizePhoneNumber,
  parsePhoneSetup,
  validatePhoneSetup,
} from "../src/phone-setup";
import { buildTwiml } from "../src/twiml";
import { adminAccess } from "../src/users";
import type { Config } from "../src/config";

const baseConfig = {
  publicWsUrl: "wss://roamready.example/relay",
  relayLanguage: "en-US",
  relayTtsProvider: "ElevenLabs",
  relayVoice: "",
  relayTranscriptionProvider: "Deepgram",
  welcomeGreeting: "Default greeting.",
} as Config;

test("phone setup: valid number normalized, empty allowed", () => {
  assert.equal(normalizePhoneNumber("+1 (415) 555-0123"), "+14155550123");
  assert.equal(normalizePhoneNumber(""), "");
  const check = validatePhoneSetup({
    phoneNumber: "+84 912 345 678",
    voice: "cgSgspJ2msm6clMCkdW9-v4",
    language: "vi-VN",
    greeting: "Xin chào!",
  });
  assert.equal(check.ok, true);
  if (check.ok) assert.equal(check.setup.phoneNumber, "+84912345678");
});

test("phone setup: invalid number/voice/language/greeting blocked", () => {
  for (const bad of ["4155550123", "+0123", "abc", "+1", "+1415555012345678"]) {
    assert.equal(normalizePhoneNumber(bad), null, bad);
    assert.equal(validatePhoneSetup({ phoneNumber: bad }).ok, false, bad);
  }
  assert.equal(validatePhoneSetup({ voice: "not-a-voice" }).ok, false);
  assert.equal(validatePhoneSetup({ language: "fr-FR" }).ok, false);
  assert.equal(validatePhoneSetup({ greeting: "x".repeat(301) }).ok, false);
});

test("phone setup: only admin may save (401 signed out, 403 user)", () => {
  const admins = "breaths.bale@gmail.com,vaytaichinh.top@gmail.com";
  assert.deepEqual(adminAccess(null, admins, false), { ok: false, status: 401 });
  assert.deepEqual(
    adminAccess({ email: "user@example.com" }, admins, true),
    { ok: false, status: 403 },
  );
  assert.equal(adminAccess({ email: "breaths.bale@gmail.com" }, admins, true).ok, true);
});

test("phone setup: saved voice/language/greeting reach TwiML, escaped", () => {
  const setup = {
    ...defaultPhoneSetup(),
    phoneNumber: "+14155550123",
    voice: "foH7s9fX31wFFH2yqrFa-v4",
    language: "vi-VN" as const,
    greeting: 'Xin chào & "RoamReady" <demo>',
    version: 3,
    updatedAt: 1,
  };
  const twiml = buildTwiml(applyPhoneSetup(baseConfig, setup));
  assert.match(twiml, /voice="foH7s9fX31wFFH2yqrFa-v4"/);
  assert.match(twiml, /language="vi-VN"/);
  assert.match(twiml, /welcomeGreeting="Xin chào &amp; &quot;RoamReady&quot; &lt;demo&gt;"/);
  // Default setup keeps env config untouched.
  const plain = buildTwiml(applyPhoneSetup(baseConfig, defaultPhoneSetup()));
  assert.match(plain, /language="en-US"/);
  assert.match(plain, /welcomeGreeting="Default greeting\."/);
  assert.doesNotMatch(plain, /voice=/);
});

test("phone setup: stored JSON round-trips, garbage falls back, mask hides number", () => {
  const stored = {
    phoneNumber: "+14155550123",
    voice: "",
    language: "en-US",
    greeting: "",
    version: 2,
    updatedAt: 123,
  };
  assert.deepEqual(parsePhoneSetup(stored), { ...defaultPhoneSetup(), ...stored });
  assert.deepEqual(parsePhoneSetup({ phoneNumber: "bad" }), defaultPhoneSetup());
  assert.deepEqual(parsePhoneSetup(null), defaultPhoneSetup());
  assert.equal(maskPhoneNumber("+14155550123"), "+1•••••123");
  assert.equal(maskPhoneNumber(""), "");
});

test("dashboard: login cluster in header, phone card with copy + health", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const header = html.slice(html.indexOf("<header>"), html.indexOf("</header>"));
  assert.match(header, /id="google-signin"/);
  assert.match(header, /id="sign-out"/);
  assert.match(header, /id="status"/);
  const knowledgeCard = html.slice(html.indexOf("Your knowledge"), html.indexOf("Phone number setup"));
  assert.doesNotMatch(knowledgeCard, /id="google-signin"/);
  assert.match(html, /Phone number setup/);
  assert.match(html, /id="copy-webhook"/);
  assert.match(html, /id="phone-health-btn"/);
  const js = await readFile("public/app.js", "utf8");
  assert.match(js, /navigator\.clipboard\.writeText/);
  assert.match(js, /\/api\/phone-setup/);
  assert.match(js, /location\.origin \+ "\/twiml"/);
  // Top tab menu: tablist semantics, hash routing, keyboard support.
  assert.match(html, /role="tablist"/);
  for (const tab of ["live", "knowledge", "phone"]) {
    assert.match(html, new RegExp(`data-tab="${tab}"`));
    assert.match(html, new RegExp(`data-panel="${tab}"`));
  }
  assert.match(html, /aria-selected="true"/);
  assert.match(js, /activateTab/);
  assert.match(js, /ArrowRight/);
  assert.match(js, /roamreadyTab/);
  // Knowledge tab separates private user knowledge from admin system knowledge.
  assert.match(html, /Your knowledge/);
  assert.match(html, /System knowledge — real phone calls/);
  assert.match(html, /ADMIN ONLY/);
  // One AI agent block per scope carries identity + tone + language + voice.
  for (const scope of ["user", "system"]) {
    for (const field of ["agent-name", "company-name", "address", "website",
      "contact-phone", "greeting", "tone", "language", "voice",
      "doc-file", "doc-url", "doc-list", "summarize", "summary", "test-question"]) {
      assert.ok(html.includes(`id="${scope}-${field}"`), `${scope}-${field}`);
    }
  }
  // Demo eSIM account and its checklist are gone; phone setup no longer
  // duplicates voice/language/greeting configuration.
  assert.doesNotMatch(html, /Demo eSIM|SIMULATED|checklist/i);
  assert.doesNotMatch(html, /id="phone-voice"|id="phone-language"|id="phone-greeting"/);
  assert.doesNotMatch(js, /Demo eSIM|SIMULATED|checklist/i);
});

test("purchased numbers: tick one inbound number, no manual phone field", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  // Manual Phone number field removed from Phone overview.
  assert.doesNotMatch(html, /id="phone-number"/);
  assert.doesNotMatch(js, /\$\("phone-number"\)/);
  // Single-choice radio per purchased number, checked = current main,
  // selecting attaches the /twiml webhook via the select API and the
  // previous number is deselected by the radio group + reload.
  assert.match(js, /radio\.type = "radio"/);
  assert.match(js, /radio\.name = "inbound-number"/);
  assert.match(js, /radio\.checked = isSelected/);
  assert.match(js, /n\.phoneNumber === selectedInboundNumber/);
  assert.match(js, /\/api\/phone-setup\/numbers\/select/);
  assert.match(js, /receivingCalls/);
  assert.match(js, /Đang nhận cuộc gọi của khách/);
  // Header guides admin to Find & buy; empty state has no duplicate button.
  assert.match(js, /goFindNumber/);
  assert.doesNotMatch(js, /selectPhoneSection\("find", true\)/);
});

test("purchased numbers: purchase time, owned duration, renewal, usage details", async () => {
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  for (const key of ["ownedPurchased", "ownedOwnedFor", "ownedRenewal",
    "ownedRent", "ownedWebhook", "ownedLastCall", "ownedNoCalls"]) {
    assert.match(js, new RegExp(key));
  }
  assert.match(js, /Ngày mua/);
  assert.match(js, /Gia hạn tiếp theo \(ước tính\)/);
  assert.match(js, /owned-details/);
  assert.match(js, /n\.usage/);
  assert.match(js, /Intl\.DateTimeFormat\(uiLang/);
  assert.match(css, /\.owned-details\{[^}]*grid-template-columns/);
});

test("owned number helpers: country, date normalize, renewal, owned days", async () => {
  const { countryForPhoneNumber, normalizeTwilioDate, estimateNextRenewal, ownedDays } =
    await import("../src/twilio-numbers");
  assert.equal(countryForPhoneNumber("+14155550100"), "US");
  assert.equal(countryForPhoneNumber("+84901234567"), "VN");
  assert.equal(countryForPhoneNumber("+999123456"), "");
  assert.equal(normalizeTwilioDate("Mon, 14 Dec 2026 08:00:00 +0000"),
    "2026-12-14T08:00:00.000Z");
  assert.equal(normalizeTwilioDate("not a date"), "");
  const bought = "2026-11-14T08:00:00.000Z";
  const now = Date.parse("2026-12-20T00:00:00Z");
  assert.equal(ownedDays(bought, now), 35);
  assert.equal(new Date(estimateNextRenewal(bought, now)!).toISOString(),
    "2027-01-14T08:00:00.000Z");
  assert.equal(estimateNextRenewal("", now), null);
});
