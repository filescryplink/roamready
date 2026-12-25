import { CallDurationGuard, RateLimiter, TokenBudget } from "./guards";
import {
  buildKnowledgePrompt,
  callLanguagePrompt,
  defaultKnowledgeState,
  KnowledgeState,
} from "./knowledge";
import { HistoryTurn, isAbortError, LlmClient, runAgentTurn } from "./llm";
import { InboundMessage, OutboundMessage } from "./types";
import { callerLanguageOverride, localizedCallMessage } from "./twiml";
import { isOutboundOptOut } from "./outbound-calls";

/**
 * One Conversation Relay call session, transport-agnostic: the server
 * feeds parsed Twilio messages in and ships OutboundMessages back
 * over the WebSocket. The simulation script and tests drive the same
 * class with a mock LLM, so what is tested locally is what runs on a
 * real call. The agent answers from the company knowledge snapshot
 * taken when the call started (new calls get the latest knowledge).
 */

export type DashboardEvent =
  | { kind: "call_started"; callSid: string; from: string }
  | { kind: "transcript"; callSid: string; speaker: "caller" | "agent"; text: string; partial?: boolean }
  | { kind: "interrupt"; callSid: string; utteranceUntilInterrupt: string }
  | { kind: "call_forwarded"; callSid: string; reason: string }
  | { kind: "call_ended"; callSid: string; reason: string };

export interface ForwardingPolicy {
  enabled: boolean;
  onDtmfZero: boolean;
  onHumanRequest: boolean;
  message: string;
}

const HUMAN_REQUEST =
  /\b(human|real person|representative|operator|agent please|speak to (a |an |someone|somebody)|talk to (a |an |someone|somebody)|customer service)\b|gặp người|người thật|nhân viên|tổng đài viên|chuyển máy/i;
const AGENT_CANNOT_ANSWER =
  /pass you to a human|transfer you|connect you (to|with) a human|human colleague|chuyển.*người thật|gặp nhân viên/i;

export function wantsHuman(text: string): boolean {
  return HUMAN_REQUEST.test(text);
}

export interface SessionOptions {
  llm: LlmClient;
  rateLimiter: RateLimiter;
  maxCallDurationSeconds: number;
  maxTokensPerCall: number;
  send: (msg: OutboundMessage) => void;
  onDashboardEvent?: (event: DashboardEvent) => void;
  log?: (message: string) => void;
  /**
   * Set false on Cloudflare Workers: a setTimeout would keep the
   * Durable Object awake (billing duration) and block WebSocket
   * hibernation. The Worker enforces the cap with a DO alarm calling
   * expireNow().
   */
  durationGuardEnabled?: boolean;
  /** System knowledge snapshot for this call (latest at call start). */
  knowledge?: KnowledgeState;
  /** Call-forwarding policy snapshot for this call. */
  forwarding?: ForwardingPolicy;
  /** Profile reply language; caller country / prompt language win. */
  language?: string;
  /** Selected dashboard voice id; drives male/female pronouns. */
  voice?: string;
  /** Detected caller voice gender (pitch analysis), if known yet. */
  getCallerGender?: () => "male" | "female" | "unknown";
  /** Admin outbound campaign context appended to the system prompt. */
  outboundContext?: string;
  outboundLanguage?: string;
}

/** Serializable session state for Durable Object hibernation resume. */
export interface SessionSnapshot {
  callSid: string;
  caller: string;
  history: HistoryTurn[];
  budgetUsedTokens: number;
  agentUtterances: string[];
  callerUtterances: string[];
  ended: boolean;
  /** Language the caller is speaking (last Relay prompt), if known. */
  language?: string;
}

export class RelaySession {
  private history: HistoryTurn[] = [];
  private budget: TokenBudget;
  private durationGuard: CallDurationGuard;
  private generation: AbortController | null = null;
  private callSid = "";
  private caller = "";
  private language = "";
  private ended = false;
  private knowledge: KnowledgeState;
  /** Full agent utterances, for tests/simulation transcript. */
  readonly agentUtterances: string[] = [];
  readonly callerUtterances: string[] = [];

  constructor(private opts: SessionOptions) {
    this.budget = new TokenBudget(opts.maxTokensPerCall);
    this.knowledge = opts.knowledge ?? defaultKnowledgeState();
    this.durationGuard = new CallDurationGuard(opts.maxCallDurationSeconds, () => {
      void this.endCall(
        "max_duration",
        "We have reached the call time limit. Thanks for calling. Goodbye.",
      );
    });
  }

  get isEnded(): boolean {
    return this.ended;
  }

  get callSidValue(): string {
    return this.callSid;
  }

  /** External duration cap fired (Durable Object alarm on Workers). */
  async expireNow(): Promise<void> {
    await this.endCall(
      "max_duration",
      "We have reached the call time limit. Thanks for calling. Goodbye.",
    );
  }

