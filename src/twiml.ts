import { Config } from "./config";

/**
 * TwiML returned by POST /twiml. <Connect><ConversationRelay> routes the
 * call to Conversation Relay, which opens a WebSocket to `url` (wss://).
 * Attribute names verified against Twilio's TwiML reference:
 * https://www.twilio.com/docs/voice/twiml/connect/conversationrelay
 */
export function buildTwiml(config: Config, wsUrlOverride?: string, actionUrl?: string): string {
  const attrs: Array<[string, string]> = [
    ["url", wsUrlOverride ?? config.publicWsUrl],
    ["language", config.relayLanguage],
    ["ttsProvider", config.relayTtsProvider],
    ["transcriptionProvider", config.relayTranscriptionProvider],
    ["dtmfDetection", "true"],
    ["interruptible", "speech"],
    ["welcomeGreeting", config.welcomeGreeting],
    ["welcomeGreetingInterruptible", "any"],
  ];
  if (config.relayVoice) attrs.push(["voice", config.relayVoice]);
  const attrString = attrs.map(([k, v]) => `${k}="${escapeXml(v)}"`).join(" ");
  const action = actionUrl ? ` action="${escapeXml(actionUrl)}"` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response><Connect${action}><ConversationRelay ${attrString} /></Connect></Response>`;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** <Say> then hang up (blocked caller, daily cap, busy forwarding...). */
export function buildSayHangupTwiml(message: string, language = "en-US"): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response><Say language="${escapeXml(language)}">${escapeXml(message)}</Say><Hangup/></Response>`;
}

/**
 * Forward the caller to a human: optional spoken summary for the
 * caller, the configured transfer message, then <Dial> with a ring
 * timeout. Dial's action webhook reports busy/no-answer so we can
 * end politely instead of dropping the caller.
 */
export function buildForwardTwiml(opts: {
  number: string;
  message: string;
  summary?: string;
  language?: string;
  dialActionUrl?: string;
  timeoutSeconds?: number;
}): string {
  const lang = escapeXml(opts.language ?? "en-US");
  const summary = opts.summary
    ? `<Say language="${lang}">${escapeXml(opts.summary)}</Say>`
    : "";
  const action = opts.dialActionUrl
    ? ` action="${escapeXml(opts.dialActionUrl)}" method="POST"`
    : "";
  const timeout = Math.min(60, Math.max(5, opts.timeoutSeconds ?? 25));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>${summary}<Say language="${lang}">${escapeXml(opts.message)}</Say><Dial timeout="${timeout}"${action}>${escapeXml(opts.number)}</Dial></Response>`;
}

/** Outside-hours voicemail: spoken prompt + <Record> (Twilio stores it). */
export function buildVoicemailTwiml(opts: {
  message: string;
  language?: string;
  recordActionUrl?: string;
}): string {
  const lang = escapeXml(opts.language ?? "en-US");
  const action = opts.recordActionUrl
    ? ` action="${escapeXml(opts.recordActionUrl)}" method="POST"`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response><Say language="${lang}">${escapeXml(opts.message)}</Say><Record maxLength="120" playBeep="true" trim="trim-silence"${action}/><Say language="${lang}">Thank you. Goodbye.</Say><Hangup/></Response>`;
}
