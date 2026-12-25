import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  FREE_GUEST_MESSAGES,
  chatGateAllows,
  normalizeEmail,
  parseChatLeads,
  sanitizeLeadQuestions,
  searchChatLeads,
  upsertChatLead,
} from "../src/chat-leads";

test("chat leads: email validation and normalization", () => {
  assert.equal(normalizeEmail("  Visitor@Company.COM "), "visitor@company.com");
  assert.equal(normalizeEmail("not-an-email"), null);
  assert.equal(normalizeEmail("a@b"), null);
  assert.equal(normalizeEmail("a b@c.com"), null);
  assert.equal(normalizeEmail(""), null);
  assert.equal(normalizeEmail(42), null);
});

test("chat leads: gate allows 3 guest messages, then needs email or login", () => {
  assert.equal(FREE_GUEST_MESSAGES, 3);
  for (const turns of [1, 2, 3]) {
    assert.equal(
      chatGateAllows({ userTurns: turns, signedIn: false, leadUnlocked: false }),
      true,
    );
  }
  assert.equal(
    chatGateAllows({ userTurns: 4, signedIn: false, leadUnlocked: false }),
    false,
  );
  assert.equal(
    chatGateAllows({ userTurns: 99, signedIn: false, leadUnlocked: true }),
    true,
  );
  assert.equal(
    chatGateAllows({ userTurns: 99, signedIn: true, leadUnlocked: false }),
    true,
  );
});

test("chat leads: upsert dedupes by email and keeps the unlock id", () => {
  let n = 0;
  const newId = () => `lead-${++n}`;
  const first = upsertChatLead(
    [],
    { email: "a@company.com", language: "vi", questions: ["Giá sao?"] },
    1000,
    newId,
  );
  assert.equal(first.created, true);
  const again = upsertChatLead(
    first.leads,
    { email: "a@company.com", language: "en", questions: [] },
    2000,
    newId,
  );
  assert.equal(again.created, false);
  assert.equal(again.leads.length, 1);
  assert.equal(again.lead.id, first.lead.id);
  assert.equal(again.lead.submissions, 2);
  assert.deepEqual(again.lead.questions, ["Giá sao?"]);
  assert.equal(again.lead.createdAt, 1000);
  assert.equal(again.lead.updatedAt, 2000);
});

test("chat leads: questions capped, parse + search are defensive", () => {
  assert.deepEqual(
    sanitizeLeadQuestions([" a ", "", 5, "b", "c", "d"]),
    ["a", "b", "c"],
  );
  const leads = parseChatLeads([
    { id: "1", email: "A@x.com", language: "vi", questions: ["hỏi giá"], submissions: 2, createdAt: 1, updatedAt: 5 },
    { id: "2", email: "bad", createdAt: 1, updatedAt: 9 },
    "junk",
  ]);
  assert.equal(leads.length, 1);
  assert.equal(searchChatLeads(leads, "giá").length, 1);
  assert.equal(searchChatLeads(leads, "a@x").length, 1);
  assert.equal(searchChatLeads(leads, "zzz").length, 0);
});

test("popup chat: (+) new chat button and email gate markup + logic", async () => {
  const home = await readFile("public/index.html", "utf8");
  const css = await readFile("public/home.css", "utf8");
  const js = await readFile("public/home.js", "utf8");
  assert.match(home, /id="home-chat-new"[^>]*aria-label="New chat"/);
  assert.match(home, /id="home-chat-email-gate"[^>]*hidden/);
  assert.match(home, /id="home-chat-email" type="email"/);
  assert.match(css, /\.home-chat-email-gate\{/);
  assert.match(js, /var FREE_GUEST_MESSAGES = 3;/);
  assert.match(js, /roamreadyChatGuestCount/);
  assert.match(js, /roamreadyChatLeadId/);
  assert.match(js, /fetch\("\/api\/home-chat\/email"/);
  assert.match(js, /function startNewChat\(\)/);
  assert.match(js, /email_required/);
  for (const lang of ["en", "vi", "ja", "ko", "zh", "es", "fr", "de", "pt", "hi"]) {
    assert.match(js, new RegExp(`\\b${lang}: \\{ open:[^}]*newChat:`), lang);
  }
});

test("worker: email gate endpoints, admin-only lead list, Turso table", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  const turso = await readFile("src/turso.ts", "utf8");
  assert.match(worker, /url\.pathname === "\/api\/home-chat\/email"/);
  assert.match(worker, /forward\("\/chat-leads\/submit"/);
  assert.match(worker, /code: "email_required"/);
  assert.match(worker, /url\.pathname === "\/api\/admin\/chat-leads"/);
  assert.match(worker, /path === "\/admin\/chat-leads" \|\| path === "\/admin\/chat-leads\/delete"/);
  assert.match(turso, /CREATE TABLE IF NOT EXISTS chat_leads/);
  assert.match(worker, /\/api\/chat-lead-sheet/);
  assert.match(worker, /sheetSynced/);
});

test("setting: Email sub-tab in sidebar, mobile menu and panel", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  assert.match(html, /id="setting-nav-email" data-setting-section="email"[^>]*aria-controls="setting-panel-email"/);
  assert.match(html, /id="setting-panel-email" data-setting-panel="email" aria-labelledby="setting-nav-email" hidden/);
  assert.match(html, /data-mobile-setting-section="email"/);
  assert.match(html, /id="email-leads-list"/);
  assert.match(html, /id="email-leads-export"/);
  assert.match(js, /const SETTING_SECTIONS = \["users", "chat", "email", "logs", "whatsapp", "call", "payment", "telegram", "maintenance"\]/);
  // Opening Email restores the saved Leads/Sender/Reports subtab
  // (reload persistence) instead of always loading Leads.
  assert.match(js, /if \(name === "email"\) selectEmailSubtab\(emailSubTab\);/);
  assert.match(js, /if \(name === "leads"\) loadEmailLeads\(\);/);
  assert.match(js, /\/api\/admin\/chat-leads\?/);
  assert.match(js, /"tabEmail": "Email"/);
});
