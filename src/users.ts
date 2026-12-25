import {
  defaultKnowledgeState,
  KnowledgeState,
  parseKnowledgeState,
} from "./knowledge";

/**
 * Per-Google-user workspace: own knowledge base + test history,
 * keyed by Google `sub`. Pure logic (unit-tested); the registry
 * Durable Object persists it. No Google tokens are stored.
 */

export interface KnowledgeTestEntry {
  question: string;
  reply: string;
  at: number;
  version: number;
}

export interface UserRecord {
  sub: string;
  email: string;
  name: string;
  createdAt: number;
  lastLoginAt: number;
  loginCount?: number;
  /** True once mirrored into the Google Sheet Users tab. */
  sheetSynced?: boolean;
  disabled: boolean;
  /** Admin toggle for voice use of purchased numbers. Missing on
   * legacy records means ON; only explicit false blocks calls. */
  numbersEnabled?: boolean;
  knowledge: KnowledgeState;
  testHistory: KnowledgeTestEntry[];
}

export const MAX_TEST_HISTORY = 20;

export class UserStore {
  private users = new Map<string, UserRecord>();

  /** Create or refresh a user on Google login. Null if disabled.
   * ADMIN_EMAILS accounts self-heal: never treated as disabled. */
  upsertLogin(
    claims: { sub: string; email: string; name: string },
    now = Date.now(),
    adminEmailsCsv = "",
  ): UserRecord | null {
    let user = this.users.get(claims.sub);
    if (!user) {
      user = {
        sub: claims.sub,
        email: claims.email,
        name: claims.name,
        createdAt: now,
        lastLoginAt: now,
        loginCount: 1,
        disabled: false,
        numbersEnabled: true,
        knowledge: defaultKnowledgeState(),
        testHistory: [],
      };
      this.users.set(claims.sub, user);
    } else {
      user.email = claims.email || user.email;
      user.name = claims.name || user.name;
      user.lastLoginAt = now;
      user.loginCount = (user.loginCount ?? 1) + 1;
    }
    if (isAdminEmail(user.email, adminEmailsCsv)) user.disabled = false;
    return user.disabled ? null : user;
  }

  get(sub: string, adminEmailsCsv = ""): UserRecord | undefined {
    const user = this.users.get(sub);
    if (!user) return undefined;
    if (isAdminEmail(user.email, adminEmailsCsv)) user.disabled = false;
    return user.disabled ? undefined : user;
  }

  /** Raw record lookup for admin management (includes disabled). */
  peek(sub: string): UserRecord | undefined {
    return this.users.get(sub);
  }

  /** Exact-email lookup (case-insensitive) for admin credit top-up. */
  findByEmail(email: string): UserRecord | undefined {
    const target = email.trim().toLowerCase();
    if (!target) return undefined;
    return [...this.users.values()]
      .find((u) => u.email.trim().toLowerCase() === target);
  }

  recordTest(sub: string, entry: KnowledgeTestEntry): void {
    const user = this.get(sub);
    if (!user) return;
    user.testHistory.unshift(entry);
    user.testHistory = user.testHistory.slice(0, MAX_TEST_HISTORY);
  }

  /** Admin view: metadata only, never another user's knowledge. */
  listForAdmin(adminEmailsCsv = ""): Array<{
    sub: string;
    email: string;
    name: string;
    createdAt: number;
    lastLoginAt: number;
    disabled: boolean;
    numbersEnabled: boolean;
    isAdmin: boolean;
    knowledgeVersion: number;
    loginCount: number;
  }> {
    return [...this.users.values()]
      .sort((a, b) => b.lastLoginAt - a.lastLoginAt)
      .map((u) => ({
        sub: u.sub,
        email: u.email,
        name: u.name,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
        disabled: u.disabled && !isAdminEmail(u.email, adminEmailsCsv),
        numbersEnabled: purchasedNumbersEnabled(u, adminEmailsCsv),
        isAdmin: isAdminEmail(u.email, adminEmailsCsv),
        knowledgeVersion: u.knowledge?.version ?? 0,
        loginCount: u.loginCount ?? 1,
      }));
  }

