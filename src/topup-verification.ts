/**
 * Email verification for admin -> user credit top-ups (Lee 17/12/2026).
 * A 6-digit code is emailed to the calling admin via Resend; only its
 * SHA-256 hash is stored. Plaintext codes are never stored or logged.
 */

export const TOPUP_CODE_TTL_MS = 10 * 60 * 1000;
export const TOPUP_CODE_MAX_ATTEMPTS = 5;
export const TOPUP_CODE_MAX_SENDS = 3;
export const TOPUP_CODE_RESEND_COOLDOWN_MS = 60 * 1000;
export const TOPUP_CODE_RATE_LIMIT = 5;
export const TOPUP_CODE_RATE_WINDOW_MS = 10 * 60 * 1000;

export interface PendingCreditTopUp {
  id: string;
  adminSub: string;
  adminEmail: string;
  targetSub: string;
  targetEmail: string;
  amount: number;
  kind?: "topup" | "reset";
  codeHash: string;
  createdAt: number;
  expiresAt: number;
  lastSentAt: number;
  sends: number;
  attempts: number;
  consumedAt: number | null;
}

export function generateVerificationCode(
  random: () => number = () => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x100000000;
  },
): string {
  return String(Math.floor(random() * 1_000_000)).padStart(6, "0");
}

