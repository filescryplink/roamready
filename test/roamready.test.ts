import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config";
import { parseGeminiChunk } from "../src/gemini";
import { CallDurationGuard, RateLimiter, TokenBudget } from "../src/guards";
import { MockLlm } from "../src/mock";
import { RelaySession } from "../src/session";
import { computeTwilioSignature, isValidTwilioSignature } from "../src/signature";
import { buildTwiml, escapeXml } from "../src/twiml";
import { InboundMessage, OutboundMessage, parseInboundMessage } from "../src/types";
import { HistoryTurn, LlmClient, LlmEvent } from "../src/llm";
import { defaultKnowledgeState, KnowledgeState } from "../src/knowledge";

/* ---------- Conversation Relay message parsing ---------- */

test("parses documented setup/prompt/dtmf/interrupt/error shapes", () => {
  const setup = parseInboundMessage(
    JSON.stringify({
      type: "setup",
      sessionId: "VX1",
      accountSid: "AC1",
      callSid: "CA1",
      from: "+18005550100",
      to: "+18005550101",
      customParameters: { callReference: "bar" },
    }),
  );
  assert.equal(setup?.type, "setup");

  const prompt = parseInboundMessage(
    JSON.stringify({ type: "prompt", voicePrompt: "Hi", lang: "en-US", last: true }),
  );
  assert.deepEqual(prompt, { type: "prompt", voicePrompt: "Hi", lang: "en-US", last: true });

  assert.equal(parseInboundMessage('{"type":"dtmf","digit":"1"}')?.type, "dtmf");
  assert.equal(
    parseInboundMessage(
      '{"type":"interrupt","utteranceUntilInterrupt":"Life is","durationUntilInterruptMs":460}',
    )?.type,
    "interrupt",
  );
  assert.equal(
    parseInboundMessage('{"type":"error","description":"code 64107"}')?.type,
    "error",
  );
});

test("rejects malformed inbound frames", () => {
  assert.equal(parseInboundMessage("not json"), null);
  assert.equal(parseInboundMessage('{"type":"prompt","voicePrompt":42,"last":true}'), null);
  assert.equal(parseInboundMessage('{"type":"unknown"}'), null);
  assert.equal(parseInboundMessage('{"type":"setup","callSid":"CA1"}'), null);
});

/* ---------- Signature validation ---------- */

test("twilio signature: HMAC-SHA1 over URL + sorted params", () => {
  const token = "test-auth-token";
  const url = "https://example.com/twiml";
  const params = { To: "+18005550101", From: "+18005550100", CallSid: "CA1" };
  const signature = computeTwilioSignature(token, url, params);
  assert.equal(isValidTwilioSignature(token, signature, url, params), true);
  // Tampered param, wrong URL, wrong token, missing header all fail.
  assert.equal(isValidTwilioSignature(token, signature, url, { ...params, From: "+1" }), false);
  assert.equal(isValidTwilioSignature(token, signature, url + "?x=1", params), false);
  assert.equal(isValidTwilioSignature("other", signature, url, params), false);
  assert.equal(isValidTwilioSignature(token, undefined, url, params), false);
  assert.equal(isValidTwilioSignature("", signature, url, params), false);
});

/* ---------- Guards ---------- */

test("rate limiter allows up to the cap per caller per window", () => {
  let now = 1_000_000;
  const limiter = new RateLimiter(2, 60_000, () => now);
  assert.equal(limiter.tryAcquire("+1"), true);
  assert.equal(limiter.tryAcquire("+1"), true);
  assert.equal(limiter.tryAcquire("+1"), false);
  assert.equal(limiter.tryAcquire("+2"), true);
  now += 61_000;
  assert.equal(limiter.tryAcquire("+1"), true);
});

test("token budget charges text and reports exhaustion", () => {
  const budget = new TokenBudget(10);
  assert.equal(budget.chargeText("hello world, this is a test"), true); // 7 tokens
  assert.equal(budget.exhausted, false);
  assert.equal(budget.chargeText("another fairly long chunk of text here"), false);
  assert.equal(budget.exhausted, true);
});

test("call duration guard fires once and can be cancelled", async () => {
  let fired = 0;
  const guard = new CallDurationGuard(0.05, () => fired++);
  guard.start();
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(fired, 1);

  const cancelled = new CallDurationGuard(0.05, () => fired++);
  cancelled.start();
  cancelled.stop();
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(fired, 1);
});

/* ---------- TwiML ---------- */

