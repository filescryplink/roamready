/**
 * Turso (libSQL) persistence via the HTTP pipeline API — plain fetch,
 * no extra dependency. Durable Objects stay the realtime/session
 * layer; Turso is the durable store for users, knowledge documents,
 * call session summaries and knowledge-test history.
 *
 * Config, in priority order:
 * 1. Direct: TURSO_DATABASE_URL (libsql://… or https://…) +
 *    TURSO_AUTH_TOKEN (secret store only).
 * 2. Via the Vercel proxy: LLM_PROXY_URL + LLM_PROXY_SECRET. The
 *    proxy holds TURSO_DATABASE_URL/TURSO_AUTH_TOKEN in its own
 *    Vercel env (provisioned by the Vercel Turso integration), so no
 *    Turso token ever has to be transferred into Cloudflare. The
 *    Worker POSTs the same libSQL pipeline body to {proxy}/api/db
 *    with the shared proxy secret.
 * Missing both -> null client -> DO storage exactly as before.
 * All queries are parameterized; errors never echo token/URL.
 */

export type SqlValue = string | number | null;

export interface TursoRow {
  [column: string]: SqlValue;
}

type FetchFn = typeof fetch;

function encodeArg(value: SqlValue): { type: string; value?: string } {
  if (value === null) return { type: "null" };
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { type: "integer", value: String(value) }
      : { type: "float", value: String(value) };
  }
  return { type: "text", value };
}

function decodeValue(cell: { type: string; value?: string } | null): SqlValue {
  if (!cell || cell.type === "null") return null;
  if (cell.type === "integer" || cell.type === "float") {
    return Number(cell.value ?? 0);
  }
  return cell.value ?? "";
}

export class TursoClient {
  private pipelineUrl: string;