export async function hashVerificationCode(
  pendingId: string,
  code: string,
): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${pendingId}:${code}`),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Constant-time-ish comparison of two hex hash strings. */
export function hashesEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createPendingTopUp(input: {
  id: string;
  adminSub: string;
  adminEmail: string;
  targetSub: string;
  targetEmail: string;
  amount: number;
  kind?: "topup" | "reset";
  code: string;
  now?: number;
}): Promise<PendingCreditTopUp> {
  const now = input.now ?? Date.now();
  return {
    id: input.id,
    adminSub: input.adminSub,
    adminEmail: input.adminEmail,
    targetSub: input.targetSub,
    targetEmail: input.targetEmail,
    amount: input.amount,
    kind: input.kind ?? "topup",
    codeHash: await hashVerificationCode(input.id, input.code),
    createdAt: now,
    expiresAt: now + TOPUP_CODE_TTL_MS,
    lastSentAt: now,
    sends: 1,
    attempts: 0,
    consumedAt: null,
  };
}

export type VerifyCodeResult =
  | { ok: true }
  | {
      ok: false;
      code:
        | "already_used"
        | "code_expired"
        | "too_many_attempts"
        | "invalid_code";
      attemptsLeft?: number;
    };

/**
 * Check a submitted code against a pending top-up. Mutates attempts on
 * a wrong code; the caller persists the pending record afterwards.
 * Does not consume — consumption happens only after the transfer runs.
 */
export async function verifyPendingCode(
  pending: PendingCreditTopUp,
  code: string,
  now = Date.now(),
): Promise<VerifyCodeResult> {
  if (pending.consumedAt !== null) return { ok: false, code: "already_used" };
  if (now > pending.expiresAt) return { ok: false, code: "code_expired" };
  if (pending.attempts >= TOPUP_CODE_MAX_ATTEMPTS) {
    return { ok: false, code: "too_many_attempts", attemptsLeft: 0 };
  }
  const candidate = await hashVerificationCode(pending.id, code.trim());
  if (!hashesEqual(candidate, pending.codeHash)) {
    pending.attempts += 1;
    const attemptsLeft = Math.max(
      0,
      TOPUP_CODE_MAX_ATTEMPTS - pending.attempts,
    );
    return {
      ok: false,
      code: attemptsLeft === 0 ? "too_many_attempts" : "invalid_code",
      attemptsLeft,
    };
  }
  return { ok: true };
}

export type ResendCheckResult =
  | { ok: true }
  | {
      ok: false;
      code: "already_used" | "code_expired" | "resend_limit" | "resend_cooldown";
      retryAfterSeconds?: number;
    };

export function checkResendAllowed(
  pending: PendingCreditTopUp,
  now = Date.now(),
): ResendCheckResult {
  if (pending.consumedAt !== null) return { ok: false, code: "already_used" };
  if (now > pending.expiresAt) return { ok: false, code: "code_expired" };
  if (pending.sends >= TOPUP_CODE_MAX_SENDS) {
    return { ok: false, code: "resend_limit" };
  }
  const waitMs = pending.lastSentAt + TOPUP_CODE_RESEND_COOLDOWN_MS - now;
  if (waitMs > 0) {
    return {
      ok: false,
      code: "resend_cooldown",
      retryAfterSeconds: Math.ceil(waitMs / 1000),
    };
  }
  return { ok: true };
}

/** Rotate to a fresh code for a resend; extends the expiry window. */
export async function rotatePendingCode(
  pending: PendingCreditTopUp,
  code: string,
  now = Date.now(),
): Promise<void> {
  pending.codeHash = await hashVerificationCode(pending.id, code);
  pending.lastSentAt = now;
  pending.expiresAt = now + TOPUP_CODE_TTL_MS;
  pending.sends += 1;
  // Attempts are NOT reset on resend: 5 wrong guesses total across
  // every code issued for this pending top-up.
}

/** Drop expired pendings; keep consumed tombstones 1h for replay errors. */
export function prunePendings(
  pendings: Record<string, PendingCreditTopUp>,
  now = Date.now(),
): Record<string, PendingCreditTopUp> {
  const kept: Record<string, PendingCreditTopUp> = {};
  for (const [id, p] of Object.entries(pendings)) {
    const deadline = p.consumedAt !== null
      ? p.consumedAt + 60 * 60 * 1000
      : p.expiresAt;
    if (now <= deadline) kept[id] = p;
  }
  return kept;
}

/** Sliding-window rate limit check for code requests per admin. */
export function checkCodeRequestRate(
  timestamps: number[],
  now = Date.now(),
): { allowed: boolean; kept: number[] } {
  const kept = timestamps.filter(
    (ts) => now - ts < TOPUP_CODE_RATE_WINDOW_MS,
  );
  return { allowed: kept.length < TOPUP_CODE_RATE_LIMIT, kept };
}

export function verificationEmail(input: {
  code: string;
  amount: number;
  targetEmail: string;
  kind?: "topup" | "reset";
}): { subject: string; text: string } {
  const amount = input.amount.toLocaleString("en-US");
  if (input.kind === "reset") {
    return {
      subject: "RoamReady verification code for credit reset",
      text: [
        `Your RoamReady verification code is: ${input.code}`,
        ``,
        `It confirms resetting user ${input.targetEmail} from ${amount} credits to 0. The credits are removed and NOT returned to your admin balance.`,
        `The code expires in 10 minutes.`,
        ``,
        `Mã xác minh RoamReady của anh là: ${input.code}`,
        `Mã dùng để xác nhận reset user ${input.targetEmail} từ ${amount} credits về 0. Credits bị xóa và KHÔNG trả lại số dư admin. Mã hết hạn sau 10 phút.`,
        ``,
        `If you did not request this, ignore this email — no credits will move.`,
        `Nếu anh không yêu cầu, hãy bỏ qua email này — credits sẽ không bị chuyển.`,
      ].join("\n"),
    };
  }
  return {
    subject: "RoamReady verification code for credit top-up",
    text: [
      `Your RoamReady verification code is: ${input.code}`,
      ``,
      `It confirms topping up ${amount} credits to user ${input.targetEmail}, deducted from your admin balance.`,
      `The code expires in 10 minutes.`,
      ``,
      `Mã xác minh RoamReady của anh là: ${input.code}`,
      `Mã dùng để xác nhận nạp ${amount} credits cho user ${input.targetEmail}, trừ từ số dư admin. Mã hết hạn sau 10 phút.`,
      ``,
      `If you did not request this, ignore this email — no credits will move.`,
      `Nếu anh không yêu cầu, hãy bỏ qua email này — credits sẽ không bị chuyển.`,
    ].join("\n"),
  };
}

export interface ResendSendResult {
  ok: boolean;
  status: number;
}

/** Send the code via Resend. fetchFn is injectable for tests. */
export async function sendVerificationEmail(input: {
  apiKey: string;
  from: string;
  to: string;
  code: string;
  amount: number;
  targetEmail: string;
  kind?: "topup" | "reset";
  fetchFn?: typeof fetch;
}): Promise<ResendSendResult> {
  const fetchFn = input.fetchFn ?? fetch;
  const email = verificationEmail(input);
  try {
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: input.from,
        to: [input.to],
        subject: email.subject,
        text: email.text,
      }),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}
