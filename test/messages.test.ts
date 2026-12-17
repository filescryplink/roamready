import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  appendWhatsAppMessage,
  configuredWhatsAppSender,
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
