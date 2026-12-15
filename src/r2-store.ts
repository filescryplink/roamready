/**
 * Optional Cloudflare R2 storage for original knowledge documents.
 *
 * When the KNOWLEDGE_R2 binding exists, every uploaded file (original
 * text as received) and every crawled page (extracted text) is also
 * stored in the private bucket `roamready-knowledge` under a
 * deterministic key:
 *
 *   <scope>/<owner-hash>/<doc-id>
 *
 * scope is "system" (admin knowledge), "user" (private space) or
 * "chat" (homepage popup knowledge, Setting > Chat);
 * owner-hash is the first 16 hex chars of SHA-256(owner id), so keys
 * never contain a Google sub or email. The bucket is never public and
 * no public URL is issued; the team (Muse/Ella) reads objects with
 * `wrangler r2 object get roamready-knowledge/<key> --file <path>`
 * using the already-logged-in Cloudflare account, checks/summarizes
 * them, and reports back to Lee in chat. Deleting a document deletes
 * its object. Without the binding everything falls back to
 * Turso/DO-only storage exactly as before.
 */

export interface R2BucketLike {
  put(
    key: string,
    value: string,
    options?: {
      httpMetadata?: { contentType?: string };
      customMetadata?: Record<string, string>;
    },
  ): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  delete(key: string): Promise<void>;
}

export async function ownerHash(owner: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(owner),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
}

export async function r2KeyFor(
  scope: "user" | "system" | "chat",
  owner: string,
  docId: string,
): Promise<string> {
  return `${scope}/${await ownerHash(owner)}/${docId}`;
}

/** Best-effort store; returns the key, or null when R2 is absent/failed. */
export async function r2StoreDoc(
  bucket: R2BucketLike | undefined,
  scope: "user" | "system" | "chat",
  owner: string,
  docId: string,
  originalText: string,
  meta: { title: string; sourceType: string; sourceUrl: string },
): Promise<string | null> {
  if (!bucket) return null;
  const key = await r2KeyFor(scope, owner, docId);
  try {
    await bucket.put(key, originalText, {
      httpMetadata: { contentType: "text/plain; charset=utf-8" },
      customMetadata: {
        title: meta.title.slice(0, 200),
        sourceType: meta.sourceType,
        sourceUrl: meta.sourceUrl.slice(0, 500),
        scope,
      },
    });
    return key;
  } catch {
    return null;
  }
}

/** Best-effort delete of a document's object. */
export async function r2DeleteDoc(
  bucket: R2BucketLike | undefined,
  scope: "user" | "system" | "chat",
  owner: string,
  docId: string,
): Promise<boolean> {
  if (!bucket) return false;
  try {
    await bucket.delete(await r2KeyFor(scope, owner, docId));
    return true;
  } catch {
    return false;
  }
}
