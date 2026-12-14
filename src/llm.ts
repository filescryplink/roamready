import { TokenBudget } from "./guards";

/**
 * LLM abstraction. Implementations:
 *  - GatewayLlm (gateway.ts): Gemini via the Vercel AI Gateway proxy.
 *  - GeminiLlm (gemini.ts): direct Gemini REST, streaming.
 *  - MockLlm (mock.ts): deterministic knowledge agent for local
 *    simulation and tests — no API key, no network.
 * The agent loop below is shared: stream text tokens to the caller
 * until the model finishes the turn. The agent answers from the
 * company knowledge prompt (see knowledge.ts); there are no tools.
 */

export type HistoryTurn =
  | { role: "user"; text: string }
  | { role: "model"; text: string };

export type LlmEvent = { kind: "text"; text: string };

export interface LlmClient {
  readonly name: string;
  streamTurn(
    systemPrompt: string,
    history: HistoryTurn[],
    signal: AbortSignal,
  ): AsyncIterable<LlmEvent>;
}

export interface AgentTurnCallbacks {
  /** Streamed spoken-text chunk (forward to Twilio as a text token). */
  onText: (text: string) => void;
}

/**
 * Run one agent turn: user text in, streamed spoken text out via
 * onText. Mutates `history`. Throws AbortError if `signal` aborts
 * (caller interruption).
 */
export async function runAgentTurn(
  llm: LlmClient,
  history: HistoryTurn[],
  userText: string,
  budget: TokenBudget,
  signal: AbortSignal,
  callbacks: AgentTurnCallbacks,
  systemPrompt: string,
): Promise<string> {
  history.push({ role: "user", text: userText });
  let spoken = "";
  for await (const event of llm.streamTurn(systemPrompt, history, signal)) {
    if (signal.aborted) throw abortError();
    if (!budget.chargeText(event.text)) {
      const wrap = " I need to wrap up this call here. Thanks for calling. Goodbye.";
      callbacks.onText(wrap);
      spoken += wrap;
      history.push({ role: "model", text: spoken });
      return spoken;
    }
    spoken += event.text;
    callbacks.onText(event.text);
  }
  history.push({ role: "model", text: spoken });
  return spoken;
}

export function abortError(): Error {
  const err = new Error("Generation aborted (caller interruption)");
  err.name = "AbortError";
  return err;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}
