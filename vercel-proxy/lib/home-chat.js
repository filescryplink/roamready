"use strict";
/**
 * Homepage popup chat logic (pure, unit-tested in ../test/).
 *
 * The public homepage talks to the Cloudflare Worker, which forwards
 * here with the shared LLM_PROXY_SECRET — so this endpoint is never
 * directly abusable from the internet. Provider order (first
 * non-empty reply wins, any error falls through):
 *   1. Claudef (Lee's gateway, OpenAI-compatible) when CLAUDEF_TOKEN
 *      is set in this Vercel project's env — primary brain.
 *   2. Cloudflare Workers AI (REST) when CLOUDFLARE_ACCOUNT_ID +
 *      CLOUDFLARE_AI_API_TOKEN are set.
 *   3. Vercel AI Gateway credential.
 * So the popup keeps working before Lee pastes the Claudef token,
 * and a Claudef 401/402/429 never takes the popup down.
 * The Worker also passes the admin-configured chat knowledge
 * (Setting > Chat: profile, rules, .md documents, capped) which is
 * appended to the system prompt for every provider.
 * No conversation is stored anywhere.
 */

const DEFAULT_CF_MODEL = "@cf/meta/llama-3.1-8b-instruct";
const MAX_MESSAGES = 12;
const MAX_MESSAGE_CHARS = 1000;
const MAX_TOTAL_CHARS = 6000;
const MAX_TOKENS = 350;
/**
 * Claudef gateway (https://claudef.kryex.xyz, Lee's own). Hardcoded
 * URL — never from env — so the token can only ever go to this host.
 * Auth is the `x-api-key` header with a dedicated RoamReady token
 * (created in the gateway /admin, pasted by Lee into this Vercel
 * project's CLAUDEF_TOKEN env; never in chat, files, or the browser).
 * The default model reasons before answering, so max_tokens must be
 * >= 4000 or the reply comes back empty/truncated (gateway guide,
 * 2026-12-15) — unlike the 350 cap for the other providers. The
 * visible reply is still cleaned/capped by cleanReply, and the
 * system prompt asks for 2-4 sentences.
 */
const CLAUDEF_URL = "https://claudef.kryex.xyz/v1/chat/completions";
const DEFAULT_CLAUDEF_MODEL = "claude-sonnet-5-5";
const CLAUDEF_MAX_TOKENS = 4000;
const LANGUAGES = ["en", "vi", "ja", "ko", "zh", "es", "fr", "de", "pt", "hi"];
const MAX_KNOWLEDGE_CHARS = 12000;

const SYSTEM_PROMPT = [
  "You are the RoamReady assistant on the RoamReady homepage. RoamReady is a real-time voice AI agent for phone calls, built for the Twilio Voice AI Hackathon.",
  "Verified product facts you may use:",
  "- It answers customer calls from the company's own uploaded documents (txt/md/csv/json/html) and from crawling only the important pages of its website (services, pricing, contact, terms, FAQ), then builds an editable company summary.",
  "- The agent answers only from that knowledge and says so when it does not know; it does not invent prices or policies.",
  "- Admins shape the agent: name, company, address, greeting, reply tone, reply language and ElevenLabs voice. Callers can interrupt mid-sentence.",
  "- Human handoff: press 0, ask for a person, a question outside the documents, or outside business hours forwards the call to staff with a short spoken summary. Business hours, voicemail, spam blocklist, call limits and a daily minute budget are built in.",
  "- Dashboard: live transcript per call, isolated sessions per caller, masked phone numbers, many concurrent callers.",
  "- Multi-user: every Google account gets a private knowledge workspace; admins manage system knowledge for real calls, users and phone setup. The dashboard requires Google sign-in.",
  "- Phone setup: find and buy a Twilio number, choose the inbound number, forwarding, timezones, limits. A public demo phone number is not available yet.",
  "- Technology: Twilio Conversation Relay for speech and turn-taking, Gemini for grounded answers on calls, Cloudflare Workers + Durable Objects at the edge, Turso for durable data.",
  "Rules: answer briefly (2-4 sentences) in the visitor's language. Never invent prices, phone numbers, customers, or features not listed above. If asked about price or a demo number, say pricing and the public demo number are not announced yet. When it fits, invite the visitor to click Login to try the workspace with Google sign-in. If the question is unrelated to RoamReady, politely steer back to RoamReady.",
].join("\n");

