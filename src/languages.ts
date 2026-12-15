/** Twilio ConversationRelay languages, auto-refreshed daily. */
import { AGENT_LANGUAGES } from "./knowledge.js";

export const TWILIO_LANGUAGES_DOC =
  "https://www.twilio.com/docs/voice/conversationrelay/voice-configuration";

/** Extract BCP-47 locale codes mentioned in Twilio's docs page. */
export function parseTwilioLanguages(html: string): string[] {
  const found = new Set<string>();
  for (const match of html.matchAll(/\b([a-z]{2,3}-[A-Z]{2})\b/g)) {
    found.add(match[1]);
  }
  // Always keep the built-in list; docs parsing only ever adds.
  for (const code of AGENT_LANGUAGES) found.add(code);
  return [...found].sort();
}

export function languageName(code: string): string {
  try {
    const name = new Intl.DisplayNames([code], { type: "language" })
      .of(code.split("-")[0]);
    return name ? `${name} (${code})` : code;
  } catch {
    return code;
  }
}