  snapshotState(): SessionSnapshot {
    return {
      callSid: this.callSid,
      caller: this.caller,
      history: this.history,
      budgetUsedTokens: this.budget.usedTokens,
      agentUtterances: [...this.agentUtterances],
      callerUtterances: [...this.callerUtterances],
      ended: this.ended,
      language: this.language || undefined,
    };
  }

  restoreState(snapshot: SessionSnapshot): void {
    this.callSid = snapshot.callSid;
    this.caller = snapshot.caller;
    this.history = snapshot.history;
    this.budget.restoreUsed(snapshot.budgetUsedTokens);
    this.agentUtterances.length = 0;
    this.agentUtterances.push(...snapshot.agentUtterances);
    this.callerUtterances.length = 0;
    this.callerUtterances.push(...snapshot.callerUtterances);
    this.ended = snapshot.ended;
    this.language = snapshot.language ?? "";
  }

  async handleMessage(msg: InboundMessage): Promise<void> {
    switch (msg.type) {
      case "setup":
        return this.onSetup(msg.callSid, msg.from);
      case "prompt":
        return this.onPrompt(msg.voicePrompt, msg.last, msg.lang);
      case "interrupt":
        return this.onInterrupt(msg.utteranceUntilInterrupt);
      case "dtmf":
        return this.onDtmf(msg.digit);
      case "error":
        this.opts.log?.(`Conversation Relay error: ${msg.description}`);
        return;
      case "info":
        this.opts.log?.(`Conversation Relay info: ${msg.name}`);
        return;
    }
  }

  /** WebSocket closed by Twilio or network. */
  onClose(): void {
    this.generation?.abort();
    this.durationGuard.stop();
    if (!this.ended) {
      this.ended = true;
      this.emitEnded("socket_closed");
    }
  }

  private onSetup(callSid: string, from: string): void {
    this.callSid = callSid;
    this.caller = from;
    this.opts.onDashboardEvent?.({ kind: "call_started", callSid, from });
    if (!this.opts.rateLimiter.tryAcquire(from)) {
      void this.endCall(
        "rate_limited",
        "Sorry, this line has a per-caller limit and you have reached it. Please try again later. Goodbye.",
      );
      return;
    }
    if (this.opts.durationGuardEnabled !== false) {
      this.durationGuard.start();
    }
  }

  private async onPrompt(voicePrompt: string, last: boolean, lang?: string): Promise<void> {
    if (lang && /^[a-z]{2,3}-[A-Z]{2}$/.test(lang)) this.language = lang;
    if (this.ended) return;
    if (!last) {
      // Partial transcript: show on dashboard, do not answer yet.
      this.opts.onDashboardEvent?.({
        kind: "transcript",
        callSid: this.callSid,
        speaker: "caller",
        text: voicePrompt,
        partial: true,
      });
      return;
    }
    const text = voicePrompt.trim();
    if (!text) return;
    this.callerUtterances.push(text);
    this.opts.onDashboardEvent?.({
      kind: "transcript",
      callSid: this.callSid,
      speaker: "caller",
      text,
    });
    if (this.opts.outboundContext && isOutboundOptOut(text)) {
      const vi = (this.opts.outboundLanguage || this.language).startsWith("vi");
      await this.endCall(
        "opted_out",
        vi
          ? "Dạ em hiểu ạ. Em sẽ không gọi nữa. Cảm ơn mình, tạm biệt ạ."
          : "Understood. I will not call again. Thank you, goodbye.",
      );
      return;
    }
    const fwd = this.opts.forwarding;
    if (fwd?.enabled && fwd.onHumanRequest && wantsHuman(text)) {
      await this.forwardCall("forward_human_request");
      return;
    }

    // A new caller turn supersedes any generation still in flight.
    this.generation?.abort();
    const controller = new AbortController();
    this.generation = controller;

    let utterance = "";
    try {
      utterance = await runAgentTurn(
        this.opts.llm,
        this.history,
        text,
        this.budget,
        controller.signal,
        {
          onText: (chunk) => {
            this.opts.send({ type: "text", token: chunk, last: false, interruptible: true });
          },
        },
        // Retrieval is per question: the passages most relevant to
        // what the caller just asked go into this turn's prompt.
        // The resolved call language (campaign/contact/prefix) MUST
        // reach the prompt: without it the Vietnamese Documents/
        // profile won and the agent answered an English "Hello?"
        // in Vietnamese (Lee 22/12/2026, live transcript). The hard
        // language rule is repeated AFTER the outbound Documents
        // so their language can never override it.
        buildKnowledgePrompt(
          this.knowledge, text, this.opts.voice,
          this.opts.getCallerGender?.(), this.caller,
          this.opts.outboundLanguage || "",
        ) +
          (this.opts.outboundContext
            ? "\n\n" + this.opts.outboundContext + "\n\n" +
              callLanguagePrompt({
                callLanguage: this.opts.outboundLanguage || "",
                phone: this.caller,
                profileLanguage: this.knowledge.profile.language,
              })
            : ""),
      );
      if (controller.signal.aborted) return;
      // Final empty token with last:true ends the talk cycle.
      this.opts.send({ type: "text", token: "", last: true });
      if (utterance.trim()) {
        this.agentUtterances.push(utterance.trim());
        this.opts.onDashboardEvent?.({
          kind: "transcript",
          callSid: this.callSid,
          speaker: "agent",
          text: utterance.trim(),
        });
      }
      if (
        fwd?.enabled &&
        fwd.onHumanRequest &&
        utterance.trim() &&
        AGENT_CANNOT_ANSWER.test(utterance)
      ) {
        await this.forwardCall("forward_agent_cannot_answer");
        return;
      }
      if (this.budget.exhausted) {
        await this.endCall("token_budget", undefined);
      }
    } catch (err) {
      if (isAbortError(err)) {
        // Caller barged in; the interrupt handler already logged it
        // and the next prompt will start a fresh turn.
        return;
      }
      this.opts.log?.(`Agent turn failed: ${err instanceof Error ? err.message : String(err)}`);
      const apology =
        "Sorry, I hit a technical problem on my side. Please say that again, or call back in a moment.";
      this.opts.send({ type: "text", token: apology, last: true, interruptible: true });
      this.agentUtterances.push(apology);
    } finally {
      if (this.generation === controller) this.generation = null;
    }
  }

