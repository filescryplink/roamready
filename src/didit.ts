/**
 * Didit identity verification (KYC) for RoamReady users
 * (Lee 17/12/2026, Twilio-Trust-Hub-style user verification).
 * Hosted flow: Worker creates a session, user verifies on Didit,
 * decision arrives by webhook and/or decision polling.
 * Docs: POST https://verification.didit.me/v3/session/
 * header x-api-key (server-side only), body workflow_id +
 * vendor_data (our user sub) + callback.
 */

export type VerificationStatus =
  | "not_started" | "in_progress" | "in_review"
  | "approved" | "declined" | "expired" | "abandoned";

export interface VerificationRecord {
  status: VerificationStatus;
  sessionId?: string;
  updatedAt: number;
  verifiedAt?: number;
}

/** Map Didit session status strings to our status. */
export function mapDiditStatus(raw: unknown): VerificationStatus {
  const s = String(raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "approved") return "approved";
  if (s === "declined") return "declined";
  if (s === "in_review" || s === "resubmitted") return "in_review";
  if (s === "expired" || s === "kyc_expired") return "expired";
  if (s === "abandoned") return "abandoned";
  if (s === "not_started" || s === "") return "not_started";
  return "in_progress"; // In Progress / Awaiting User / unknown
}

export function diditSessionBody(input: {
  workflowId: string;
  vendorData: string;
  callback: string;
  email?: string;
}): Record<string, unknown> {
  return {
    workflow_id: input.workflowId,
    vendor_data: input.vendorData,
    callback: input.callback,
    callback_method: "both",
    ...(input.email
      ? { contact_details: { email: input.email, send_notification_emails: false } }
      : {}),
  };
}

/** Parse a Didit webhook/decision payload defensively. */
export function parseDiditEvent(raw: unknown): {
  sessionId: string; vendorData: string; status: VerificationStatus;
} | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const sessionId = String(r.session_id ?? r.sessionId ?? "");
  const vendorData = String(r.vendor_data ?? r.vendorData ?? "");
  if (!sessionId && !vendorData) return null;
  return { sessionId, vendorData, status: mapDiditStatus(r.status) };
}

export function parseVerificationRecords(
  raw: unknown,
): Record<string, VerificationRecord> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, VerificationRecord> = {};
  for (const [sub, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>;
    out[sub] = {
      status: mapDiditStatus(r.status === "not_started" ? "" : r.status),
      sessionId: typeof r.sessionId === "string" ? r.sessionId : undefined,
      updatedAt: Number(r.updatedAt ?? 0),
      verifiedAt: Number(r.verifiedAt ?? 0) || undefined,
    };
  }
  return out;
}
