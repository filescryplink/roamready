/** Short call summary prompt for the Live transcript panel. */
export interface TranscriptTurn { speaker: string; text: string }

export function sanitizeTranscript(raw: unknown): TranscriptTurn[] {
  if (!Array.isArray(raw)) return [];
  const turns: TranscriptTurn[] = [];
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    const speaker = t.speaker === "caller" ? "Customer"
      : t.speaker === "agent" ? "Agent" : "";
    const text = typeof t.text === "string" ? t.text.trim().slice(0, 1000) : "";
    if (speaker && text) turns.push({ speaker, text });
  }
  return turns;
}

export function callSummaryPrompt(turns: TranscriptTurn[]): string {
  const transcript = turns.map((t) => `${t.speaker}: ${t.text}`).join("\n");
  return [
    "Summarize this phone call for the business owner in the same",
    "language the customer used. Be very short: 2-4 bullet lines max.",
    "Cover only what is in the transcript: what the customer needs",
    "(e.g. advice about X, return/exchange Y, booking, complaint),",
    "any decision or promise made, and the next action if any.",
    "Never invent names, prices, dates or facts not stated.",
    "",
    "Transcript:",
    transcript,
  ].join("\n");
}