  /**
   * @param endpoint Direct mode: database URL (libsql://…/https://…),
   *   pipeline path appended. Proxy mode: full pipeline endpoint URL
   *   ending in /api/db, used as-is.
   */
  constructor(
    endpoint: string,
    private authToken: string,
    private fetchFn: FetchFn = fetch,
  ) {
    const base = endpoint.replace(/^libsql:\/\//, "https://").replace(/\/$/, "");
    this.pipelineUrl = base.endsWith("/api/db") ? base : `${base}/v2/pipeline`;
  }

  /** Run parameterized statements in one pipeline request. */
  async execute(
    statements: Array<{ sql: string; args?: SqlValue[] }>,
  ): Promise<TursoRow[][]> {
    const res = await this.fetchFn(this.pipelineUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.authToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        requests: [
          ...statements.map((s) => ({
            type: "execute",
            stmt: { sql: s.sql, args: (s.args ?? []).map(encodeArg) },
          })),
          { type: "close" },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);
    const data = (await res.json()) as {
      results: Array<{
        type: string;
        response?: {
          result?: {
            cols: Array<{ name: string }>;
            rows: Array<Array<{ type: string; value?: string }>>;
          };
        };
        error?: { message: string };
      }>;
    };
    const out: TursoRow[][] = [];
    for (const result of data.results) {
      if (result.type === "error") {
        throw new Error("Turso query failed");
      }
      const r = result.response?.result;
      if (!r) {
        out.push([]);
        continue;
      }
      out.push(
        r.rows.map((row) => {
          const obj: TursoRow = {};
          r.cols.forEach((col, i) => {
            obj[col.name] = decodeValue(row[i]);
          });
          return obj;
        }),
      );
    }
    return out;
  }

  async query(sql: string, args: SqlValue[] = []): Promise<TursoRow[]> {
    const [rows] = await this.execute([{ sql, args }]);
    return rows;
  }
}

export interface TursoEnv {
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
  LLM_PROXY_URL?: string;
  LLM_PROXY_SECRET?: string;
}

/** Which Turso path config selects, without any network call. */
export function tursoMode(env: TursoEnv): "direct" | "proxy" | null {
  if (env.TURSO_DATABASE_URL && env.TURSO_AUTH_TOKEN) return "direct";
  if (env.LLM_PROXY_URL && env.LLM_PROXY_SECRET) return "proxy";
  return null;
}

export function tursoFromEnv(env: TursoEnv): TursoClient | null {
  const mode = tursoMode(env);
  if (mode === "direct") {
    return new TursoClient(env.TURSO_DATABASE_URL!, env.TURSO_AUTH_TOKEN!);
  }
  if (mode === "proxy") {
    let origin: string;
    try {
      origin = new URL(env.LLM_PROXY_URL!).origin;
    } catch {
      return null;
    }
    return new TursoClient(`${origin}/api/db`, env.LLM_PROXY_SECRET!);
  }
  return null;
}

/** Idempotent schema migration; safe to run on every cold start. */
export const MIGRATION_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
     google_sub TEXT PRIMARY KEY,
     email TEXT NOT NULL DEFAULT '',
     display_name TEXT NOT NULL DEFAULT '',
     role TEXT NOT NULL DEFAULT 'user',
     disabled INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     last_login_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS scripts (
     id TEXT PRIMARY KEY,
     owner_sub TEXT NOT NULL,
     content TEXT NOT NULL,
     version INTEGER NOT NULL DEFAULT 0,
     updated_at INTEGER
   )`,
  `CREATE INDEX IF NOT EXISTS idx_scripts_owner ON scripts(owner_sub)`,
  `CREATE TABLE IF NOT EXISTS call_sessions (
     call_sid TEXT PRIMARY KEY,
     caller_masked TEXT NOT NULL DEFAULT '',
     called_number TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'live',
     started_at INTEGER NOT NULL,
     ended_at INTEGER,
     checklist_json TEXT NOT NULL DEFAULT '[]',
     summary TEXT NOT NULL DEFAULT ''
   )`,
  `CREATE INDEX IF NOT EXISTS idx_call_sessions_started ON call_sessions(started_at DESC)`,
  `CREATE TABLE IF NOT EXISTS script_tests (
     id TEXT PRIMARY KEY,
     owner_sub TEXT NOT NULL,
     question TEXT NOT NULL,
     answer TEXT NOT NULL,
     script_version INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_script_tests_owner_time
     ON script_tests(owner_sub, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL DEFAULT '',
     updated_at INTEGER
   )`,
  `CREATE TABLE IF NOT EXISTS knowledge_docs (
     id TEXT PRIMARY KEY,
     owner_sub TEXT NOT NULL,
     title TEXT NOT NULL DEFAULT '',
     source_type TEXT NOT NULL DEFAULT 'upload',
     source_url TEXT NOT NULL DEFAULT '',
     content TEXT NOT NULL DEFAULT '',
     chars INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_knowledge_docs_owner
     ON knowledge_docs(owner_sub, created_at)`,
  `CREATE TABLE IF NOT EXISTS knowledge_state (
     owner_sub TEXT PRIMARY KEY,
     profile_json TEXT NOT NULL DEFAULT '{}',
     summary TEXT NOT NULL DEFAULT '',
     summary_updated_at INTEGER,
     version INTEGER NOT NULL DEFAULT 0,
     updated_at INTEGER
   )`,
  // Webapp -> Muse inbox: URL submissions awaiting Ella's review.
  `CREATE TABLE IF NOT EXISTS knowledge_inbox (
     id TEXT PRIMARY KEY,
     scope TEXT NOT NULL DEFAULT 'user',
     owner_sub TEXT NOT NULL DEFAULT '',
     submitted_by TEXT NOT NULL DEFAULT '',
     source_url TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'pending_review',
     pages_json TEXT NOT NULL DEFAULT '[]',
     total_chars INTEGER NOT NULL DEFAULT 0,
     error TEXT NOT NULL DEFAULT '',
     created_at INTEGER NOT NULL,
     reviewed_at INTEGER,
     review_note TEXT NOT NULL DEFAULT ''
   )`,
  `CREATE INDEX IF NOT EXISTS idx_knowledge_inbox_status
     ON knowledge_inbox(status, created_at DESC)`,
  // Homepage popup chat email leads (Setting > Email). A guest gets
  // 3 free messages, then leaves an email to keep chatting.
  `CREATE TABLE IF NOT EXISTS chat_leads (
     id TEXT PRIMARY KEY,
     email TEXT NOT NULL UNIQUE,
     language TEXT NOT NULL DEFAULT '',
     questions_json TEXT NOT NULL DEFAULT '[]',
     submissions INTEGER NOT NULL DEFAULT 1,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS idx_chat_leads_updated
     ON chat_leads(updated_at DESC)`,
  // P0+P1 durable mirrors (Lee 17/12/2026): DO stays source of
  // truth for balances/atomic ops; Turso keeps the long history
  // the DO caps (ledger 100/user, inboxes 200, logs 500).
  `CREATE TABLE IF NOT EXISTS credit_ledger (
     id TEXT PRIMARY KEY,
     owner_sub TEXT NOT NULL DEFAULT '',
     kind TEXT NOT NULL DEFAULT '',
     credits INTEGER NOT NULL DEFAULT 0,
     pack_id TEXT NOT NULL DEFAULT '',
     order_id TEXT NOT NULL DEFAULT '',
     note TEXT NOT NULL DEFAULT '',
     at INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS idx_credit_ledger_owner_at
     ON credit_ledger(owner_sub, at DESC)`,
  `CREATE TABLE IF NOT EXISTS sms_messages (
     id TEXT PRIMARY KEY,
     owner_sub TEXT NOT NULL DEFAULT '',
     direction TEXT NOT NULL DEFAULT 'in',
     from_number TEXT NOT NULL DEFAULT '',
     to_number TEXT NOT NULL DEFAULT '',
     body TEXT NOT NULL DEFAULT '',
     credits_charged INTEGER NOT NULL DEFAULT 0,
     at INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS idx_sms_messages_owner_at
     ON sms_messages(owner_sub, at DESC)`,
  `CREATE TABLE IF NOT EXISTS whatsapp_messages (
     id TEXT PRIMARY KEY,
     owner_sub TEXT NOT NULL DEFAULT '',
     direction TEXT NOT NULL DEFAULT 'in',
     from_number TEXT NOT NULL DEFAULT '',
     to_number TEXT NOT NULL DEFAULT '',
     body TEXT NOT NULL DEFAULT '',
     profile_name TEXT NOT NULL DEFAULT '',
     channel TEXT NOT NULL DEFAULT '',
     credits_charged INTEGER NOT NULL DEFAULT 0,
     at INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_owner_at
     ON whatsapp_messages(owner_sub, at DESC)`,
  `CREATE TABLE IF NOT EXISTS error_logs (
     id TEXT PRIMARY KEY,
     level TEXT NOT NULL DEFAULT 'error',
     source TEXT NOT NULL DEFAULT '',
     message TEXT NOT NULL DEFAULT '',
     at INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS idx_error_logs_at ON error_logs(at DESC)`,
  `CREATE TABLE IF NOT EXISTS verification_records (
     owner_sub TEXT PRIMARY KEY,
     status TEXT NOT NULL DEFAULT 'not_started',
     session_id TEXT NOT NULL DEFAULT '',
     updated_at INTEGER NOT NULL DEFAULT 0,
     verified_at INTEGER
   )`,
  `CREATE TABLE IF NOT EXISTS user_numbers (
     number TEXT PRIMARY KEY,
     owner_sub TEXT NOT NULL DEFAULT '',
     owner_email TEXT NOT NULL DEFAULT '',
     auto_renew INTEGER NOT NULL DEFAULT 1,
     bought_at INTEGER NOT NULL DEFAULT 0,
     renewal_at INTEGER,
     raw_json TEXT NOT NULL DEFAULT '{}'
   )`,
  `CREATE INDEX IF NOT EXISTS idx_user_numbers_owner
     ON user_numbers(owner_sub)`,
];

export async function migrate(client: TursoClient): Promise<void> {
  await client.execute(MIGRATION_STATEMENTS.map((sql) => ({ sql })));
  // Existing databases predate called_number; add it once.
  try {
    await client.query(
      "ALTER TABLE call_sessions ADD COLUMN called_number TEXT NOT NULL DEFAULT ''",
    );
  } catch { /* column already exists */ }
  try {
    await client.query(
      "ALTER TABLE users ADD COLUMN login_count INTEGER NOT NULL DEFAULT 1",
    );
  } catch { /* column already exists */ }
}

/**
 * Best-effort write with one retry. Turso trouble must never break a
 * phone call: failures are logged (no token/URL) and swallowed.
 */
export async function tursoBestEffort(
  client: TursoClient | null,
  label: string,
  fn: (client: TursoClient) => Promise<void>,
): Promise<boolean> {
  if (!client) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await fn(client);
      return true;
    } catch {
      if (attempt === 1) console.warn(`[roamready] Turso write failed: ${label}`);
    }
  }
  return false;
}
