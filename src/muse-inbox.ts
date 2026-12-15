/**
 * Webapp -> Muse inbox (2026-12-14).
 *
 * When an operator submits a website URL in the dashboard Knowledge
 * tab, the crawl result is recorded here with status
 * "pending_review" so Ella (in Muse) can fetch it through the
 * internal endpoint, check the extracted company information, and
 * acknowledge it with a short note that shows back on the dashboard.
 * This replaces the manual Export-file hand-off as the primary path;
 * Export stays as a fallback.
 *
 * Records live in the registry Durable Object + Turso
 * `knowledge_inbox`. The internal endpoint is authenticated with a
 * dedicated bearer secret (MUSE_INBOX_SECRET, Cloudflare secret
 * store only; Ella's copy lives in a local env file outside the
 * repo). The secret value must never appear in chat, logs or code.
 */

export type InboxStatus = "pending_review" | "reviewed" | "failed";
export type InboxScope = "user" | "system" | "chat";

export interface InboxPage {
  pageType: string;
  title: string;
  url: string;
  chars: number;
  docId: string;
}

export interface InboxRecord {
  id: string;
  scope: InboxScope;
  /** Google sub of the submitter ("system" scope: the admin's sub). */
  ownerSub: string;
  /** Submitter email, internal endpoint only — never sent to dashboard. */
  submittedBy: string;
  sourceUrl: string;
  status: InboxStatus;
  pages: InboxPage[];
  totalChars: number;
  error: string;
  createdAt: number;
  reviewedAt: number | null;
  reviewNote: string;
}

export const MAX_INBOX_RECORDS = 50;
export const MAX_REVIEW_NOTE_CHARS = 1000;

function cleanText(raw: unknown, max: number): string {
  return typeof raw === "string" ? raw.trim().slice(0, max) : "";
}

/** Normalize stored inbox records (DO/Turso JSON); garbage -> []. */
export function parseInboxRecords(raw: unknown): InboxRecord[] {
  if (!Array.isArray(raw)) return [];
  const records: InboxRecord[] = [];
  for (const entry of raw.slice(0, MAX_INBOX_RECORDS)) {
    if (!entry || typeof entry !== "object") continue;
    const r = entry as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id) continue;
    const pages: InboxPage[] = [];
    if (Array.isArray(r.pages)) {
      for (const p of r.pages.slice(0, 12)) {
        if (!p || typeof p !== "object") continue;
        const page = p as Record<string, unknown>;
        pages.push({
          pageType: cleanText(page.pageType, 60) || "Page",
          title: cleanText(page.title, 200),
          url: cleanText(page.url, 500),
          chars: Number.isFinite(page.chars) ? Number(page.chars) : 0,
          docId: cleanText(page.docId, 80),
        });
      }
    }
    records.push({
      id: r.id,
      scope: r.scope === "system" || r.scope === "chat" ? r.scope : "user",
      ownerSub: cleanText(r.ownerSub, 120),
      submittedBy: cleanText(r.submittedBy, 200),
      sourceUrl: cleanText(r.sourceUrl, 500),
      status:
        r.status === "reviewed" || r.status === "failed"
          ? r.status
          : "pending_review",
      pages,
      totalChars: Number.isFinite(r.totalChars)
        ? Number(r.totalChars)
        : pages.reduce((sum, p) => sum + p.chars, 0),
      error: cleanText(r.error, 500),
      createdAt: Number.isFinite(r.createdAt) ? Number(r.createdAt) : 0,
      reviewedAt: Number.isFinite(r.reviewedAt) ? Number(r.reviewedAt) : null,
      reviewNote: cleanText(r.reviewNote, MAX_REVIEW_NOTE_CHARS),
    });
  }
  return records;
}

export function createInboxRecord(input: {
  id: string;
  scope: InboxScope;
  ownerSub: string;
  submittedBy: string;
  sourceUrl: string;
  pages: InboxPage[];
  error?: string;
  now: number;
}): InboxRecord {
  const failed = Boolean(input.error) || input.pages.length === 0;
  return {
    id: input.id,
    scope: input.scope,
    ownerSub: input.ownerSub,
    submittedBy: input.submittedBy,
    sourceUrl: input.sourceUrl.slice(0, 500),
    status: failed ? "failed" : "pending_review",
    pages: input.pages,
    totalChars: input.pages.reduce((sum, p) => sum + p.chars, 0),
    error: (input.error ?? "").slice(0, 500),
    createdAt: input.now,
    reviewedAt: null,
    reviewNote: "",
  };
}

/** Prepend a record, newest first, capped. */
export function addInboxRecord(
  records: InboxRecord[],
  record: InboxRecord,
): InboxRecord[] {
  return [record, ...records.filter((r) => r.id !== record.id)].slice(
    0,
    MAX_INBOX_RECORDS,
  );
}

export type AckResult =
  | { ok: true; records: InboxRecord[]; record: InboxRecord }
  | { ok: false; error: string };

/** Mark one record reviewed with Ella's short note for the dashboard. */
export function ackInboxRecord(
  records: InboxRecord[],
  id: unknown,
  note: unknown,
  now: number,
): AckResult {
  if (typeof id !== "string" || !id) {
    return { ok: false, error: "Record id is required." };
  }
  const index = records.findIndex((r) => r.id === id);
  if (index < 0) return { ok: false, error: "Inbox record not found." };
  const record: InboxRecord = {
    ...records[index],
    status: "reviewed",
    reviewedAt: now,
    reviewNote: cleanText(note, MAX_REVIEW_NOTE_CHARS),
  };
  const next = records.map((r, i) => (i === index ? record : r));
  return { ok: true, records: next, record };
}

/** Records one dashboard scope may see: own submissions only. */
export function inboxForScope(
  records: InboxRecord[],
  scope: InboxScope,
  ownerSub: string,
): InboxRecord[] {
  return records.filter(
    (r) =>
      r.scope === scope &&
      (scope === "system" || scope === "chat" || r.ownerSub === ownerSub),
  );
}

/** Dashboard view: no submitter identity, no owner sub. */
export function publicInboxRecord(record: InboxRecord) {
  const { ownerSub: _ownerSub, submittedBy: _submittedBy, ...pub } = record;
  return pub;
}

/**
 * Constant-time bearer-secret check via SHA-256 digests, so neither
 * length nor prefix leaks through timing. Missing/empty configured
 * secret never authenticates.
 */
export async function verifyInboxSecret(
  provided: string,
  expected: string | undefined,
): Promise<boolean> {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const av = new Uint8Array(a);
  const bv = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < av.length; i++) diff |= av[i] ^ bv[i];
  return diff === 0;
}
