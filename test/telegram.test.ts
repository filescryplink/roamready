import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildNewOrderMessage,
  isValidBotToken,
  isValidChatId,
  parseTelegramSettings,
  publicTelegramSettings,
  sendTelegramMessage,
} from "../src/telegram";

const TOKEN = "123456789:AAEexampleTokenValue_1234567890ab";

test("telegram: settings parse + public view never leaks the bot token", () => {
  const settings = parseTelegramSettings({
    enabled: true, botToken: TOKEN, chatId: "-1001234567890",
  });
  assert.equal(settings.enabled, true);
  const pub = publicTelegramSettings(settings);
  assert.equal(pub.configured, true);
  assert.equal(pub.hasBotToken, true);
  assert.equal(pub.chatId, "-1001234567890");
  assert.ok(!JSON.stringify(pub).includes(TOKEN));
  assert.deepEqual(parseTelegramSettings(null),
    { enabled: false, botToken: "", chatId: "" });
  assert.equal(parseTelegramSettings({ botToken: "nope", chatId: "x" }).botToken, "");
});

test("telegram: token and chat id validation", () => {
  assert.equal(isValidBotToken(TOKEN), true);
  assert.equal(isValidBotToken("abc"), false);
  assert.equal(isValidChatId("123456789"), true);
  assert.equal(isValidChatId("-1001234567890"), true);
  assert.equal(isValidChatId("@roamready"), true);
  assert.equal(isValidChatId("roamready"), false);
});

test("telegram: new order message carries user, amount, credits, order id", () => {
  const text = buildNewOrderMessage({
    provider: "Creem", email: "user@example.com", amountUsd: 10,
    credits: 1050, packId: "credit-10", orderId: "creem:ord_1",
    balanceAfter: 1550,
  });
  assert.match(text, /Đơn hàng mới/);
  assert.match(text, /user@example\.com/);
  assert.match(text, /\$10\.00 qua Creem/);
  assert.match(text, /\+1,050/);
  assert.match(text, /creem:ord_1/);
  const auto = buildNewOrderMessage({
    provider: "Polar", credits: 500, orderId: "ord_2", autoTopUp: true,
    testMode: true,
  });
  assert.match(auto, /TEST MODE/);
  assert.match(auto, /auto top-up/);
});

test("telegram: send posts to Bot API, errors never echo the token", async () => {
  let seenUrl = "";
  let seenBody: Record<string, unknown> = {};
  const okFetch = (async (url: string, init: { body: string }) => {
    seenUrl = String(url);
    seenBody = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  }) as unknown as typeof fetch;
  const settings = { enabled: true, botToken: TOKEN, chatId: "123456789" };
  const sent = await sendTelegramMessage(settings, "hello", okFetch);
  assert.equal(sent.ok, true);
  assert.ok(seenUrl.startsWith("https://api.telegram.org/bot"));
  assert.equal(seenBody.chat_id, "123456789");
  assert.equal(seenBody.text, "hello");

  const failFetch = (async () => ({
    ok: false, status: 400,
    json: async () => ({ description: "chat not found" }),
  })) as unknown as typeof fetch;
  const failed = await sendTelegramMessage(settings, "hello", failFetch);
  assert.equal(failed.ok, false);
  assert.match(failed.error ?? "", /chat not found/);
  assert.ok(!(failed.error ?? "").includes(TOKEN));

  const unconfigured = await sendTelegramMessage(
    { enabled: false, botToken: "", chatId: "" }, "hello", okFetch);
  assert.equal(unconfigured.ok, false);
});
