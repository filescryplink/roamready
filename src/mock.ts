import { abortError, HistoryTurn, LlmClient, LlmEvent } from "./llm";

/**
 * Deterministic mock LLM for local simulation and tests. No API key,
 * no network. It behaves like the knowledge agent in miniature: it
 * reads the company profile/summary/document passages embedded in
 * the system prompt and answers with the sentence most relevant to
 * the question, or plainly says the documents do not cover it. The
 * Summarize task returns an extractive profile. It is NOT a general
 * chatbot — production uses Gemini via the gateway.
 */
export class MockLlm implements LlmClient {
  readonly name = "mock";

  constructor(private tokenDelayMs: number = 0) {}

  async *streamTurn(
    systemPrompt: string,
    history: HistoryTurn[],
    signal: AbortSignal,
  ): AsyncIterable<LlmEvent> {
    const reply = this.plan(systemPrompt, history);
    const chunks = reply.match(/\S+\s*/g) ?? [reply];
    for (const chunk of chunks) {
      if (signal.aborted) throw abortError();
      if (this.tokenDelayMs > 0) {
        await new Promise((r) => setTimeout(r, this.tokenDelayMs));
      }
      yield { kind: "text", text: chunk };
    }
  }

  private plan(systemPrompt: string, history: HistoryTurn[]): string {
    if (systemPrompt.includes("TASK: SUMMARIZE COMPANY KNOWLEDGE")) {
      return this.summarize(systemPrompt);
    }
    const last = history[history.length - 1];
    const question = last?.role === "user" ? last.text : "";
    const agentName =
      systemPrompt.match(/^You are ([^,]+),/)?.[1]?.trim() || "RoamReady";
    if (/^(hi|hello|hey)( there)?[!. ]*$/i.test(question.trim())) {
      return `Hello, this is ${agentName}. How can I help you today?`;
    }
    const knowledge = extractKnowledgeText(systemPrompt);
    if (!knowledge) {
      return "I do not have company information loaded yet, so I cannot answer that. I can pass you to a human colleague if you like.";
    }
    const best = bestSentence(knowledge, question);
    if (!best) {
      return "I do not have that information in our documents, so I would rather not guess. I can pass you to a human colleague if you like.";
    }
    return best;
  }

  private summarize(systemPrompt: string): string {
    const docs = sectionBetween(
      systemPrompt,
      "--- BEGIN DOCUMENTS ---",
      "--- END DOCUMENTS ---",
    );
    if (!docs || docs.trim() === "(no documents)") return "";
    const lines = docs
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 24);
    return lines.join("\n").slice(0, 4000);
  }
}

function sectionBetween(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  if (from < 0) return "";
  const to = text.indexOf(end, from + start.length);
  return text.slice(from + start.length, to < 0 ? undefined : to).trim();
}

function extractKnowledgeText(systemPrompt: string): string {
  const parts = [
    sectionBetween(systemPrompt, "Company profile:", "\n\n"),
    sectionBetween(
      systemPrompt,
      "--- BEGIN COMPANY SUMMARY ---",
      "--- END COMPANY SUMMARY ---",
    ),
    sectionBetween(
      systemPrompt,
      "--- BEGIN DOCUMENT PASSAGES ---",
      "--- END DOCUMENT PASSAGES ---",
    ),
  ].filter(Boolean);
  return parts.join("\n");
}

function bestSentence(knowledge: string, question: string): string | null {
  const terms = new Set(
    question
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3),
  );
  if (terms.size === 0) return null;
  const sentences = knowledge
    .replace(/\[[^\]]+\]/g, " ")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 15);
  let best: string | null = null;
  let bestScore = 0;
  for (const sentence of sentences) {
    const words = sentence.toLowerCase().split(/[^\p{L}\p{N}]+/u);
    const score = words.reduce((sum, w) => sum + (terms.has(w) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = sentence;
    }
  }
  if (!best || bestScore === 0) return null;
  return best.length > 320 ? best.slice(0, 320).trim() + "…" : best;
}
