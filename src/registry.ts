import type { DashboardEvent } from "./session";

/**
 * Multi-user session registry (pure logic, unit-tested; the Durable
 * Object in worker/index.ts persists and broadcasts it).
 *
 * Each phone call runs in its own Durable Object room keyed by
 * CallSid. This registry is the only shared piece: per-caller rate
 * limiting, the concurrent-call cap, and the dashboard session list
 * (metadata + per-session event log, kept isolated by CallSid).
 */

export const MAX_CONCURRENT_CALLS = 10;
export const MAX_RECENT_SESSIONS = 20;
export const MAX_EVENTS_PER_SESSION = 200;

/** Mask a phone number for the public dashboard: +84•••••731. */
export function maskPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.length <= 5) return "•••";
  const head = digits.startsWith("+") ? digits.slice(0, 3) : digits.slice(0, 2);
  return `${head}•••••${digits.slice(-3)}`;
}

/** Short anonymous session code shown on the dashboard. */
export function sessionCode(callSid: string): string {
  const clean = callSid.replace(/[^A-Za-z0-9]/g, "");
  return (clean.slice(-6) || "demo").toUpperCase();
}

export interface SessionMeta {
  callSid: string;
  code: string;
  maskedFrom: string;
  /** Full caller number, shown to the number owner in Calls so it
   *  can be copied for callback. */
  from?: string;
  /** RoamReady number the caller dialed (E.164), when known. */
  calledNumber?: string;
  startedAt: number;
  lastActivityAt?: number;
  endedAt: number | null;
  status: "live" | "ended";
  endReason?: string;
  forwardedReason?: string;
}

export interface SessionRecord extends SessionMeta {
  events: DashboardEvent[];
}

export type AdmitResult =
  | { allowed: true }
  | {
      allowed: false;
      reason: "rate_limited" | "at_capacity" | "blocked" | "daily_cap" | "spam_cooldown";
    };

export interface AdmitOptions {
  calledNumber?: string;
  maxConcurrent?: number;
  blocklist?: string[];
  priorityList?: string[];
  dailyMinuteCap?: number;
}

export class SessionRegistry {
  private sessions = new Map<string, SessionRecord>();
  private rateHits = new Map<string, number[]>();

  constructor(
    private maxConcurrent = MAX_CONCURRENT_CALLS,
    private maxRecent = MAX_RECENT_SESSIONS,
  ) {}

  /**
   * Admission gate at /twiml time: per-caller hourly rate limit plus
   * the concurrent-call cap. Registers the session as live on success.
   * Re-admitting the same CallSid (webhook retry) is idempotent.
   */
  admit(
    callSid: string,
    caller: string,
    rateLimitPerHour: number,
    now = Date.now(),
    maxCallDurationMs = 240_000,
    opts: AdmitOptions = {},
  ): AdmitResult {
    this.pruneStale(now, maxCallDurationMs);
    const existing = this.sessions.get(callSid);
    if (existing && existing.status === "live") return { allowed: true };
    const callerKey = caller.replace(/[\s().-]/g, "");
    if ((opts.blocklist ?? []).includes(callerKey)) {
      return { allowed: false, reason: "blocked" };
    }
    const priority = (opts.priorityList ?? []).includes(callerKey);
    if (
      !priority &&
      opts.dailyMinuteCap &&
      opts.dailyMinuteCap > 0 &&
      this.usedMinutesToday(now) >= opts.dailyMinuteCap
    ) {
      return { allowed: false, reason: "daily_cap" };
    }

    // Rate limit is per caller AND per called number: testing the
    // admin hotline must not exhaust the quota of a user number
    // (Lee, 20/12/2026: user number hung up instantly after many
    // hotline test calls from the same phone).
    const rateKey = caller + "|" + (opts.calledNumber ?? "");
    const hits = (this.rateHits.get(rateKey) ?? []).filter(
      (ts) => now - ts < 60 * 60 * 1000,
    );
    // Anti-spam "nhá máy": 6+ calls from the same number within
    // 5 minutes is a missed-call burst, not a real customer.
    // Cool the caller down until the burst ages out of the window.
    const burst = hits.filter((ts) => now - ts < 5 * 60 * 1000);
    if (!priority && burst.length >= 6) {
      this.rateHits.set(rateKey, hits);
      return { allowed: false, reason: "spam_cooldown" };
    }
    if (!priority && hits.length >= rateLimitPerHour) {
      this.rateHits.set(rateKey, hits);
      return { allowed: false, reason: "rate_limited" };
    }
    if (this.liveCount() >= (opts.maxConcurrent ?? this.maxConcurrent)) {
      return { allowed: false, reason: "at_capacity" };
    }
    hits.push(now);
    this.rateHits.set(rateKey, hits);
    this.sessions.set(callSid, {
      callSid,
      code: sessionCode(callSid),
      maskedFrom: maskPhone(caller),
      from: caller,
      calledNumber: opts.calledNumber || undefined,
      startedAt: now, lastActivityAt: now,
      endedAt: null,
      status: "live",
      events: [],
    });
    this.trimRecent();
    return { allowed: true };
  }