test("twiml contains ConversationRelay with wss url and escaped greeting", () => {
  const config = loadConfig({
    PUBLIC_WS_URL: "wss://example.com/relay",
    WELCOME_GREETING: 'Hi & "welcome" <traveler>',
  } as NodeJS.ProcessEnv);
  const twiml = buildTwiml(config);
  assert.match(twiml, /<Connect><ConversationRelay /);
  assert.match(twiml, /url="wss:\/\/example\.com\/relay"/);
  assert.match(twiml, /dtmfDetection="true"/);
  assert.match(twiml, /Hi &amp; &quot;welcome&quot; &lt;traveler&gt;/);
  assert.equal(escapeXml(`a&b<c>d"e'f`), "a&amp;b&lt;c&gt;d&quot;e&apos;f");
});

test("config defaults are secure: signature validation on, mock without key", () => {
  const config = loadConfig({} as NodeJS.ProcessEnv);
  assert.equal(config.skipSignatureValidation, false);
  assert.equal(config.llmProvider, "mock");
  assert.equal(config.maxCallDurationSeconds, 240);
  const withKey = loadConfig({ GEMINI_API_KEY: "x" } as NodeJS.ProcessEnv);
  assert.equal(withKey.llmProvider, "gemini");
});

/* ---------- Gemini chunk parsing ---------- */

test("gemini SSE chunk parser extracts text", () => {
  const chunk = JSON.stringify({
    candidates: [
      {
        content: {
          parts: [
            { text: "Let me check. " },
            { text: "One moment." },
          ],
        },
      },
    ],
  });
  const events = [...parseGeminiChunk(chunk)];
  assert.deepEqual(events, [
    { kind: "text", text: "Let me check. " },
    { kind: "text", text: "One moment." },
  ]);
  assert.deepEqual([...parseGeminiChunk("garbage")], []);
});

/* ---------- Full session simulation ---------- */

const SAMPLE_KNOWLEDGE: KnowledgeState = {
  ...defaultKnowledgeState(),
  profile: {
    agentName: "Mia",
    companyName: "Example Travel Co",
    address: "12 Example Street",
    website: "https://example.com",
    contactPhone: "+1 555 000 1111",
    greeting: "",
    tone: "Friendly",
    language: "en-US",
    voice: "",
    forwarding: { enabled: false, number: "", onHumanRequest: true, onDtmfZero: true },
  },
  summary: "Example Travel Co sells guided city tours.",
  docs: [
    {
      id: "doc-1",
      title: "tours.txt",
      sourceType: "upload",
      sourceUrl: "",
      content:
        "The Tokyo day tour costs 80 dollars per person and includes hotel pickup. Cancellation is free up to 24 hours before the tour.",
      chars: 130,
      createdAt: 0,
      updatedAt: 0,
    },
  ],
  version: 1,
};

function makeSession(sent: OutboundMessage[], llm: LlmClient = new MockLlm()) {
  return new RelaySession({
    llm,
    rateLimiter: new RateLimiter(5),
    maxCallDurationSeconds: 240,
    maxTokensPerCall: 4000,
    knowledge: SAMPLE_KNOWLEDGE,
    send: (msg) => sent.push(msg),
  });
}

const SETUP: InboundMessage = {
  type: "setup",
  sessionId: "VX-test",
  accountSid: "AC-test",
  callSid: "CA-test",
  from: "+15550001001",
  to: "+15550001002",
  customParameters: {},
};

function prompt(text: string): InboundMessage {
  return { type: "prompt", voicePrompt: text, lang: "en-US", last: true };
}

test("knowledge session answers from company documents", async () => {
  const sent: OutboundMessage[] = [];
  const session = makeSession(sent);
  await session.handleMessage(SETUP);
  await session.handleMessage(prompt("Hi, how much does the Tokyo day tour cost?"));
  await session.handleMessage(prompt("What is your cancellation policy?"));
  await session.handleMessage(prompt("Do you sell flights to Mars?"));

  const spoken = session.agentUtterances.join(" ");
  assert.match(spoken, /80 dollars/);
  assert.match(spoken, /Cancellation is free/);
  assert.match(spoken, /do not have that information/);
  const lastTokens = sent.filter((m) => m.type === "text" && m.last);
  assert.ok(lastTokens.length >= 3);
});

