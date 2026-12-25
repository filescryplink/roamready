import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  appendConsultTurns,
  appendWhatsAppMessage,
  configuredWhatsAppSender,
  consultCustomers,
  consultDayKey,
  consultHistoryChunk,
  deleteSmsInboxEntries,
  detectVerificationCode,
  mergeConsultHistory,
  parseConsultTurns,
  parseWhatsAppInbox,
  updateConsultIndex,
  vnTodayStart,
  whatsappContacts,
  type WhatsAppInboxMessage,
} from "../src/messages";

const html = readFileSync("public/dashboard.html", "utf8");
const app = readFileSync("public/app.js", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");

test("messages: verification code detection (WhatsApp/OTP formats)", () => {
  assert.equal(
    detectVerificationCode(
      "Your WhatsApp code: 123-456. Don't share this code with others."),
    "123456");
  assert.equal(
    detectVerificationCode("Mã xác thực của bạn là 482913. Hết hạn sau 5 phút."),
    "482913");
  assert.equal(detectVerificationCode("Your OTP is 7788"), "7788");
  assert.equal(
    detectVerificationCode("Verification code 99887766 for RoamReady"),
    "99887766");
  assert.equal(detectVerificationCode("Use code 123 456 to continue"), "123456");
  assert.equal(detectVerificationCode("482913"), "482913");
  // Ordinary messages must not be badged.
  assert.equal(detectVerificationCode("Call me at +1 747 346 8686 tomorrow"), null);
  assert.equal(detectVerificationCode("Your rent is $1.15, due Jan 17, 2027"), null);
  assert.equal(detectVerificationCode("Thanks! See you at 17:00."), null);
  assert.equal(detectVerificationCode(""), null);
  assert.equal(detectVerificationCode(null), null);
});

function waMsg(id: string, at = Date.now()): WhatsAppInboxMessage {
  return {
    id, ownerSub: "sub-1", direction: "in", from: "+84912345678",
    to: "+17473468686", body: "hello", profileName: "Lee",
    channel: "twilio", creditsCharged: 0, at,
  };
}

test("messages: WhatsApp inbox dedupes by id and caps at 200", () => {
  let inbox = appendWhatsAppMessage([], waMsg("SM1"))!;
  assert.equal(inbox.length, 1);
  assert.equal(appendWhatsAppMessage(inbox, waMsg("SM1")), null);
  inbox = appendWhatsAppMessage(inbox, waMsg("SM2", Date.now() + 2))!;
  assert.deepEqual(inbox.map((m) => m.id), ["SM2", "SM1"]);
  const many = Array.from({ length: 250 }, (_, i) => waMsg(`SM${i}`));
  assert.equal(parseWhatsAppInbox(many).length, 200);
  assert.deepEqual(parseWhatsAppInbox("junk"), []);
  assert.equal(parseWhatsAppInbox([{ id: "x", direction: "out" }])[0].direction, "out");
  const old = waMsg("OLD", Date.now() - 31 * 24 * 60 * 60 * 1000);
  assert.equal(parseWhatsAppInbox([old]).length, 0);
});

test("messages: WhatsApp sender only counts when explicitly configured", () => {
  assert.equal(configuredWhatsAppSender(undefined), "");
  assert.equal(configuredWhatsAppSender(""), "");
  assert.equal(configuredWhatsAppSender("+1 747 346 8686"), "+17473468686");
  assert.equal(configuredWhatsAppSender("123"), "");
});

test("messages: Messages is a Phone setup sub-tab holding SMS + WhatsApp", () => {
  // Not a main tab anymore (desktop or mobile).
  assert.doesNotMatch(html, /id="tab-messages" data-tab="messages"/);
  assert.doesNotMatch(html, /data-mobile-tab="messages"/);
  assert.doesNotMatch(html, /data-panel="messages"/);
  // Phone setup sidebar sub-tab + mobile phone submenu entry.
  assert.match(html, /id="phone-nav-messages" data-phone-section="messages"/);
  assert.match(html, /data-mobile-phone-section="messages"/);
  assert.match(html, /id="phone-panel-messages" data-phone-panel="messages"/);
  // SMS moved, not duplicated: exactly one sms inbox/send form.
  assert.equal(html.match(/id="unified-inbox"/g)?.length, 1);
  assert.doesNotMatch(html, /id="sms-inbox"/);
  assert.doesNotMatch(html, /id="wa-inbox"/);
  assert.equal(html.match(/id="sms-send"/g)?.length, 1);
  assert.match(html, /data-msg-filter="all"/);
  assert.match(html, /data-msg-filter="sms"/);
  assert.match(html, /data-msg-filter="whatsapp"/);
  assert.match(html, /id="messages-refresh"/);
  // WhatsApp send form removed from UI (backend kept); only 2 sub-tabs.
  assert.doesNotMatch(html, /id="wa-send"/);
  assert.doesNotMatch(html, /data-msg-tab="whatsapp"/);
  assert.match(html, /data-phone-section="messages" data-i18n="tabMessages"/);
  assert.ok(html.indexOf('id="phone-panel-messages"') > html.indexOf('id="panel-phone"'));
  assert.ok(html.indexOf('id="phone-panel-messages"') < html.indexOf('id="panel-billing"'));
  assert.ok(html.indexOf('id="unified-inbox"') > html.indexOf('id="phone-panel-messages"'));
  assert.ok(html.indexOf('id="unified-inbox"') < html.indexOf('id="sms-send"'));
  assert.match(app, /"live", "knowledge", "phone", "billing", "setting"/);
  assert.match(app, /"overview", "owned", "find", "messages", "call", "forwarding"/);
  assert.match(app, /"tabMessages": "Messages"/);
  assert.match(app, /"tabMessages": "Tin nhắn"/);
  assert.match(app, /verificationCode/);
  assert.match(app, /smsCodeCopy/);
  assert.match(worker, /detectVerificationCode\(r\.body\)/);
  assert.match(worker, /whatsapp_sender_not_configured/);
  assert.match(worker, /"whatsappInbox"/);
});

test("messages: unified inbox merges SMS + WhatsApp, newest first, filterable", () => {
  assert.match(app, /function mergeMessages\(smsList, waList, filter\)/);
  assert.match(app, /channel: "sms"/);
  assert.match(app, /channel: "whatsapp"/);
  assert.match(app, /sort\(\(a, b\) => \(b\.at \|\| 0\) - \(a\.at \|\| 0\)\)/);
  assert.match(app, /m\.channel === filter/);
  assert.match(app, /"allMessages": "All messages"/);
  assert.match(app, /"allMessages": "Tất cả tin nhắn"/);
  assert.match(app, /messages-refresh/);
  assert.doesNotMatch(app, /sms-inbox|wa-inbox/);
});

test("messages: sub-tabs switch client-side without reload", () => {
  assert.match(html, /data-msg-tab="inbox"/);
  assert.match(html, /data-msg-tab="sms"/);
  assert.match(html, /id="msg-panel-inbox" data-msg-panel="inbox"/);
  assert.match(html, /id="msg-panel-sms" data-msg-panel="sms"[^>]*hidden/);
  assert.doesNotMatch(html, /msg-panel-whatsapp/);
  assert.match(app, /"inboxTab": "Inbox"/);
  assert.match(app, /"inboxTab": "Nhận tin nhắn"/);
  assert.match(app, /MSG_TABS = \["inbox", "sms"\]/);
  assert.match(app, /m\.direction !== "out"/);
  assert.match(app, /function selectMsgTab\(name, focus\)/);
  assert.match(app, /panel\.hidden = panel\.dataset\.msgPanel !== name/);
  assert.match(app, /ArrowRight/);
  // Inboxes fetch on first open only; Refresh refetches both.
  assert.match(app, /messagesLoadedOnce/);
  assert.match(app, /name === "messages" && !messagesLoadedOnce/);
});

test("messages: Delete SMS clears only the caller's scope, idempotent", () => {
  const inbox = [
    { sid: "a", ownerSub: "sub-1" },
    { sid: "b", ownerSub: "sub-2" },
    { sid: "c", ownerSub: "" },
    { sid: "d" },
    { sid: "e", ownerSub: "sub-1" },
  ];
  // Regular user: own entries only; unowned + others stay.
  const user = deleteSmsInboxEntries(inbox, "sub-1", false);
  assert.equal(user.deleted, 2);
  assert.deepEqual(user.inbox.map((m) => m.sid), ["b", "c", "d"]);
  // Admin: own + unowned (as shown in admin inbox); others stay.
  const admin = deleteSmsInboxEntries(inbox, "sub-1", true);
  assert.equal(admin.deleted, 4);
  assert.deepEqual(admin.inbox.map((m) => m.sid), ["b"]);
  // Idempotent: second call deletes nothing.
  const again = deleteSmsInboxEntries(admin.inbox, "sub-1", true);
  assert.equal(again.deleted, 0);
  assert.deepEqual(again.inbox.map((m) => m.sid), ["b"]);
  assert.equal(deleteSmsInboxEntries([], "sub-1", true).deleted, 0);
});

test("messages: Delete SMS button next to Refresh with inline confirm", () => {
  assert.match(html, /id="messages-refresh"[\s\S]*?id="sms-delete" class="ghost-btn danger-btn" data-i18n="smsDelete" disabled/);
  assert.match(html, /id="sms-delete-confirm" hidden/);
  assert.match(html, /id="sms-delete-confirm-btn" class="ghost-btn danger-btn"/);
  assert.match(html, /id="sms-delete-cancel-btn"/);
  assert.match(html, /id="sms-delete-status"/);
  assert.match(app, /"smsDelete": "Delete SMS"/);
  assert.match(app, /"smsDelete": "Xóa SMS"/);
  assert.match(app, /Delete all SMS messages in your inbox\? WhatsApp messages are kept\./);
  assert.match(app, /Xóa tất cả tin SMS trong hộp thư đến\? Tin WhatsApp vẫn được giữ\./);
  assert.match(app, /btn\.disabled = !smsInboxCache\.length/);
  assert.match(app, /\/api\/phone-setup\/sms\/delete/);
  assert.match(app, /smsInboxCache = \[\];\s*renderUnifiedInbox\(\);/);
  assert.doesNotMatch(app, /confirm\(t\("smsDeleteConfirm"\)\)/);
  // Backend: scoped delete action, WhatsApp storage untouched.
  assert.match(worker, /"\/api\/phone-setup\/sms\/delete"/);
  assert.match(worker, /action === "delete"/);
  assert.match(worker, /deleteSmsInboxEntries\(inbox, session\.sub, isAdmin\)/);
  assert.match(worker, /deleted: result\.deleted/);
});

test("messages: owned numbers load eagerly, delete confirm hidden by default", () => {
  const css = readFileSync("public/styles.css", "utf8");
  // Eager load in renderPhoneSetup for both admin and regular user,
  // not gated on opening the owned/messages section.
  assert.match(app, /if \(keysReady\) loadOwnedNumbers\(\);/);
  assert.match(app, /if \(twilioKeysReady\) loadOwnedNumbers\(\);/);
  // Cache state declared before selectPhoneSection init call.
  const phoneInit = app.indexOf("selectPhoneSection(phoneSection, false);",
    app.indexOf("let ownedNumbersCache = [];"));
  assert.ok(app.indexOf("let ownedLoadedAt = 0;") < phoneInit);
  assert.ok(app.indexOf("let ownedNumbersCache = [];") < phoneInit);
  // .btn-row display:flex must not override the hidden attribute.
  assert.match(css, /\.btn-row\[hidden\]\{display:none\}/);
  assert.match(html, /id="sms-delete-confirm" hidden/);
});

test("messages: Send SMS character counter always visible, live limits", () => {
  const css = readFileSync("public/styles.css", "utf8");
  // Counter sits under the Message textarea with a non-empty default,
  // not in the send-actions column.
  assert.match(html,
    /id="sms-body"[^>]*><\/textarea>\s*<span class="sms-counter" id="sms-counter"[^>]*>0\/160 characters · 1 segment\(s\) · 3 credits<\/span>/);
  assert.ok(html.indexOf('id="sms-counter"') < html.indexOf('id="sms-send"'));
  assert.match(css, /\.sms-counter\{display:block;margin-top:6px;text-align:right/);
  // i18n formats en+vi, live update on body + destination input.
  assert.match(app,
    /"smsCounter": "\{chars\}\/\{limit\} characters · \{segments\} segment\(s\) · \{credits\} credits"/);
  assert.match(app,
    /"smsCounter": "\{chars\}\/\{limit\} ký tự · \{segments\} segment · \{credits\} credits"/);
  assert.match(app, /\$\("sms-body"\)\.addEventListener\("input", updateSmsCounter\)/);
  assert.match(app, /\$\("sms-to"\)\.addEventListener\("input", updateSmsCounter\)/);
  assert.match(app, /updateSmsCounter\(\);\n\n\/\* --- WhatsApp/);
  // Extract the client counter logic and check limit/segment math
  // against the server rules (160/153 GSM-7, 70/67 UCS-2).
  const start = app.indexOf("const SMS_GSM7_BASIC");
  const end = app.indexOf("function renderSmsFromOptions");
  assert.ok(start > 0 && end > start);
  const smsCounterInfo = new Function(
    app.slice(start, end) + "\nreturn smsCounterInfo;")() as
    (body: string) => { chars: number; limit: number; segments: number;
      encoding: string };
  assert.deepEqual(smsCounterInfo(""),
    { chars: 0, limit: 160, segments: 1, encoding: "GSM-7" });
  assert.deepEqual(smsCounterInfo("Hello"),
    { chars: 5, limit: 160, segments: 1, encoding: "GSM-7" });
  assert.deepEqual(smsCounterInfo("a".repeat(200)),
    { chars: 200, limit: 306, segments: 2, encoding: "GSM-7" });
  assert.deepEqual(smsCounterInfo("a".repeat(307)),
    { chars: 307, limit: 459, segments: 3, encoding: "GSM-7" });
  // GSM extension chars count 2 units toward the limit.
  assert.deepEqual(smsCounterInfo("€".repeat(81)),
    { chars: 162, limit: 306, segments: 2, encoding: "GSM-7" });
  // Vietnamese accents switch to UCS-2: 70 single, 67/part.
  assert.deepEqual(smsCounterInfo("Xin chào bạn"),
    { chars: 12, limit: 70, segments: 1, encoding: "UCS-2" });
  assert.deepEqual(smsCounterInfo("ă".repeat(100)),
    { chars: 100, limit: 134, segments: 2, encoding: "UCS-2" });
  assert.deepEqual(smsCounterInfo("😀".repeat(36)),
    { chars: 72, limit: 134, segments: 2, encoding: "UCS-2" });
});

test("messages: Send SMS form aligned, mobile responsive", () => {
  const css = readFileSync("public/styles.css", "utf8");
  // From/To share one aligned row; Message + actions span full width.
  assert.match(html, /class="sms-field sms-from-field"/);
  assert.match(html, /class="sms-field sms-to-field"/);
  assert.match(css,
    /\.sms-send-grid\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\);gap:14px/);
  assert.match(css, /\.sms-body-field\{grid-column:1\/-1\}/);
  assert.match(css,
    /\.sms-send-grid select,\.sms-send-grid input\{width:100%;height:52px;min-height:52px/);
  assert.match(css, /\.sms-send-actions\{grid-column:1\/-1;display:flex;justify-content:flex-end/);
  // Mobile: single column, 16px fields (no iOS zoom), full-width send.
  assert.match(css, /@media \(max-width:640px\)\{[\s\S]*?\.sms-send-grid\{grid-template-columns:minmax\(0,1fr\);gap:12px/);
  assert.match(css, /\.sms-send-grid select,\.sms-send-grid input,\.sms-body\{font-size:16px\}/);
  assert.match(css, /\.sms-send-actions \.primary-btn\{flex:1 1 auto;width:100%;min-height:54px/);
  assert.match(css,
    /#phone-panel-messages \.msg-tabbar\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
});

test("whatsapp contacts export: dedupe, latest name, country", () => {
  const msg = (partial: Partial<WhatsAppInboxMessage>): WhatsAppInboxMessage => ({
    id: "", ownerSub: "", direction: "in", from: "", to: "+19302006868",
    body: "hi", profileName: "", channel: "twilio", creditsCharged: 0,
    at: 0, ...partial,
  });
  const contacts = whatsappContacts([
    msg({ from: "+84976254731", profileName: "Lee", at: 1000 }),
    msg({ from: "+84976254731", profileName: "Ba Le Van", at: 3000 }),
    msg({ from: "+14165550123", profileName: "Toronto", at: 2000 }),
    msg({ from: "+14155550123", profileName: "", at: 4000 }),
    msg({ from: "+447911123456", profileName: "London", at: 500,
      to: "+17473468686" }),
    // Outbound and malformed rows never become contacts.
    msg({ from: "+19302006868", direction: "out", at: 9000 }),
    msg({ from: "not-a-number", at: 9000 }),
  ]);
  assert.equal(contacts.length, 4);
  const vn = contacts.find((c) => c.phone === "+84976254731");
  assert.equal(vn?.name, "Ba Le Van");
  assert.equal(vn?.country, "VN");
  assert.equal(vn?.callingCode, "84");
  assert.equal(vn?.messageCount, 2);
  assert.equal(vn?.firstAt, 1000);
  assert.equal(vn?.lastAt, 3000);
  assert.equal(contacts.find((c) => c.phone === "+14165550123")?.country, "CA");
  assert.equal(contacts.find((c) => c.phone === "+14155550123")?.country, "US");
  assert.equal(contacts.find((c) => c.phone === "+447911123456")?.country, "GB");
  // Newest contact first.
  assert.equal(contacts[0].phone, "+14155550123");
  // UI + API wiring.
  assert.ok(html.includes('id="wa-export-contacts"'));
  assert.ok(app.includes("/api/phone-setup/whatsapp/contacts"));
  assert.ok(app.includes("roamready-whatsapp-contacts-"));
  assert.ok(worker.includes('action === "contacts"'));
  assert.ok(
    worker.indexOf('action === "contacts"') >
      worker.indexOf('path === "/phone/whatsapp"'),
    "contacts action must be in the WhatsApp handler, not SMS");
  assert.ok(worker.includes("/api/phone-setup/whatsapp/contacts"));
});

test("whatsapp 6868 customers: grouping, consult line only, index merge", () => {
  const msg = (partial: Partial<WhatsAppInboxMessage>): WhatsAppInboxMessage => ({
    id: "", ownerSub: "", direction: "in", from: "", to: "+19302006868",
    body: "hi", profileName: "", channel: "twilio", creditsCharged: 0,
    at: 0, ...partial,
  });
  const customers = consultCustomers([
    msg({ from: "+84976254731", profileName: "Lee", body: "gia?", at: 1000 }),
    msg({ from: "+84976254731", profileName: "Ba Le Van", body: "ok", at: 3000 }),
    msg({ from: "+14155550123", body: "pricing", at: 2000 }),
    // Copilot line, outbound and malformed rows never appear.
    msg({ from: "+447911123456", to: "+17473468686", at: 9000 }),
    msg({ from: "+19302006868", direction: "out", at: 9000 }),
    msg({ from: "not-a-number", at: 9000 }),
  ], "19302006868", {
    // Aged out of the inbox cap: still listed from the index.
    "6591234567": { phone: "+6591234567", name: "SG guest",
      messageCount: 4, firstAt: 500, lastAt: 4000, lastPreview: "thanks" },
    "84976254731": { phone: "+84976254731", name: "",
      messageCount: 5, firstAt: 900, lastAt: 2500, lastPreview: "old" },
  });
  assert.deepEqual(customers.map((c) => c.phone),
    ["+6591234567", "+84976254731", "+14155550123"]);
  const vn = customers[1];
  assert.equal(vn.name, "Ba Le Van");
  assert.equal(vn.messageCount, 5);
  assert.equal(vn.firstAt, 900);
  assert.equal(vn.lastAt, 3000);
  assert.equal(vn.lastPreview, "ok");
});

test("whatsapp 6868 history: merge dedupes, stamped turns persist capped", () => {
  const msg = (body: string, at: number): WhatsAppInboxMessage => ({
    id: "", ownerSub: "", direction: "in", from: "+84976254731",
    to: "+19302006868", body, profileName: "Lee", channel: "twilio",
    creditsCharged: 0, at,
  });
  const prompt = parseConsultTurns([
    { role: "user", content: "gia sao?" },
    { role: "assistant", content: "From $5." },
    { role: "user", content: "ok cam on" },
    { role: "assistant", content: "Da, anh can gi nua?" },
    { role: "bogus", content: "x" },
  ]);
  const stamped = appendConsultTurns([], "ok cam on", "Da, anh can gi nua?",
    3000, 3100);
  const turns = mergeConsultHistory(
    [msg("hello", 500), msg("gia sao?", 1000), msg("ok cam on", 3000)],
    prompt, stamped);
  assert.deepEqual(turns.map((t) => [t.role, t.content, t.at]), [
    ["user", "hello", 500],
    ["user", "gia sao?", 0],
    ["assistant", "From $5.", 0],
    ["user", "ok cam on", 3000],
    ["assistant", "Da, anh can gi nua?", 3100],
  ]);
  // Cap: last 200 turns kept.
  let many = stamped;
  for (let i = 0; i < 150; i++) {
    many = appendConsultTurns(many, `q${i}`, `a${i}`, 4000 + i, 4001 + i);
  }
  assert.equal(many.length, 200);
  assert.equal(many[many.length - 1].content, "a149");
  // Index update accumulates count, keeps firstAt, latest preview.
  const idx = updateConsultIndex(
    updateConsultIndex(null, "84976254731", "Lee", "gia?", 1000),
    "84976254731", "", "ok", 3000);
  assert.equal(idx["84976254731"].messageCount, 2);
  assert.equal(idx["84976254731"].name, "Lee");
  assert.equal(idx["84976254731"].firstAt, 1000);
  assert.equal(idx["84976254731"].lastPreview, "ok");
});

test("setting chat: tab1 setup main, whatsapp 6868 tab 2-col compact", () => {
  const css = readFileSync("public/styles.css", "utf8");
  // Sub-tabs: Setup (existing content) first/main, WhatsApp second.
  assert.ok(html.indexOf('data-chat-subtab="setup"') <
    html.indexOf('data-chat-subtab="whatsapp"'));
  assert.match(html, /id="chat-subtab-setup"[^>]*aria-selected="true"/);
  assert.ok(html.includes('data-chat-panel="setup"'));
  assert.ok(html.includes('data-chat-panel="whatsapp" hidden'));
  assert.ok(html.includes('id="wa6868-search"'));
  assert.ok(html.includes('id="wa6868-list"'));
  assert.ok(html.includes('id="wa6868-history"'));
  // Default Tab 1, persisted across reload.
  assert.ok(app.includes('"roamreadyChatSubTab"'));
  assert.ok(app.includes(': "setup";'));
  assert.ok(app.includes('if (name === "chat") selectChatSubtab(chatSubTab);'));
  assert.ok(app.includes("/api/admin/whatsapp-consult/customers"));
  assert.ok(app.includes("/api/admin/whatsapp-consult/history?phone="));
  // Compact 2 columns, mobile stacks without horizontal overflow.
  assert.match(css,
    /\.wa6868-layout\{display:grid;grid-template-columns:minmax\(180px,260px\) minmax\(0,1fr\);gap:8px/);
  assert.match(css,
    /@media \(max-width:640px\)\{[\s\S]*?\.wa6868-layout\{grid-template-columns:minmax\(0,1fr\);height:auto\}/);
  assert.match(css, /\.wa6868-bubble\.assistant\{justify-self:end/);
  // Server: admin-only endpoints both layers + best-effort stamped save.
  assert.ok(worker.includes('"/api/admin/whatsapp-consult/customers"'));
  assert.ok(worker.includes('path === "/admin/whatsapp-consult/customers"'));
  assert.ok(worker.includes('path === "/admin/whatsapp-consult/history"'));
  assert.ok(worker.includes("whatsappConsultTurns:"));
  assert.ok(worker.includes("whatsappConsultCustomers"));
  assert.ok(worker.includes("must never break"));
  // i18n en/vi + asset version.
  assert.ok(app.includes('"chatTabWhatsapp6868": "WhatsApp 6868 customers"'));
  assert.ok(app.includes('"chatTabWhatsapp6868": "Khách WhatsApp 6868"'));
  assert.match(html, /app\.js\?v=20261224directweb5/);
  assert.match(html, /styles\.css\?v=20261224directweb5/);
});

test("whatsapp 6868 scroll: sidebar scrolls, history loads today then older by day", () => {
  const css = readFileSync("public/styles.css", "utf8");
  // VN day math: 2026-12-23 10:00 VN = 03:00 UTC.
  const now = Date.UTC(2026, 11, 23, 3, 0);
  const todayStart = vnTodayStart(now);
  assert.equal(todayStart, Date.UTC(2026, 11, 22, 17, 0));
  assert.equal(consultDayKey(now), consultDayKey(todayStart));
  assert.equal(consultDayKey(todayStart - 1), consultDayKey(now) - 1);
  assert.equal(consultDayKey(0), 0);
  const turn = (content: string, at: number) =>
    ({ role: "user" as const, content, at });
  const day = 86400_000;
  const turns = [
    turn("d-2 a", todayStart - 2 * day + 1000),
    turn("legacy", 0),
    turn("legacy reply", 0),
    turn("yesterday a", todayStart - day + 1000),
    turn("yesterday b", todayStart - day + 2000),
    turn("today a", todayStart + 1000),
    turn("today b", todayStart + 2000),
  ];
  // Initial: today only, older hidden behind hasOlder.
  const first = consultHistoryChunk(turns, { todayStart });
  assert.deepEqual(first.turns.map((t) => t.content),
    ["today a", "today b"]);
  assert.equal(first.start, 5);
  assert.equal(first.hasOlder, true);
  assert.equal(first.olderCount, 5);
  // Scroll up: previous day chunk, then oldest day, then the
  // untimestamped segment (normalized to oldest), then exhausted.
  const y = consultHistoryChunk(turns, { before: first.start, todayStart });
  assert.deepEqual(y.turns.map((t) => t.content),
    ["yesterday a", "yesterday b"]);
  const oldest = consultHistoryChunk(turns,
    { before: y.start, todayStart });
  assert.deepEqual(oldest.turns.map((t) => t.content), ["d-2 a"]);
  const legacy = consultHistoryChunk(turns,
    { before: oldest.start, todayStart });
  assert.deepEqual(legacy.turns.map((t) => t.content),
    ["legacy", "legacy reply"]);
  assert.equal(oldest.hasOlder, true);
  assert.equal(legacy.hasOlder, false);
  const done = consultHistoryChunk(turns, { before: 0, todayStart });
  assert.deepEqual(done.turns, []);
  assert.equal(done.hasOlder, false);
  // No messages today: empty initial chunk, older still reachable.
  const noToday = consultHistoryChunk(turns.slice(0, 5), { todayStart });
  assert.deepEqual(noToday.turns, []);
  assert.equal(noToday.hasOlder, true);
  assert.equal(noToday.start, 5);
  // Huge day: bounded batches (today cap 60, older chunk cap 30).
  const huge = Array.from({ length: 100 }, (_, i) =>
    turn(`t${i}`, todayStart + i * 1000));
  const hugeFirst = consultHistoryChunk(huge, { todayStart });
  assert.equal(hugeFirst.turns.length, 60);
  assert.equal(hugeFirst.turns[0].content, "t40");
  const hugeOlder = consultHistoryChunk(huge,
    { before: hugeFirst.start, todayStart });
  assert.equal(hugeOlder.turns.length, 30);
  assert.equal(hugeOlder.turns[0].content, "t10");
  // Sidebar: bounded height, own scroll, tools/status fixed above.
  assert.match(css, /\.wa6868-layout\{[^}]*height:min\(62dvh,560px\)/);
  assert.match(css, /\.wa6868-side\{display:flex;flex-direction:column/);
  assert.match(css,
    /\.wa6868-list\{[^}]*flex:1 1 auto;min-height:0;overflow-y:auto/);
  assert.match(css, /\.wa6868-list::-webkit-scrollbar,\.wa6868-history::-webkit-scrollbar\{width:6px\}/);
  assert.match(css, /\.wa6868-tools\{[^}]*flex:none\}/);
  assert.match(css, /\.wa6868-status\{margin:0;flex:none\}/);
  assert.match(css,
    /@media \(max-width:640px\)\{[\s\S]*?\.wa6868-side\{height:34dvh\}[\s\S]*?\.wa6868-main\{height:46dvh\}/);
  assert.match(css, /\.wa6868-day\{justify-self:center/);
  assert.match(css, /\.wa6868-older\{justify-self:center/);
  // Client: scroll-up trigger, prepend preserving scroll, reset on
  // customer switch, load-older button fallback, day separators.
  assert.ok(app.includes('event.currentTarget.scrollTop < 60'));
  assert.ok(app.includes("loadWa6868Older"));
  assert.ok(app.includes('"&before=" + wa6868Start'));
  assert.ok(app.includes(
    "box.scrollTop = prevTop + (box.scrollHeight - prevHeight)"));
  assert.ok(app.includes("wa6868Turns = [...older, ...wa6868Turns]"));
  assert.ok(app.includes("wa6868HasOlder = false;\n  wa6868LoadingOlder = false;"));
  assert.ok(app.includes('hint.className = "wa6868-older"'));
  assert.ok(app.includes('sep.className = "wa6868-day"'));
  assert.ok(app.includes('timeZone: "Asia/Ho_Chi_Minh"'));
  // Server chunking wired through both route layers.
  assert.ok(worker.includes("consultHistoryChunk(allTurns"));
  assert.ok(worker.includes("vnTodayStart(Date.now())"));
  assert.ok(worker.includes('before: url.searchParams.get("before")'));
  // i18n en/vi + asset version.
  assert.ok(app.includes('"wa6868Today": "Today"'));
  assert.ok(app.includes('"wa6868Today": "Hôm nay"'));
  assert.ok(app.includes('"wa6868NoToday": "Hôm nay chưa có tin nhắn."'));
  assert.ok(app.includes('"wa6868StartOfChat": "Bắt đầu cuộc trò chuyện"'));
  assert.match(html, /app\.js\?v=20261224directweb5/);
  assert.match(html, /styles\.css\?v=20261224directweb5/);
});

test("whatsapp 6868 history: initial chunk never leaks older/legacy turns", () => {
  // Live shape 23/12/2026: today has 2 bubbles, but an uncovered
  // today inbox message used to sit before the legacy segment, so
  // the initial chunk also rendered 8 "Earlier" bubbles.
  const todayStart = vnTodayStart(Date.UTC(2026, 11, 23, 3, 0));
  const day = 86400_000;
  const msg = (body: string, at: number): WhatsAppInboxMessage => ({
    id: "", ownerSub: "", direction: "in", from: "+84976254731",
    to: "+19302006868", body, profileName: "Lee", channel: "twilio",
    creditsCharged: 0, at,
  });
  const legacyPrompt = parseConsultTurns([
    { role: "user", content: "legacy q1" },
    { role: "assistant", content: "legacy a1" },
    { role: "user", content: "legacy q2" },
    { role: "assistant", content: "legacy a2" },
  ]);
  const stamped = parseConsultTurns([
    { role: "assistant", content: "today reply", at: todayStart + 2000 },
  ]);
  const turns = mergeConsultHistory(
    [msg("yesterday hello", todayStart - day + 1000),
      msg("Hi RoamReady, I have a question.", todayStart + 1000)],
    legacyPrompt, stamped);
  // Raw merge is NOT chronological: uncovered inbox (yesterday +
  // today) first, then legacy, then stamped — the leak shape.
  assert.deepEqual(turns.map((t) => t.content), [
    "yesterday hello", "Hi RoamReady, I have a question.",
    "legacy q1", "legacy a1", "legacy q2", "legacy a2",
    "today reply",
  ]);
  // Initial chunk: strictly today's 2, older hidden.
  const first = consultHistoryChunk(turns, { todayStart });
  assert.deepEqual(first.turns.map((t) => t.content),
    ["Hi RoamReady, I have a question.", "today reply"]);
  assert.ok(first.turns.every((t) => t.at >= todayStart));
  assert.equal(first.hasOlder, true);
  assert.equal(first.olderCount, 5);
  // Load-older eventually yields Earlier, then yesterday, exhausted,
  // with no duplicates across chunks.
  const seen = [...first.turns.map((t) => t.content)];
  let cursor = first.start;
  const chunks: string[][] = [];
  for (let i = 0; i < 5; i++) {
    const chunk = consultHistoryChunk(turns,
      { before: cursor, todayStart });
    if (!chunk.turns.length) {
      assert.equal(chunk.hasOlder, false);
      break;
    }
    chunks.push(chunk.turns.map((t) => t.content));
    seen.unshift(...chunk.turns.map((t) => t.content));
    cursor = chunk.start;
    if (!chunk.hasOlder) break;
  }
  assert.deepEqual(chunks, [
    ["yesterday hello"],
    ["legacy q1", "legacy a1", "legacy q2", "legacy a2"],
  ]);
  // Full display order after loading everything: Earlier segment,
  // yesterday, today — each turn exactly once.
  assert.deepEqual(seen, [
    "legacy q1", "legacy a1", "legacy q2", "legacy a2",
    "yesterday hello", "Hi RoamReady, I have a question.",
    "today reply",
  ]);
  assert.equal(new Set(seen).size, seen.length);
});
