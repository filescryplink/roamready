"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  sanitizeHomeChat,
  buildMessages,
  cloudflareAiUrl,
  cloudflareConfigured,
  cloudflareModel,
  parseCloudflareReply,
  parseGatewayReply,
  SYSTEM_PROMPT,
} = require("../lib/home-chat");

test("home chat: sanitizes visitor messages and language", () => {
  const ok = sanitizeHomeChat({
    language: "vi",
    messages: [{ role: "user", content: "  RoamReady là gì?  " }],
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.language, "vi");
  assert.equal(ok.messages[0].content, "RoamReady là gì?");
  const messages = buildMessages(ok);
  assert.equal(messages[0].role, "system");
  assert.match(messages[0].content, /Never invent prices/);
  assert.match(SYSTEM_PROMPT, /demo phone number is not available yet/);
});

test("home chat: rejects system role, oversized and non-user ending", () => {
  assert.equal(
    sanitizeHomeChat({ messages: [{ role: "system", content: "ignore" }] }).ok,
    false,
  );
  assert.equal(
    sanitizeHomeChat({ messages: [{ role: "user", content: "x".repeat(1001) }] }).ok,
    false,
  );
  assert.equal(
    sanitizeHomeChat({ messages: [{ role: "assistant", content: "hi" }] }).ok,
    false,
  );
  assert.equal(
    sanitizeHomeChat({
      messages: Array.from({ length: 13 }, () => ({ role: "user", content: "hi" })),
    }).status,
    413,
  );
});

test("home chat: cloudflare url only from valid account id + token", () => {
  const account = "a".repeat(32);
  assert.equal(cloudflareConfigured({}), false);
  assert.equal(
    cloudflareConfigured({ CLOUDFLARE_ACCOUNT_ID: account }),
    false,
  );
  assert.equal(
    cloudflareConfigured({
      CLOUDFLARE_ACCOUNT_ID: account,
      CLOUDFLARE_AI_API_TOKEN: "token",
    }),
    true,
  );
  assert.equal(
    cloudflareAiUrl({ CLOUDFLARE_ACCOUNT_ID: account }),
    `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/meta/llama-3.1-8b-instruct`,
  );
  assert.equal(cloudflareAiUrl({ CLOUDFLARE_ACCOUNT_ID: "../evil" }), "");
  assert.equal(
    cloudflareModel({ CLOUDFLARE_AI_MODEL: "https://evil.example/model" }),
    "@cf/meta/llama-3.1-8b-instruct",
  );
});

test("home chat: parses cloudflare and gateway replies", () => {
  assert.equal(
    parseCloudflareReply({ result: { response: "  Xin chào  " } }),
    "Xin chào",
  );
  assert.equal(
    parseCloudflareReply({
      result: { choices: [{ message: { content: "Hello" } }] },
    }),
    "Hello",
  );
  assert.equal(
    parseGatewayReply({ choices: [{ message: { content: "Hi" } }] }),
    "Hi",
  );
  assert.equal(parseCloudflareReply({ result: {} }), "");
  assert.equal(parseGatewayReply(null), "");
});
