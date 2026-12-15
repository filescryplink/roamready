import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Regression: summarize/test gate calls must forward the cookie session,
// not only the Bearer token. The dashboard authenticates by cookie, so
// omitting cookieToken made Summarize/Try-agent return
// "Sign in with Google as an admin..." for a signed-in admin.
test("knowledge summarize/test forwards cookieToken to registry", () => {
  const src = readFileSync(join(__dirname, "../../worker/index.ts"), "utf8");
  assert.match(src, /\$\{action\}-gate`[\s\S]{0,200}cookieToken/);
  assert.match(src, /summarize-save`[\s\S]{0,200}cookieToken/);
  assert.match(src, /knowledge\/test-record[\s\S]{0,300}cookieToken/);
});
