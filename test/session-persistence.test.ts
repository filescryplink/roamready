import assert from "node:assert/strict";
import { test } from "node:test";
import { signSessionToken, verifySessionToken } from "../src/session-auth";

// Simulate several Worker/DO isolates sharing one DO storage record:
// isolate A mints/loads the signing key and issues a token; fresh
// isolates B/C (empty in-memory caches) load the same stored key and
// must verify the same token for its full 2h life.
test("session token verifies across isolates sharing stored signing key", async () => {
  const storage = new Map<string, string>();
  async function isolateKey(): Promise<string> {
    let key = storage.get("adminSigningKey");
    if (!key) {
      key = [...crypto.getRandomValues(new Uint8Array(32))]
        .map((b) => b.toString(16).padStart(2, "0")).join("");
      storage.set("adminSigningKey", key);
    }
    return key;
  }
  const t0 = Date.now();
  const token = await signSessionToken(await isolateKey(),
    { sub: "s1", email: "a@example.com", name: "A" }, t0);
  for (const at of [t0, t0 + 60_000, t0 + 119 * 60_000]) {
    const claims = await verifySessionToken(await isolateKey(), token, at);
    assert.equal(claims?.email, "a@example.com");
  }
  assert.equal(await verifySessionToken(await isolateKey(), token, t0 + 121 * 60_000), null);
  // A different stored key (rotated/lost) must not verify.
  const other = [...crypto.getRandomValues(new Uint8Array(32))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  assert.equal(await verifySessionToken(other, token, t0), null);
});