  /** Server-side search + pagination for the admin Users tab. */
  searchForAdmin(
    adminEmailsCsv = "",
    query = "",
    page = 1,
    pageSize = 10,
  ): { users: ReturnType<UserStore["listForAdmin"]>; total: number; page: number; pages: number } {
    const q = query.trim().toLowerCase().slice(0, 100);
    const all = this.listForAdmin(adminEmailsCsv).filter(
      (u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q),
    );
    const size = Math.min(50, Math.max(1, Math.floor(pageSize) || 10));
    const pages = Math.max(1, Math.ceil(all.length / size));
    const current = Math.min(pages, Math.max(1, Math.floor(page) || 1));
    return {
      users: all.slice((current - 1) * size, current * size),
      total: all.length, page: current, pages,
    };
  }

  setDisabled(
    sub: string,
    disabled: boolean,
    adminEmailsCsv = "",
    actorSub = "",
  ): boolean {
    const user = this.users.get(sub);
    if (!user) return false;
    // Admins (and the acting admin themself) can never be disabled.
    if (disabled && (sub === actorSub || isAdminEmail(user.email, adminEmailsCsv))) {
      return false;
    }
    user.disabled = disabled;
    return true;
  }

  /** Admin voice gate for a user's purchased numbers. Turning OFF
   * is refused for admin accounts (hotline must never lock) and
   * for the acting admin; turning back ON always restores. */
  setNumbersEnabled(
    sub: string,
    enabled: boolean,
    adminEmailsCsv = "",
    actorSub = "",
  ): boolean {
    const user = this.users.get(sub);
    if (!user) return false;
    if (!enabled && (sub === actorSub ||
        isAdminEmail(user.email, adminEmailsCsv))) {
      return false;
    }
    user.numbersEnabled = enabled;
    return true;
  }

  toJSON(): UserRecord[] {
    return [...this.users.values()];
  }

  static fromJSON(data: UserRecord[] | undefined): UserStore {
    const store = new UserStore();
    if (data) {
      for (const u of data) {
        // Legacy records carried an agent `script`; knowledge starts
        // fresh (the script feature was replaced 2026-12-14).
        u.knowledge = parseKnowledgeState(
          (u as { knowledge?: unknown }).knowledge,
        );
        u.testHistory = Array.isArray(u.testHistory)
          ? u.testHistory.map((e) => ({
              question: String(e.question ?? ""),
              reply: String(e.reply ?? ""),
              at: Number(e.at ?? 0),
              version: Number(
                (e as { version?: unknown; scriptVersion?: unknown }).version ??
                  (e as { scriptVersion?: unknown }).scriptVersion ??
                  0,
              ),
            }))
          : [];
        u.loginCount = Number(u.loginCount ?? 1) || 1;
        // Legacy users default ON so existing lines keep working.
        u.numbersEnabled = u.numbersEnabled !== false;
        store.users.set(u.sub, u);
      }
    }
    return store;
  }
}

export function isAdminEmail(email: string, adminEmailsCsv: string): boolean {
  if (!email) return false;
  return adminEmailsCsv
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}

/**
 * Administration gate (Google-login only): no session -> 401,
 * signed-in non-admin -> 403, ADMIN_EMAILS account -> ok even if a
 * stale disabled flag exists (admins self-heal, never locked out).
 */
export function adminAccess(
  session: { email: string } | null,
  adminEmailsCsv: string,
  accountActive: boolean,
): { ok: true } | { ok: false; status: 401 | 403 } {
  if (!session) return { ok: false, status: 401 };
  if (isAdminEmail(session.email, adminEmailsCsv)) return { ok: true };
  if (!accountActive) return { ok: false, status: 403 };
  return { ok: false, status: 403 };
}

/** Voice use of purchased numbers: default ON, admin always ON. */
export function purchasedNumbersEnabled(
  user: Pick<UserRecord, "email" | "numbersEnabled"> | undefined,
  adminEmailsCsv = "",
): boolean {
  if (!user) return true;
  if (isAdminEmail(user.email, adminEmailsCsv)) return true;
  return user.numbersEnabled !== false;
}
