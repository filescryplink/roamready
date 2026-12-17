import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  appendWhatsAppMessage,
  configuredWhatsAppSender,
  deleteSmsInboxEntries,
  detectVerificationCode,
  parseWhatsAppInbox,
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

function waMsg(id: string, at = 1): WhatsAppInboxMessage {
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
  inbox = appendWhatsAppMessage(inbox, waMsg("SM2", 2))!;
  assert.deepEqual(inbox.map((m) => m.id), ["SM2", "SM1"]);
  const many = Array.from({ length: 250 }, (_, i) => waMsg(`SM${i}`));
  assert.equal(parseWhatsAppInbox(many).length, 200);
  assert.deepEqual(parseWhatsAppInbox("junk"), []);
  assert.equal(parseWhatsAppInbox([{ id: "x", direction: "out" }])[0].direction, "out");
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
  assert.match(app, /"overview", "owned", "find", "messages", "forwarding"/);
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
  assert.ok(app.indexOf("let ownedLoadedAt = 0;") <
    app.indexOf("selectPhoneSection(phoneSection, false);"));
  assert.ok(app.indexOf("let ownedNumbersCache = [];") <
    app.indexOf("selectPhoneSection(phoneSection, false);"));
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
