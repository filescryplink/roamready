/**
 * Pure statement builders for the Turso P0+P1 durable mirrors
 * (Lee 17/12/2026). The Durable Object stays the source of truth
 * for balances and atomic ops; Turso receives best-effort copies
 * of the history the DO caps (ledger 100/user, inboxes 200,
 * error logs 500) plus KYC / user-number / full-user state.
 * Append-only tables use INSERT OR IGNORE (idempotent retries and
 * backfill); state tables use INSERT OR REPLACE.
 */
import type { BillingAccounts } from "./billing";
import type { VerificationRecord } from "./didit";
import type { ErrorLog } from "./error-logs";
import type { WhatsAppInboxMessage } from "./messages";
import { renewalAnniversary, type OwnedNumberRecord } from "./number-renewal";
import type { SqlValue } from "./turso";
import type { UserRecord } from "./users";

export interface MirrorStatement {
  sql: string;
  args: SqlValue[];
}

const str = (v: unknown, max = 500): string =>
  typeof v === "string" ? v.slice(0, max) : "";
const int = (v: unknown): number => Math.floor(Number(v) || 0);

/** Ledger entry ids are only unique per owner (e.g. usage:<ts>:<n>),
 * so the Turso PK prefixes the owner sub. */
export function ledgerRowId(ownerSub: string, entryId: string): string {
  return `${ownerSub}:${entryId}`;
}

export function creditLedgerStatements(
  accounts: BillingAccounts,
  onlyIds?: Set<string>,
): MirrorStatement[] {
  const out: MirrorStatement[] = [];
  for (const [sub, account] of Object.entries(accounts)) {
    for (const e of account.entries ?? []) {
      if (!e.id) continue;
      const id = ledgerRowId(sub, e.id);
      if (onlyIds && !onlyIds.has(id)) continue;
      out.push({
        sql: `INSERT OR IGNORE INTO credit_ledger
          (id, owner_sub, kind, credits, pack_id, order_id, note, at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [id, sub, e.kind, int(e.credits), e.packId ?? "",
          e.orderId ?? "", str(e.note, 200), int(e.at)],
      });
    }
  }
  return out;
}

export interface SmsInboxRecord {
  sid?: unknown;
  ownerSub?: unknown;
  direction?: unknown;
  from?: unknown;
  to?: unknown;
  body?: unknown;
  creditsCharged?: unknown;
  at?: unknown;
  [key: string]: unknown;
}

/** SMS rows without a Twilio sid get a stable synthetic id so
 * re-mirroring the same inbox stays idempotent. */
export function smsRowId(r: SmsInboxRecord): string {
  const sid = str(r.sid, 128);
  if (sid) return sid;
  return `sms:${int(r.at)}:${str(r.from, 32)}:${str(r.to, 32)}:` +
    str(r.body, 1600).length;
}

export function smsMessageStatements(
  inbox: SmsInboxRecord[],
  onlyIds?: Set<string>,
): MirrorStatement[] {
  const out: MirrorStatement[] = [];
  for (const r of inbox) {
    const id = smsRowId(r);
    if (onlyIds && !onlyIds.has(id)) continue;
    out.push({
      sql: `INSERT OR IGNORE INTO sms_messages
        (id, owner_sub, direction, from_number, to_number, body,
         credits_charged, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, str(r.ownerSub, 128),
        r.direction === "out" ? "out" : "in",
        str(r.from, 32), str(r.to, 32), str(r.body, 1600),
        Math.max(0, int(r.creditsCharged)), int(r.at)],
    });
  }
  return out;
}

export function whatsappRowId(m: WhatsAppInboxMessage): string {
  if (m.id) return m.id;
  return `wa:${int(m.at)}:${m.from}:${m.to}:${m.body.length}`;
}

export function whatsappMessageStatements(
  inbox: WhatsAppInboxMessage[],
  onlyIds?: Set<string>,
): MirrorStatement[] {
  const out: MirrorStatement[] = [];
  for (const m of inbox) {
    const id = whatsappRowId(m);
    if (onlyIds && !onlyIds.has(id)) continue;
    out.push({
      sql: `INSERT OR IGNORE INTO whatsapp_messages
        (id, owner_sub, direction, from_number, to_number, body,
         profile_name, channel, credits_charged, at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, m.ownerSub, m.direction, m.from, m.to,
        str(m.body, 1600), str(m.profileName, 80), str(m.channel, 16),
        Math.max(0, int(m.creditsCharged)), int(m.at)],
    });
  }
  return out;
}

export function errorLogStatements(logs: ErrorLog[]): MirrorStatement[] {
  return logs.filter((l) => l.id).map((l) => ({
    sql: `INSERT OR IGNORE INTO error_logs
      (id, level, source, message, at) VALUES (?, ?, ?, ?, ?)`,
    args: [l.id, l.level, str(l.source, 80), str(l.message, 1000), int(l.at)],
  }));
}

export function verificationStatements(
  records: Record<string, VerificationRecord>,
): MirrorStatement[] {
  return Object.entries(records).map(([sub, r]) => ({
    sql: `INSERT OR REPLACE INTO verification_records
      (owner_sub, status, session_id, updated_at, verified_at)
      VALUES (?, ?, ?, ?, ?)`,
    args: [sub, r.status, r.sessionId ?? "", int(r.updatedAt),
      r.verifiedAt ? int(r.verifiedAt) : null],
  }));
}

export function userNumberStatements(
  userNumbers: Record<string, OwnedNumberRecord[]>,
  emailBySub: Record<string, string> = {},
): MirrorStatement[] {
  const out: MirrorStatement[] = [];
  for (const [sub, records] of Object.entries(userNumbers)) {
    for (const rec of records ?? []) {
      const number = str(rec.phoneNumber, 32);
      if (!number) continue;
      const boughtAt = int(rec.at);
      out.push({
        sql: `INSERT OR REPLACE INTO user_numbers
          (number, owner_sub, owner_email, auto_renew, bought_at,
           renewal_at, raw_json) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [number, sub, emailBySub[sub] ?? "",
          rec.autoRenew === false ? 0 : 1, boughtAt,
          boughtAt
            ? renewalAnniversary(boughtAt, (rec.renewalCyclesCharged ?? 0) + 1)
            : null,
          JSON.stringify(rec).slice(0, 4000)],
      });
    }
  }
  return out;
}

/** Full user rows (incl. disabled + login_count). Knowledge/test
 * history stay in their own Turso tables, not duplicated here. */
export function userStatements(
  users: UserRecord[],
  isAdmin: (email: string) => boolean,
): MirrorStatement[] {
  return users.filter((u) => u.sub).map((u) => ({
    sql: `INSERT OR REPLACE INTO users
      (google_sub, email, display_name, role, disabled, created_at,
       last_login_at, login_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [u.sub, u.email, u.name,
      isAdmin(u.email) ? "admin" : "user",
      u.disabled && !isAdmin(u.email) ? 1 : 0,
      int(u.createdAt), int(u.lastLoginAt), int(u.loginCount ?? 1)],
  }));
}
