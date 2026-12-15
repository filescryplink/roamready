import { abortError, HistoryTurn, LlmClient, LlmEvent } from "./llm";

/**
 * LLM provider "gateway": OpenAI-compatible streaming chat completions
 * POSTed to a small proxy Ella deploys on Vercel
 * (see ../vercel-proxy/). The proxy forwards to Vercel AI Gateway
 * (https://ai-gateway.vercel.sh/v1/chat/completions) using the Vercel
 * project's OIDC token, so the Worker's only credential is the shared
 * LLM_PROXY_SECRET — no AI Gateway API key ever leaves Vercel, and the
 * team's $5/month free AI Gateway credit pays for the model
 * (google/gemini-2.5-flash-lite by default).
 *
 * LLM_PROXY_URL is the FULL proxy endpoint URL, e.g.
 * https://roamready-llm-proxy.vercel.app/api/chat
 * (a trailing /v1 is also accepted and /chat/completions appended).
 * Secret comes from env/Worker secret LLM_PROXY_SECRET only.
 */

export const DEFAULT_GATEWAY_MODEL = "google/gemini-2.5-flash-lite";

type FetchFn = typeof fetch;

export interface GatewayOptions {
  proxyUrl: string;
  proxySecret: string;
  model?: string;
  fetchFn?: FetchFn;
}

export class GatewayLlm implements LlmClient {
  readonly name = "gateway";
  private readonly url: string;
  private readonly secret: string;
  private readonly model: string;
  private readonly fetchFn: FetchFn;

  constructor(opts: GatewayOptions) {
    if (!opts.proxyUrl) throw new Error("LLM_PROXY_URL is required for the gateway provider");
    if (!opts.proxySecret) {
      throw new Error("LLM_PROXY_SECRET is required for the gateway provider");
    }
    this.url = normalizeProxyUrl(opts.proxyUrl);
    this.secret = opts.proxySecret;
    this.model = opts.model || DEFAULT_GATEWAY_MODEL;
    // Workers fetch must stay bound to the global scope; storing it
    // unbound throws "Illegal invocation" when called as this.fetchFn.
    this.fetchFn = opts.fetchFn ?? ((input, init) => fetch(input, init));
  }

  async *streamTurn(
    systemPrompt: string,
    history: HistoryTurn[],
    signal: AbortSignal,
  ): AsyncIterable<LlmEvent> {
    const body = {
      model: this.model,
      stream: true,
      temperature: 0.4,
      max_tokens: 512,
      messages: toOpenAiMessages(systemPrompt, history),
    };
    let res: Response;
    try {
      res = await this.fetchFn(this.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.secret}`,
        },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (signal.aborted || isAbortLike(err)) throw abortError();
      // Never include the URL/secret in the error; the session speaks a
      // graceful apology and logs only this message.
      throw new Error("LLM proxy unreachable");
    }
    if (!res.ok || !res.body) {
      // Drain without reading the body into logs (may echo request data).
      try {
        await res.body?.cancel();
      } catch {
        /* already closed */
      }
      throw new Error(`LLM proxy error ${res.status}`);
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      // Non-streaming reply (proxy/gateway fallback): parse whole message.
      const data = (await res.json().catch(() => null)) as unknown;
      yield* eventsFromCompletion(data);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const acc = new OpenAiStreamAccumulator();
    let buffer = "";
    try {
      for (;;) {
        if (signal.aborted) throw abortError();
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          yield* acc.push(payload);
        }
      }
      const tail = buffer.trim();
      if (tail.startsWith("data:")) {
        const payload = tail.slice(5).trim();
        if (payload && payload !== "[DONE]") yield* acc.push(payload);
      }
    } catch (err) {
      if (signal.aborted || isAbortLike(err)) throw abortError();
      throw err;
    } finally {
      try {
        reader.releaseLock();
      } catch {
        /* lock already released */
      }
    }
    yield* acc.finish();
  }
}

function isAbortLike(err: unknown): boolean {
  return err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError");
}

export function normalizeProxyUrl(raw: string): string {
  const url = raw.trim().replace(/\/+$/, "");
  if (url.endsWith("/v1")) return `${url}/chat/completions`;
  return url;
}

/** Convert internal history to OpenAI chat messages. */
export function toOpenAiMessages(
  systemPrompt: string,
  history: HistoryTurn[],
): Array<Record<string, unknown>> {
  return [
    { role: "system", content: systemPrompt },
    ...history.map((turn) => ({
      role: turn.role === "model" ? "assistant" : "user",
      content: turn.text,
    })),
  ];
}

/**
 * Accumulates streamed OpenAI chunks and yields text deltas as they
 * arrive. (Tool calls were removed with the demo-account tools; the
 * knowledge agent answers in plain text.)
 */
export class OpenAiStreamAccumulator {
  *push(payload: string): Iterable<LlmEvent> {
    let data: unknown;
    try {
      data = JSON.parse(payload);
    } catch {
      return;
    }
    const choices = (data as { choices?: unknown[] })?.choices;
    if (!Array.isArray(choices)) return;
    for (const choice of choices) {
      const delta = (choice as { delta?: Record<string, unknown> })?.delta;
      if (delta && typeof delta.content === "string" && delta.content.length > 0) {
        yield { kind: "text", text: delta.content };
      }
    }
  }

  *finish(): Iterable<LlmEvent> {
    return;
  }
}

/** Events from a non-streaming chat.completion JSON body. */
export function* eventsFromCompletion(data: unknown): Iterable<LlmEvent> {
  const choices = (data as { choices?: unknown[] })?.choices;
  if (!Array.isArray(choices)) return;
  for (const choice of choices) {
    const message = (choice as { message?: Record<string, unknown> })?.message;
    if (message && typeof message.content === "string" && message.content.length > 0) {
      yield { kind: "text", text: message.content };
    }
  }
}