  private onInterrupt(utteranceUntilInterrupt: string): void {
    // Cancel in-flight LLM generation immediately; Twilio has already
    // stopped TTS playback on its side.
    this.generation?.abort();
    this.opts.onDashboardEvent?.({
      kind: "interrupt",
      callSid: this.callSid,
      utteranceUntilInterrupt,
    });
    this.opts.log?.(`Caller interrupted after: "${utteranceUntilInterrupt}"`);
  }

  private async onDtmf(digit: string): Promise<void> {
    this.opts.log?.(`DTMF digit: ${digit}`);
    if (digit === "0") {
      const fwd = this.opts.forwarding;
      if (fwd?.enabled && fwd.onDtmfZero) {
        await this.forwardCall("forward_dtmf_zero");
      } else {
        await this.endCall(
          "dtmf_zero",
          "Ending this call now. Thanks for calling. Goodbye.",
        );
      }
    } else {
      this.opts.send({
        type: "text",
        token: `You pressed ${digit}. Please tell me how I can help, or press zero ${this.opts.forwarding?.enabled && this.opts.forwarding.onDtmfZero ? "to speak to a person" : "to end the call"}.`,
        last: true,
        interruptible: true,
      });
    }
  }

  /**
   * End the Relay session with handoffData; /twiml/handoff dials out.
   * The transfer announcement is spoken HERE, in Relay, so it uses
   * the selected male/female ElevenLabs voice and the language the
   * caller is speaking. TwiML <Say> cannot do that: it has no vi-VN
   * voice (Twilio warning 13512, 20/12/2026) and reads Vietnamese
   * text with an English voice, and the old code spoke the English
   * default message twice. The handoff TwiML therefore dials
   * without a <Say> announcement.
   */
  private async forwardCall(reason: string): Promise<void> {
    this.opts.onDashboardEvent?.({ kind: "call_forwarded", callSid: this.callSid, reason });
    const lastAsk = this.callerUtterances[this.callerUtterances.length - 1] ?? "";
    const summary = lastAsk
      ? `The caller asked: ${lastAsk.slice(0, 180)}`
      : "";
    // No spoken announcement (Lee 20/12/2026): transfer goes
    // straight to ringback, like a normal phone transfer.
    await this.endCall(reason, undefined, summary);
  }

  private async endCall(
    reason: string,
    spokenGoodbye: string | undefined,
    summary = "",
  ): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.generation?.abort();
    this.durationGuard.stop();
    if (spokenGoodbye) {
      this.opts.send({ type: "text", token: spokenGoodbye, last: true, interruptible: false });
      this.agentUtterances.push(spokenGoodbye);
      this.opts.onDashboardEvent?.({
        kind: "transcript",
        callSid: this.callSid,
        speaker: "agent",
        text: spokenGoodbye,
      });
    }
    this.opts.send({
      type: "end",
      handoffData: JSON.stringify({ reason, callSid: this.callSid, caller: this.caller, summary, language: this.language || undefined, voice: this.opts.voice || undefined }),
    });
    this.emitEnded(reason);
  }

  private emitEnded(reason: string): void {
    this.opts.onDashboardEvent?.({ kind: "call_ended", callSid: this.callSid, reason });
  }
}
