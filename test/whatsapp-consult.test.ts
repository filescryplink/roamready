import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const worker = readFileSync("worker/index.ts", "utf8");
const proxy = readFileSync("vercel-proxy/api/whatsapp.js", "utf8");

test("consulting line routes by receiving number to Claudef", () => {
  assert.ok(worker.includes("WHATSAPP_CONSULT_SENDER_NUMBER"));
  assert.ok(worker.includes("isConsultLine"));
  assert.ok(worker.includes("buildChatKnowledgePrompt("));
  assert.ok(worker.includes("WhatsApp consulting line"));
});

test("guest consulting replies are capped per phone per day", () => {
  assert.ok(worker.includes("whatsappConsultRate"));
  assert.ok(worker.includes("rate.count >= 20"));
});

test("proxy and direct route forward the receiving number", () => {
  assert.ok(proxy.includes("to: params.To"));
  assert.ok(worker.includes('to: field("To")'));
});

test("selecting receiving number saves even if webhook re-set fails", () => {
  assert.ok(worker.includes("Saving selection anyway"));
  assert.ok(worker.includes("only the first configured number becomes the receiving"));
});

test("consult line is chat-only, voice calls get WhatsApp guidance", () => {
  assert.ok(worker.includes("Consult line is chat-only"));
  assert.ok(worker.includes("This number is for WhatsApp chat only"));
});

test("footer shows WhatsApp consulting QR", () => {
  const home = readFileSync("public/index.html", "utf8");
  assert.ok(home.includes("https://wa.me/19302006868"));
  assert.ok(home.includes("/whatsapp-qr.png"));
  assert.ok(home.includes("Scan to chat on WhatsApp"));
});

test("Setting Chat title syncs WhatsApp consult number, not old", () => {
  const dash = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  assert.ok(dash.includes("Homepage chat setup _ Whatsapp 19302006868"));
  assert.ok(app.includes("Homepage chat setup _ Whatsapp 19302006868"));
  assert.ok(app.includes("does not apply to the old WhatsApp number"));
  assert.ok(dash.includes("https://wa.me/19302006868"));
});

test("consult line distinct from old Copilot line", () => {
  assert.ok(worker.includes("NOT the account Copilot line"));
  assert.ok(worker.includes("never ask for a LINK code"));
  assert.ok(worker.includes("RoamReady WhatsApp consultant on +1 930 200 6868"));
});

test("Setting Chat has crawl, preview, sync status", () => {
  const dash = readFileSync("public/dashboard.html", "utf8");
  const app = readFileSync("public/app.js", "utf8");
  assert.ok(dash.includes('id="chat-doc-crawl"'));
  assert.ok(app.includes('"/docs/url"'));
  assert.ok(app.includes("synced: homepage chat + WhatsApp 19302006868"));
  assert.ok(app.includes("doc-preview"));
});

test("consult chat gives 8686 hotline when asked to call", () => {
  assert.ok(worker.includes("EXCEPT when the guest asks which number to call"));
  assert.ok(worker.includes("give the call hotline +1 747 346 8686"));
});

test("consult rate/history sharded per phone for concurrency", () => {
  assert.ok(worker.includes("whatsappConsultRate:${rateKey}"));
  assert.ok(worker.includes("whatsappConsultHistory:${rateKey}"));
});

test("tech issues create ticket and alert operator WhatsApp", () => {
  assert.ok(worker.includes("supportTickets"));
  assert.ok(worker.includes("SUPPORT_ALERT_WHATSAPP"));
  assert.ok(worker.includes("forwarded it to our team right away"));
});

test("consult continuity: greet once, save every turn, quote pricing", () => {
  // Greeting/introduction only on first contact (empty history).
  assert.ok(worker.includes("history.length === 0"));
  assert.ok(worker.includes("saveConsultTurn"));
  assert.ok(worker.includes("slice(-12)"));
  assert.ok(worker.includes("NEVER re-greet or re-introduce yourself"));
  assert.ok(worker.includes("Pricing IS announced"));
  // Fallback quotes packs instead of re-introducing Romy.
  assert.ok(worker.includes("$5 = 500 credits, $10 = 1,050"));
  assert.ok(!worker.includes("Chào anh/chị, em là Romy của RoamReady"));
  // Knowledge query carries the old conversation, not only last msg.
  assert.ok(worker.includes("history.map((m) => m.content)"));
});

test("consult language hard rule: latest message language wins", () => {
  assert.ok(worker.includes("LANGUAGE (hard rule, Lee 22/12/2026)"));
  assert.ok(worker.includes("overrides stored/interface/profile/document language"));
  assert.ok(worker.includes("fallbackByLang"));
});