test("partial prompts do not trigger an agent turn", async () => {
  const sent: OutboundMessage[] = [];
  const session = makeSession(sent);
  await session.handleMessage(SETUP);
  await session.handleMessage({
    type: "prompt",
    voicePrompt: "Hi I just land",
    lang: "en-US",
    last: false,
  });
  assert.equal(session.agentUtterances.length, 0);
  assert.equal(sent.length, 0);
});

test("dtmf zero ends the session with handoff data", async () => {
  const sent: OutboundMessage[] = [];
  const session = makeSession(sent);
  await session.handleMessage(SETUP);
  await session.handleMessage({ type: "dtmf", digit: "0" });
  const end = sent.find((m) => m.type === "end");
  assert.ok(end && end.type === "end");
  assert.match(end.handoffData ?? "", /dtmf_zero/);
  assert.equal(session.isEnded, true);
});

test("rate-limited caller is ended politely at setup", async () => {
  const sent: OutboundMessage[] = [];
  const limiter = new RateLimiter(1);
  const first = new RelaySession({
    llm: new MockLlm(),
    rateLimiter: limiter,
    maxCallDurationSeconds: 240,
    maxTokensPerCall: 4000,
    send: () => {},
  });
  await first.handleMessage(SETUP);
  const second = new RelaySession({
    llm: new MockLlm(),
    rateLimiter: limiter,
    maxCallDurationSeconds: 240,
    maxTokensPerCall: 4000,
    send: (msg) => sent.push(msg),
  });
  await second.handleMessage(SETUP);
  assert.equal(second.isEnded, true);
  assert.ok(sent.some((m) => m.type === "end"));
});

test("interrupt cancels in-flight generation", async () => {
  // Slow LLM that would stream forever until aborted.
  const slowLlm: LlmClient = {
    name: "slow",
    async *streamTurn(
      _system: string,
      _history: HistoryTurn[],
      signal: AbortSignal,
    ): AsyncIterable<LlmEvent> {
      for (let i = 0; i < 1000; i++) {
        if (signal.aborted) {
          const err = new Error("aborted");
          err.name = "AbortError";
          throw err;
        }
        await new Promise((r) => setTimeout(r, 5));
        yield { kind: "text", text: "word " };
      }
    },
  };
  const sent: OutboundMessage[] = [];
  const session = makeSession(sent, slowLlm);
  await session.handleMessage(SETUP);
  const turn = session.handleMessage(prompt("Tell me everything."));
  await new Promise((r) => setTimeout(r, 40));
  await session.handleMessage({
    type: "interrupt",
    utteranceUntilInterrupt: "word word word",
    durationUntilInterruptMs: 300,
  });
  await turn; // must settle, not hang
  const tokensAtInterrupt = sent.length;
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(sent.length, tokensAtInterrupt, "no tokens after interrupt");
  assert.equal(session.agentUtterances.length, 0);
});

test("error and info messages are tolerated", async () => {
  const sent: OutboundMessage[] = [];
  const session = makeSession(sent);
  await session.handleMessage(SETUP);
  await session.handleMessage({ type: "error", description: "code 64107 test" });
  await session.handleMessage({ type: "info", name: "configUpdated", value: {} });
  assert.equal(session.isEnded, false);
});

/* ---------- Gateway provider (Vercel AI Gateway via proxy) ---------- */

import {
  GatewayLlm,
  OpenAiStreamAccumulator,
  normalizeProxyUrl,
  toOpenAiMessages,
} from "../src/gateway";

test("config: gateway selected only with proxy URL + secret, else mock", () => {
  const ready = loadConfig({
    LLM_PROXY_URL: "https://proxy.example.com/api/chat",
    LLM_PROXY_SECRET: "test-secret",
  } as NodeJS.ProcessEnv);
  assert.equal(ready.llmProvider, "gateway");
  assert.equal(ready.llmModel, "google/gemini-2.5-flash-lite");

  const halfConfigured = loadConfig({
    LLM_PROVIDER: "gateway",
    LLM_PROXY_URL: "https://proxy.example.com/api/chat",
  } as NodeJS.ProcessEnv);
  assert.equal(halfConfigured.llmProvider, "mock");

  const explicitMock = loadConfig({
    LLM_PROVIDER: "mock",
    LLM_PROXY_URL: "https://proxy.example.com/api/chat",
    LLM_PROXY_SECRET: "test-secret",
  } as NodeJS.ProcessEnv);
  assert.equal(explicitMock.llmProvider, "mock");
});