function sanitizeHomeChat(input) {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, status: 400, error: "JSON object body required" };
  }
  if (!Array.isArray(input.messages) || input.messages.length === 0) {
    return { ok: false, status: 400, error: "messages array required" };
  }
  if (input.messages.length > MAX_MESSAGES) {
    return { ok: false, status: 413, error: "Too many messages" };
  }
  const messages = [];
  let total = 0;
  for (const item of input.messages) {
    if (typeof item !== "object" || item === null) {
      return { ok: false, status: 400, error: "Invalid message" };
    }
    if (item.role !== "user" && item.role !== "assistant") {
      return { ok: false, status: 400, error: "Invalid message role" };
    }
    if (typeof item.content !== "string") {
      return { ok: false, status: 400, error: "Invalid message content" };
    }
    const content = item.content.trim();
    if (!content || content.length > MAX_MESSAGE_CHARS) {
      return { ok: false, status: 400, error: "Message must be 1-1000 characters" };
    }
    total += content.length;
    if (total > MAX_TOTAL_CHARS) {
      return { ok: false, status: 413, error: "Conversation too long" };
    }
    messages.push({ role: item.role, content });
  }
  if (messages[messages.length - 1].role !== "user") {
    return { ok: false, status: 400, error: "Last message must be from the visitor" };
  }
  const language = LANGUAGES.includes(input.language) ? input.language : "en";
  // Admin-configured chat knowledge from the Worker (shared-secret
  // authenticated caller only); capped, control chars stripped.
  const knowledge =
    typeof input.knowledge === "string"
      ? input.knowledge
          .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
          .trim()
          .slice(0, MAX_KNOWLEDGE_CHARS)
      : "";
  return { ok: true, messages, language, knowledge };
}

function buildMessages(sanitized) {
  return [
    {
      role: "system",
      content:
        SYSTEM_PROMPT +
        `\nThe visitor's interface language code is "${sanitized.language}"; reply in that language unless they write in another.` +
        (sanitized.knowledge ? `\n\n${sanitized.knowledge}` : ""),
    },
    ...sanitized.messages,
  ];
}

function cloudflareModel(env) {
  const raw = env && env.CLOUDFLARE_AI_MODEL;
  return typeof raw === "string" && /^@cf\/[a-z0-9][a-z0-9._/-]*$/i.test(raw)
    ? raw
    : DEFAULT_CF_MODEL;
}

/** Workers AI REST URL, or "" when env is missing/malformed. */
function cloudflareAiUrl(env) {
  const account = env && env.CLOUDFLARE_ACCOUNT_ID;
  if (typeof account !== "string" || !/^[a-f0-9]{32}$/i.test(account.trim())) {
    return "";
  }
  return `https://api.cloudflare.com/client/v4/accounts/${account.trim()}/ai/run/${cloudflareModel(env)}`;
}

function cloudflareConfigured(env) {
  return Boolean(cloudflareAiUrl(env) && env && env.CLOUDFLARE_AI_API_TOKEN);
}

function claudefModel(env) {
  const raw = env && env.CLAUDEF_MODEL;
  return typeof raw === "string" &&
    raw.length <= 80 &&
    /^[a-z0-9][a-z0-9._/-]*$/i.test(raw) &&
    !raw.includes("..")
    ? raw
    : DEFAULT_CLAUDEF_MODEL;
}

function claudefConfigured(env) {
  return Boolean(
    env && typeof env.CLAUDEF_TOKEN === "string" && env.CLAUDEF_TOKEN.trim(),
  );
}

function cleanReply(text) {
  return typeof text === "string" ? text.trim().slice(0, 4000) : "";
}

/** Reply text from a Workers AI REST response, "" when absent. */
function parseCloudflareReply(json) {
  const result = json && json.result;
  if (!result) return "";
  if (typeof result.response === "string") return cleanReply(result.response);
  const choice = Array.isArray(result.choices) ? result.choices[0] : null;
  return cleanReply(choice && choice.message && choice.message.content);
}

/** Reply text from an OpenAI-compatible gateway response. */
function parseGatewayReply(json) {
  const choice = json && Array.isArray(json.choices) ? json.choices[0] : null;
  return cleanReply(choice && choice.message && choice.message.content);
}

/**
 * Reply text from a Claudef OpenAI-compatible response. Only
 * message.content is read — any reasoning field is never shown.
 * Empty content (e.g. reasoning ate the token budget) returns "",
 * which makes the caller fall through to the next provider.
 */
function parseClaudefReply(json) {
  return parseGatewayReply(json);
}

module.exports = {
  DEFAULT_CF_MODEL,
  MAX_MESSAGES,
  MAX_MESSAGE_CHARS,
  MAX_TOKENS,
  CLAUDEF_URL,
  DEFAULT_CLAUDEF_MODEL,
  CLAUDEF_MAX_TOKENS,
  MAX_KNOWLEDGE_CHARS,
  SYSTEM_PROMPT,
  sanitizeHomeChat,
  buildMessages,
  cloudflareModel,
  cloudflareAiUrl,
  cloudflareConfigured,
  claudefModel,
  claudefConfigured,
  parseCloudflareReply,
  parseGatewayReply,
  parseClaudefReply,
};
