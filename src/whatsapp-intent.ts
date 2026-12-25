/**
 * Natural-language WhatsApp intent parsing (Claudef).
 *
 * Users write in any language, any phrasing — "khi nào còn dưới 200
 * credits thì báo tôi nhé", "warn me before I run out", "今日の通話は？".
 * Claudef classifies the message into one action; the Worker then
 * executes it against real account data. Claudef never invents the
 * numbers it reports back.
 */

export type WhatsAppIntent =
  | "set_threshold"
  | "get_threshold"
  | "balance"
  | "history"
  | "summary"
  | "live"
  | "setup"
  | "chat";

export interface ParsedIntent {
  action: WhatsAppIntent;
  /** Credits value for set_threshold, when stated. */
  value: number | null;
}

export const WHATSAPP_INTENT_PROMPT = [
  "You classify one WhatsApp message from a RoamReady account owner",
  "(any language, any phrasing) into exactly one action:",
  "- set_threshold: wants a low-credit warning at a stated number of credits",
  "  (e.g. 'báo tôi khi còn dưới 200', 'warn me at 500 credits', '残り100で教えて').",
  "- get_threshold: asks what the current warning threshold is.",
  "- balance: asks remaining credits / balance / how to top up.",
  "- history: asks how many calls today / call history / recent calls.",
  "- summary: asks what the latest customer needed / call summary.",
  "- live: asks if any call is live right now.",
  "- setup: asks about agent setup, website, knowledge, greeting, voice, number.",
  "- chat: anything else, including greetings and out-of-scope questions.",
  "Reply with ONLY compact JSON, no markdown, no explanation:",
  '{"action":"set_threshold","value":200}',
  "value is the credits number for set_threshold, otherwise null.",
  "If no number is stated for a threshold wish, use get_threshold.",
].join("\n");

const ACTIONS = new Set<string>([
  "set_threshold", "get_threshold", "balance", "history",
  "summary", "live", "setup", "chat",
]);

/** Parse Claudef's JSON reply defensively; null when unusable. */
export function parseWhatsAppIntent(raw: string): ParsedIntent | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(match[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
  const action = typeof data.action === "string" ? data.action : "";
  if (!ACTIONS.has(action)) return null;
  const rawValue = typeof data.value === "number" ? data.value
    : typeof data.value === "string"
      ? Number(data.value.replace(/[^\d.]/g, ""))
      : NaN;
  const value = Number.isFinite(rawValue) && rawValue > 0
    ? Math.min(Math.round(rawValue), 1_000_000)
    : null;
  if (action === "set_threshold" && value === null) {
    return { action: "get_threshold", value: null };
  }
  return { action: action as WhatsAppIntent, value };
}

/** Canonical command text the existing handlers already understand. */
export function intentToCommand(intent: ParsedIntent): string | null {
  switch (intent.action) {
    case "set_threshold": return `ngưỡng ${intent.value}`;
    case "get_threshold": return "ngưỡng";
    case "balance": return "credits";
    case "history": return "hôm nay";
    case "summary": return "tóm tắt";
    case "live": return "live";
    case "setup": return "setup";
    case "chat": return null;
  }
}