test("gateway: proxy URL normalization", () => {
  assert.equal(
    normalizeProxyUrl("https://proxy.example.com/api/chat"),
    "https://proxy.example.com/api/chat",
  );
  assert.equal(
    normalizeProxyUrl("https://ai-gateway.vercel.sh/v1/"),
    "https://ai-gateway.vercel.sh/v1/chat/completions",
  );
});

test("gateway: history converts to OpenAI messages", () => {
  const messages = toOpenAiMessages("sys", [
    { role: "user", text: "tour price?" },
    { role: "model", text: "It costs 80 dollars." },
  ]);
  assert.deepEqual(messages, [
    { role: "system", content: "sys" },
    { role: "user", content: "tour price?" },
    { role: "assistant", content: "It costs 80 dollars." },
  ]);
});

test("gateway: stream accumulator yields text deltas", () => {
  const acc = new OpenAiStreamAccumulator();
  const events: LlmEvent[] = [];
  for (const chunk of [
    { choices: [{ delta: { content: "Checking " } }] },
    { choices: [{ delta: { content: "now." } }] },
  ]) {
    events.push(...acc.push(JSON.stringify(chunk)));
  }
  events.push(...acc.finish());
  assert.deepEqual(events, [
    { kind: "text", text: "Checking " },
    { kind: "text", text: "now." },
  ]);
});

test("gateway: mocked fetch streams text, sends bearer secret, no tools", async () => {
  const sse = [
    'data: {"choices":[{"delta":{"content":"One moment."}}]}',
    "",
    "data: [DONE]",
    "",
  ].join("\n");
  let seenAuth = "";
  let seenBody: { model?: string; stream?: boolean; tools?: unknown[] } = {};
  const fakeFetch = async (_url: unknown, init?: { headers?: Record<string, string>; body?: string }) => {
    seenAuth = init?.headers?.Authorization ?? "";
    seenBody = JSON.parse(init?.body ?? "{}");
    return new Response(sse, { headers: { "Content-Type": "text/event-stream" } });
  };
  const llm = new GatewayLlm({
    proxyUrl: "https://proxy.example.com/api/chat",
    proxySecret: "test-secret",
    fetchFn: fakeFetch as typeof fetch,
  });
  const events: LlmEvent[] = [];
  for await (const event of llm.streamTurn("sys", [{ role: "user", text: "hi" }], new AbortController().signal)) {
    events.push(event);
  }
  assert.equal(seenAuth, "Bearer test-secret");
  assert.equal(seenBody.model, "google/gemini-2.5-flash-lite");
  assert.equal(seenBody.stream, true);
  assert.equal(seenBody.tools, undefined);
  assert.deepEqual(events, [{ kind: "text", text: "One moment." }]);
});

test("gateway: HTTP error throws without leaking secret or body", async () => {
  const fakeFetch = async () =>
    new Response("upstream detail that must not surface", { status: 502 });
  const llm = new GatewayLlm({
    proxyUrl: "https://proxy.example.com/api/chat",
    proxySecret: "test-secret",
    fetchFn: fakeFetch as typeof fetch,
  });
  await assert.rejects(
    async () => {
      for await (const _ of llm.streamTurn("sys", [], new AbortController().signal)) {
        /* unreachable */
      }
    },
    (err: Error) => {
      assert.match(err.message, /LLM proxy error 502/);
      assert.doesNotMatch(err.message, /test-secret|upstream detail/);
      return true;
    },
  );
});

/* ---------- Security hardening (2026-12-14 audit) ---------- */

test("security: dashboard client has no HTML injection sink", async () => {
  const { readFile } = await import("node:fs/promises");
  const appJs = await readFile("public/app.js", "utf8");
  assert.doesNotMatch(appJs, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
  assert.match(appJs, /textContent/);
  const headers = await readFile("public/_headers", "utf8");
  assert.match(headers, /Content-Security-Policy: default-src 'self'/);
  assert.match(headers, /max-age=31536000, immutable/);
});

test("security: oversized relay frame and prompt are capped", () => {
  assert.equal(parseInboundMessage("x".repeat(70000)), null);
  const msg = parseInboundMessage(
    JSON.stringify({ type: "prompt", voicePrompt: "<script>alert(1)</script>" + "a".repeat(5000), last: true }),
  );
  assert.ok(msg && msg.type === "prompt");
  assert.ok(msg.voicePrompt.length <= 4000);
});

test("security: TwiML escapes attacker-controlled values", () => {
  assert.equal(escapeXml(`<Say>&"'`), "&lt;Say&gt;&amp;&quot;&apos;");
});
