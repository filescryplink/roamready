"use strict";
/** Validation for POST /api/agent (internal agent turn, multi-provider). */

const MAX_MESSAGES = 60;
const MAX_TOTAL_CHARS = 120_000;
const MAX_TOKENS_CAP = 2000;

function sanitizeAgentTurn(input) {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, status: 400, error: "JSON object body required" };
  }
  if (!Array.isArray(input.messages) || input.messages.length === 0) {
    return { ok: false, status: 400, error: "messages array required" };
  }
  if (input.messages.length > MAX_MESSAGES) {
    return { ok: false, status: 413, error: "Too many messages" };
  }
  let total = 0;
  const messages = [];
  for (const m of input.messages) {
    if (!m || typeof m !== "object") {
      return { ok: false, status: 400, error: "Invalid message" };
    }
    const role = m.role === "system" || m.role === "assistant" ? m.role : "user";
    const content = typeof m.content === "string" ? m.content : "";
    if (!content) return { ok: false, status: 400, error: "Empty message" };
    total += content.length;
    if (total > MAX_TOTAL_CHARS) {
      return { ok: false, status: 413, error: "Messages too large" };
    }
    messages.push({ role, content });
  }
  const requested = Number(input.max_tokens);
  const maxTokens =
    Number.isFinite(requested) && requested > 0
      ? Math.min(Math.floor(requested), MAX_TOKENS_CAP)
      : 800;
  return { ok: true, messages, maxTokens };
}

module.exports = { sanitizeAgentTurn, MAX_TOTAL_CHARS, MAX_TOKENS_CAP };
