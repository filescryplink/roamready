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
  CLAUDEF_URL,
  CLAUDEF_MAX_TOKENS,
  MAX_KNOWLEDGE_CHARS,
  claudefModel,
  claudefConfigured,
  parseClaudefReply,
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

test("home chat: claudef is hardcoded host, token-gated, reasoning budget", () => {
  assert.equal(CLAUDEF_URL, "https://claudef.kryex.xyz/v1/chat/completions");
  // Reasoning model: guide requires max_tokens >= 4000.
  assert.ok(CLAUDEF_MAX_TOKENS >= 4000);
  assert.equal(claudefConfigured({}), false);
  assert.equal(claudefConfigured({ CLAUDEF_TOKEN: "   " }), false);
  assert.equal(claudefConfigured({ CLAUDEF_TOKEN: "token" }), true);
  assert.equal(claudefModel({}), "claude-sonnet-5-5");
  assert.equal(
    claudefModel({ CLAUDEF_MODEL: "claude-haiku-5-5" }),
    "claude-haiku-5-5",
  );
  assert.equal(
    claudefModel({ CLAUDEF_MODEL: "https://evil.example/model" }),
    "claude-sonnet-5-5",
  );
  assert.equal(
    claudefModel({ CLAUDEF_MODEL: "../evil" }),
    "claude-sonnet-5-5",
  );
});

test("home chat: parses claudef reply, never reasoning, empty falls through", () => {
  assert.equal(
    parseClaudefReply({
      choices: [
        { message: { content: "  Xin chào  ", reasoning_content: "secret chain" } },
      ],
    }),
    "Xin chào",
  );
  assert.equal(
    parseClaudefReply({ choices: [{ message: { content: "" } }] }),
    "",
  );
  assert.equal(parseClaudefReply(null), "");
  assert.equal(parseClaudefReply({ error: { message: "no credit" } }), "");
});

test("admin chat knowledge is sanitized, capped and appended to system prompt", () => {
  const clean = sanitizeHomeChat({
    messages: [{ role: "user", content: "Địa chỉ ở đâu?" }],
    language: "vi",
    knowledge: "Address: 29 Example Street\u0000\n" + "x".repeat(20000),
  });
  assert.equal(clean.ok, true);
  assert.ok(clean.knowledge.length <= MAX_KNOWLEDGE_CHARS);
  assert.doesNotMatch(clean.knowledge, /\u0000/);
  const messages = buildMessages(clean);
  assert.match(messages[0].content, /Address: 29 Example Street/);
  const bare = sanitizeHomeChat({
    messages: [{ role: "user", content: "hi" }],
    language: "en",
  });
  assert.equal(bare.knowledge, "");
  assert.doesNotMatch(buildMessages(bare)[0].content, /Admin-configured/);
});
