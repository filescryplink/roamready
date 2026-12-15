import { HistoryTurn, LlmClient, LlmEvent, isAbortError } from "./llm";

/**
 * Wraps the primary LLM: if it fails before producing any text, retry
 * the turn through the Vercel proxy's multi-provider /api/agent
 * endpoint (Claudef -> Cloudflare AI -> Gateway). One provider outage
 * must never break voice calls, summarize, or Try-the-agent.
 */
export class FallbackLlm implements LlmClient {
  readonly name: string;
  private readonly primary: LlmClient;
  private readonly agentUrl: string;
  private readonly secret: string;
  private readonly fetchFn: typeof fetch;

  constructor(
    primary: LlmClient,
    opts: { proxyUrl: string; proxySecret: string; fetchFn?: typeof fetch },
  ) {
    this.primary = primary;
    this.name = `${primary.name}+fallback`;
    this.agentUrl = agentEndpoint(opts.proxyUrl);
    this.secret = opts.proxySecret;
    // Workers fetch must stay bound to the global scope; storing it
    // unbound throws "Illegal invocation" when called as this.fetchFn.
    this.fetchFn = opts.fetchFn ?? ((input, init) => fetch(input, init));
  }

  async *streamTurn(
    systemPrompt: string,
    history: HistoryTurn[],
    signal: AbortSignal,
  ): AsyncIterable<LlmEvent> {
    let produced = false;
    try {
      for await (const event of this.primary.streamTurn(systemPrompt, history, signal)) {
        produced = true;
        yield event;
      }
      if (produced) return;
      throw new Error("Primary LLM produced no text");
    } catch (err) {
      if (produced || signal.aborted || isAbortError(err)) throw err;
      console.error(
        "[roamready] primary LLM failed, using agent fallback:",
        err instanceof Error ? err.message : "unknown",
      );
    }
    const reply = await this.askAgent(systemPrompt, history, signal);
    yield { kind: "text", text: reply };
  }

  private async askAgent(
    systemPrompt: string,
    history: HistoryTurn[],
    signal: AbortSignal,
  ): Promise<string> {
    const messages = [
      { role: "system", content: systemPrompt },
      ...history.map((t) => ({
        role: t.role === "model" ? "assistant" : "user",
        content: t.text,
      })),
    ];
    const res = await this.fetchFn(this.agentUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.secret}`,
      },
      body: JSON.stringify({ messages, max_tokens: 2000 }),
      signal,
    });
    if (!res.ok) {
      try {
        await res.body?.cancel();
      } catch {
        /* already closed */
      }
      throw new Error(`Agent fallback error ${res.status}`);
    }
    const data = (await res.json().catch(() => null)) as
      | { reply?: unknown }
      | null;
    const reply = typeof data?.reply === "string" ? data.reply.trim() : "";
    if (!reply) throw new Error("Agent fallback returned no text");
    return reply;
  }
}

export function agentEndpoint(proxyUrl: string): string {
  const url = new URL(proxyUrl.trim());
  return `${url.origin}/api/agent`;
}
