import test from "node:test";
import assert from "node:assert/strict";
import { FallbackLlm, agentEndpoint } from "../src/fallback-llm";
import { LlmClient, LlmEvent } from "../src/llm";

function failingLlm(): LlmClient {
  return {
    name: "gateway",
    async *streamTurn(): AsyncIterable<LlmEvent> {
      throw new Error("LLM proxy error 502");
    },
  };
}

test("fallback: primary failure retries via /api/agent", async () => {
  let seenUrl = "";
  const llm = new FallbackLlm(failingLlm(), {
    proxyUrl: "https://roamready-llm-proxy.vercel.app/api/chat",
    proxySecret: "test-secret",
    fetchFn: (async (url: string) => {
      seenUrl = String(url);
      return new Response(
        JSON.stringify({ ok: true, reply: "Hi, I'm Romy.", provider: "cloudflare-ai" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch,
  });
  const out: string[] = [];
  for await (const e of llm.streamTurn(
    "system",
    [{ role: "user", text: "What is your name?" }],
    new AbortController().signal,
  )) {
    out.push(e.text);
  }
  assert.equal(seenUrl, "https://roamready-llm-proxy.vercel.app/api/agent");
  assert.deepEqual(out, ["Hi, I'm Romy."]);
});

test("fallback: agent endpoint derives from proxy origin", () => {
  assert.equal(
    agentEndpoint("https://api.roamready.cv/api/chat"),
    "https://api.roamready.cv/api/agent",
  );
});
