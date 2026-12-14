/**
 * Cost / abuse guards. The demo phone number is public, so these run from
 * day one: a hard cap on call length, a per-caller rate limit, and a
 * per-call LLM token budget.
 */

/** Sliding-window rate limiter keyed by caller number. */
export class RateLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private maxCalls: number,
    private windowMs: number = 60 * 60 * 1000,
    private now: () => number = Date.now,
  ) {}

  /** Returns true and records the call if the caller is within budget. */
  tryAcquire(caller: string): boolean {
    const t = this.now();
    const recent = (this.hits.get(caller) ?? []).filter((ts) => t - ts < this.windowMs);
    if (recent.length >= this.maxCalls) {
      this.hits.set(caller, recent);
      return false;
    }
    recent.push(t);
    this.hits.set(caller, recent);
    return true;
  }
}

/**
 * Approximate per-call token budget. We count streamed output characters
 * (chars/4 ≈ tokens) plus a flat estimate per tool round-trip; the goal is
 * a cost ceiling, not exact billing.
 */
export class TokenBudget {
  private used = 0;

  constructor(private maxTokens: number) {}

  /** Charge estimated tokens for a chunk of text. False when exhausted. */
  chargeText(text: string): boolean {
    this.used += Math.max(1, Math.ceil(text.length / 4));
    return this.used <= this.maxTokens;
  }

  chargeFlat(tokens: number): boolean {
    this.used += tokens;
    return this.used <= this.maxTokens;
  }

  get exhausted(): boolean {
    return this.used > this.maxTokens;
  }

  get usedTokens(): number {
    return this.used;
  }

  /** Restore a previously snapshotted usage count (hibernation resume). */
  restoreUsed(tokens: number): void {
    this.used = Math.max(0, tokens);
  }
}

/** Fires `onExpire` once after the max call duration; cancel on hangup. */
export class CallDurationGuard {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private maxSeconds: number,
    private onExpire: () => void,
  ) {}

  start(): void {
    this.stop();
    this.timer = setTimeout(() => this.onExpire(), this.maxSeconds * 1000);
    // Never keep the process alive just for a call timer (Node only;
    // Workers timers have no unref and the Worker build disables this
    // guard in favour of a Durable Object alarm — see worker/).
    (this.timer as { unref?: () => void }).unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
