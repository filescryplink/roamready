/**
 * Twilio Conversation Relay WebSocket message shapes.
 * Verified against Twilio's official documentation (accessed 2026-12-14):
 * https://www.twilio.com/docs/voice/conversationrelay/websocket-messages
 */

/** Sent by Twilio immediately after the WebSocket connection is established. */
export interface SetupMessage {
  type: "setup";
  sessionId: string;
  accountSid: string;
  parentCallSid?: string;
  callSid: string;
  from: string;
  to: string;
  forwardedFrom?: string;
  callType?: string;
  callerName?: string;
  direction?: string;
  callStatus?: string;
  customParameters?: Record<string, string>;
  connectionType?: "initial" | "reconnect";
  reconnectAttempt?: number;
}

/** Sent when the caller speaks. `last` = caller finished their turn. */
export interface PromptMessage {
  type: "prompt";
  voicePrompt: string;
  lang?: string;
  last: boolean;
  turnState?: "start" | "interim" | "end";
}

/** Sent when DTMF detection is on and the caller presses a key. */
export interface DtmfMessage {
  type: "dtmf";
  digit: string;
}

/** Sent when the caller interrupts TTS playback by speaking. */
export interface InterruptMessage {
  type: "interrupt";
  utteranceUntilInterrupt: string;
  durationUntilInterruptMs?: number;
}

/** Sent when an error occurs during the session. Does not end the session. */
export interface ErrorMessage {
  type: "error";
  description: string;
}

/** Sent for subscribed session events (e.g. config-updated). */
export interface InfoMessage {
  type: "info";
  name: string;
  value?: unknown;
}

export type InboundMessage =
  | SetupMessage
  | PromptMessage
  | DtmfMessage
  | InterruptMessage
  | ErrorMessage
  | InfoMessage;

/**
 * Text token we send to Twilio; Conversation Relay speaks it.
 * Stream tokens as they arrive; set `last: true` on the final token of a
 * talk cycle. Do not trim tokens — spacing matters for TTS.
 */
export interface TextTokenMessage {
  type: "text";
  token: string;
  last: boolean;
  interruptible?: boolean;
  preemptible?: boolean;
  lang?: string;
}

/** Ends the session and returns control of the call to Twilio/TwiML. */
export interface EndMessage {
  type: "end";
  handoffData?: string;
}

export type OutboundMessage = TextTokenMessage | EndMessage;

/** Parse and validate an inbound frame. Returns null for malformed input. */
export const MAX_INBOUND_FRAME_CHARS = 65536;

export function parseInboundMessage(raw: string): InboundMessage | null {
  if (raw.length > MAX_INBOUND_FRAME_CHARS) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const msg = data as Record<string, unknown>;
  switch (msg.type) {
    case "setup":
      if (typeof msg.callSid !== "string" || typeof msg.from !== "string") return null;
      return msg as unknown as SetupMessage;
    case "prompt":
      if (typeof msg.voicePrompt !== "string" || typeof msg.last !== "boolean") return null;
      msg.voicePrompt = msg.voicePrompt.slice(0, 4000);
      return msg as unknown as PromptMessage;
    case "dtmf":
      if (typeof msg.digit !== "string") return null;
      return msg as unknown as DtmfMessage;
    case "interrupt":
      if (typeof msg.utteranceUntilInterrupt !== "string") return null;
      return msg as unknown as InterruptMessage;
    case "error":
      if (typeof msg.description !== "string") return null;
      return msg as unknown as ErrorMessage;
    case "info":
      if (typeof msg.name !== "string") return null;
      return msg as unknown as InfoMessage;
    default:
      return null;
  }
}
