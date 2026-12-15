/**
 * Homepage popup chat email leads.
 *
 * A guest visitor may send up to FREE_GUEST_MESSAGES messages; after
 * that the popup asks for an email address before chatting further.
 * Submitting the email stores a lead (admin: Setting > Email) and
 * unlocks the chat for that browser. Signed-in users never see the
 * gate. Pure logic only — storage lives in the registry Durable
 * Object (DO storage + Turso mirror), like chat knowledge.
 */

export const FREE_GUEST_MESSAGES = 3;
export const MAX_CHAT_LEADS = 1000;

export interface ChatLead {
  id: string;
  email: string;
  language: string;
  /** The visitor's first questions (user messages only, capped). */
  questions: string[];
  submissions: number;
  /** True once the lead row reached the connected Google Sheet. */
  sheetSynced?: boolean;
  createdAt: number;
  updatedAt: number;
}

const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length < 5 || email.length > 254) return null;
  if (!EMAIL_RE.test(email)) return null;
  const [local, domain] = email.split("@");
  if (!local || local.length > 64 || !domain || !domain.includes(".")) {
    return null;
  }
  return email;
}

export function sanitizeLeadQuestions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const text = item.trim().slice(0, 300);
    if (text) out.push(text);
    if (out.length >= FREE_GUEST_MESSAGES) break;
  }
  return out;
}

export function parseChatLeads(raw: unknown): ChatLead[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatLead[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const lead = item as Partial<ChatLead>;
    const email = normalizeEmail(lead.email);
    if (!email || typeof lead.id !== "string" || !lead.id) continue;
    out.push({
      id: lead.id,
      email,
      language: typeof lead.language === "string" ? lead.language.slice(0, 10) : "",
      questions: sanitizeLeadQuestions(lead.questions),
      submissions:
        typeof lead.submissions === "number" && lead.submissions > 0
          ? Math.floor(lead.submissions)
          : 1,
      sheetSynced: lead.sheetSynced === true,
      createdAt: typeof lead.createdAt === "number" ? lead.createdAt : 0,
      updatedAt: typeof lead.updatedAt === "number" ? lead.updatedAt : 0,
    });
    if (out.length >= MAX_CHAT_LEADS) break;
  }
  return out;
}

/**
 * Insert or refresh a lead by email (same email keeps its id, so a
 * browser that already unlocked stays unlocked). Newest first.
 */
export function upsertChatLead(
  leads: ChatLead[],
  input: { email: string; language: string; questions: string[] },
  now: number,
  newId: () => string,
): { leads: ChatLead[]; lead: ChatLead; created: boolean } {
  const existing = leads.find((lead) => lead.email === input.email);
  if (existing) {
    const lead: ChatLead = {
      ...existing,
      language: input.language || existing.language,
      questions: input.questions.length ? input.questions : existing.questions,
      submissions: existing.submissions + 1,
      updatedAt: now,
    };
    return {
      leads: [lead, ...leads.filter((item) => item.id !== lead.id)],
      lead,
      created: false,
    };
  }
  const lead: ChatLead = {
    id: newId(),
    email: input.email,
    language: input.language,
    questions: input.questions,
    submissions: 1,
    createdAt: now,
    updatedAt: now,
  };
  return { leads: [lead, ...leads].slice(0, MAX_CHAT_LEADS), lead, created: true };
}

export function searchChatLeads(leads: ChatLead[], query: string): ChatLead[] {
  const q = query.trim().toLowerCase();
  const sorted = [...leads].sort((a, b) => b.updatedAt - a.updatedAt);
  if (!q) return sorted;
  return sorted.filter(
    (lead) =>
      lead.email.includes(q) ||
      lead.questions.some((question) => question.toLowerCase().includes(q)),
  );
}

/**
 * Gate decision for one popup turn. `userTurns` is how many user
 * messages the visitor has sent in total (this one included).
 */
export function chatGateAllows(input: {
  userTurns: number;
  signedIn: boolean;
  leadUnlocked: boolean;
}): boolean {
  if (input.signedIn || input.leadUnlocked) return true;
  return input.userTurns <= FREE_GUEST_MESSAGES;
}
