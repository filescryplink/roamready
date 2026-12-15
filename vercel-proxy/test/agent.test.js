"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { sanitizeAgentTurn } = require("../lib/agent");

test("agent: accepts system+user messages and clamps max_tokens", () => {
  const v = sanitizeAgentTurn({
    messages: [
      { role: "system", content: "You are Romy." },
      { role: "user", content: "What does RoamReady do?" },
    ],
    max_tokens: 99999,
  });
  assert.equal(v.ok, true);
  assert.equal(v.maxTokens, 2000);
  assert.equal(v.messages[0].role, "system");
});

test("agent: rejects empty and oversized turns", () => {
  assert.equal(sanitizeAgentTurn({ messages: [] }).ok, false);
  assert.equal(
    sanitizeAgentTurn({ messages: [{ role: "user", content: "x".repeat(120_001) }] }).ok,
    false,
  );
});
