import { HistoryTurn, LlmClient, LlmEvent } from "./llm";

/**
 * Gemini client over the Generative Language REST API (no SDK dependency).
 * Streaming endpoint: POST /v1beta/models/{model}:streamGenerateContent?alt=sse
 * API key comes from env (GEMINI_API_KEY) and is sent as x-goog-api-key.
 * Docs: https://ai.google.dev/gemini-api/docs/function-calling
 */
export class GeminiLlm implements LlmClient {
  readonly name = "gemini";

  constructor(
    private apiKey: string,
    private model: string,
  ) {
    if (!apiKey) throw new Error("GEMINI_API_KEY is required for the gemini provider");
  }

  async *streamTurn(
    systemPrompt: string,
    history: HistoryTurn[],
    signal: AbortSignal,
  ): AsyncIterable<LlmEvent> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model,
    )}:streamGenerateContent?alt=sse`;
    const body = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: history.map(toGeminiContent),
      generationConfig: { temperature: 0.4, maxOutputTokens: 512 },
    };
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": this.apiKey,
      },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok || !res.body) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Gemini API error ${res.status}: ${detail.slice(0, 300)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      for (;;) {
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
          yield* parseGeminiChunk(payload);
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
}

function toGeminiContent(turn: HistoryTurn): Record<string, unknown> {
  return {
    role: turn.role === "model" ? "model" : "user",
    parts: [{ text: turn.text }],
  };
}

export function* parseGeminiChunk(payload: string): Iterable<LlmEvent> {
  let data: unknown;
  try {
    data = JSON.parse(payload);
  } catch {
    return;
  }
  const candidates = (data as { candidates?: unknown[] })?.candidates;
  if (!Array.isArray(candidates)) return;
  for (const candidate of candidates) {
    const parts = (candidate as { content?: { parts?: unknown[] } })?.content?.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      const p = part as { text?: unknown };
      if (typeof p.text === "string" && p.text.length > 0) {
        yield { kind: "text", text: p.text };
      }
    }
  }
}