  /** Full caller number for a session, recovering older records
   *  (stored before `from` existed) from rate-hit timestamps. */
  callerNumber(record: SessionMeta): string {
    if (record.from) return record.from;
    let best = "";
    let bestDiff = 120_000;
    for (const [caller, hits] of this.rateHits) {
      for (const ts of hits) {
        const diff = Math.abs(ts - record.startedAt);
        if (diff < bestDiff) { bestDiff = diff; best = caller; }
      }
    }
    return best || record.maskedFrom;
  }

  /** Record a dashboard event under its own session only. */
  recordEvent(event: DashboardEvent, now = Date.now()): SessionRecord | null {
    let record = this.sessions.get(event.callSid);
    if (!record) {
      // Relay connected without /twiml admission (local simulation):
      // create the record so the dashboard still shows the call.
      record = {
        callSid: event.callSid,
        code: sessionCode(event.callSid),
        maskedFrom:
          event.kind === "call_started" ? maskPhone(event.from) : "•••",
        from: event.kind === "call_started" ? event.from : undefined,
        startedAt: now, lastActivityAt: now,
        endedAt: null,
        status: "live",
        events: [],
      };
      this.sessions.set(event.callSid, record);
    }
    record.lastActivityAt = now;
    if (event.kind === "call_started") {
      record.maskedFrom = maskPhone(event.from);
      if (event.from) record.from = event.from;
    }
    // Never store the full caller number in the dashboard event log.
    const safe: DashboardEvent =
      event.kind === "call_started"
        ? { ...event, from: record.maskedFrom }
        : event;
    record.events.push(safe);
    if (record.events.length > MAX_EVENTS_PER_SESSION) {
      record.events.splice(0, record.events.length - MAX_EVENTS_PER_SESSION);
    }
    if (event.kind === "call_forwarded") {
      record.forwardedReason = event.reason;
    }
    if (event.kind === "call_ended") {
      record.status = "ended";
      record.endedAt = now;
      record.endReason = event.reason;
    }
    this.trimRecent();
    return record;
  }

  /** Call minutes used since local midnight (UTC day boundary). */
  usedMinutesToday(now = Date.now()): number {
    const dayStart = new Date(now);
    dayStart.setUTCHours(0, 0, 0, 0);
    let ms = 0;
    for (const s of this.sessions.values()) {
      if (s.startedAt < dayStart.getTime()) continue;
      const end = s.endedAt ?? now;
      ms += Math.max(0, end - s.startedAt);
    }
    return Math.round((ms / 60000) * 10) / 10;
  }

  liveCount(now = Date.now()): number {
    this.pruneStale(now, 240_000);
    let n = 0;
    for (const s of this.sessions.values()) if (s.status === "live") n++;
    return n;
  }

  /** Newest first, for the dashboard session list. */
  list(now = Date.now()): SessionMeta[] {
    this.pruneStale(now, 240_000);
    return [...this.sessions.values()]
      .sort((a, b) => b.startedAt - a.startedAt)
      .map(({ events: _events, ...meta }) => meta);
  }

  get(callSid: string): SessionRecord | undefined {
    return this.sessions.get(callSid);
  }

  /** Full snapshot for a freshly connected dashboard socket. */
  snapshot(now = Date.now()): SessionRecord[] {
    this.pruneStale(now, 240_000);
    return [...this.sessions.values()].sort(
      (a, b) => b.startedAt - a.startedAt,
    );
  }

  /** Sessions whose relay socket vanished without call_ended expire. */
  private pruneStale(now: number, maxCallDurationMs: number): void {
    for (const s of this.sessions.values()) {
      const idleMs = now - (s.lastActivityAt ?? s.startedAt);
      if (s.status === "live" &&
          (now - s.startedAt > maxCallDurationMs + 60_000 || idleMs > 120_000)) {
        s.status = "ended";
        s.endedAt = (s.lastActivityAt ?? s.startedAt) + 1000;
        s.endReason = "expired";
      }
    }
  }

  /** Keep the newest maxRecent sessions; live ones are never dropped. */
  private trimRecent(): void {
    if (this.sessions.size <= this.maxRecent) return;
    const ended = [...this.sessions.values()]
      .filter((s) => s.status === "ended")
      .sort((a, b) => a.startedAt - b.startedAt);
    for (const s of ended) {
      if (this.sessions.size <= this.maxRecent) break;
      this.sessions.delete(s.callSid);
    }
  }

  toJSON(): { sessions: SessionRecord[]; rateHits: [string, number[]][] } {
    return {
      sessions: [...this.sessions.values()],
      rateHits: [...this.rateHits.entries()],
    };
  }

  static fromJSON(
    data: { sessions: SessionRecord[]; rateHits: [string, number[]][] } | undefined,
    maxConcurrent = MAX_CONCURRENT_CALLS,
    maxRecent = MAX_RECENT_SESSIONS,
  ): SessionRegistry {
    const registry = new SessionRegistry(maxConcurrent, maxRecent);
    if (data) {
      for (const s of data.sessions) registry.sessions.set(s.callSid, s);
      registry.rateHits = new Map(data.rateHits);
    }
    return registry;
  }
}
