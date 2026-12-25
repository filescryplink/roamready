import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("dashboard load is one bootstrap request, owned numbers eager, cached", async () => {
  const js = await readFile("public/app.js", "utf8");
  assert.match(js, /api\("\/api\/bootstrap", \{\s*token: userToken, timeoutMs: 10000,?\s*\}\)/);
  assert.doesNotMatch(js, /api\("\/api\/config"\)/);
  assert.doesNotMatch(js, /api\("\/api\/user\/state"/);
  assert.match(js, /apiInFlight/);
  assert.match(js, /if \(keysReady\) loadOwnedNumbers\(\);/);
  assert.match(js, /ownedLoadedAt/);
  assert.match(js, /"buyInsufficientBlocked": "Insufficient balance"/);
  assert.match(js, /"buyInsufficientBlocked": "Số dư không đủ"/);
});

test("worker combines call registry requests and batches Turso", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(worker, /\/call-prepare/);
  assert.match(worker, /\/call-context/);
  assert.match(worker, /isPartialPrompt/);
  assert.match(worker, /usersCache/);
  const persist = worker.slice(worker.indexOf("Persist a knowledge state"));
  assert.match(persist.slice(0, 400), /ONE batched pipeline/);
  assert.match(persist.slice(0, 3000), /\.\.\.state\.docs\.map/);
});

test("setting users admin-only, lazy, server search/pagination", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(html, /id="tab-setting"[^>]*hidden/);
  assert.match(html, /id="mobile-tab-setting" hidden/);
  assert.doesNotMatch(html, /id="tab-users"|data-tab="users"|data-mobile-tab="users"/);
  assert.match(html, /id="users-search"/);
  // Admin-only, but the guard waits for bootstrap so an admin
  // reloading on Setting is not bounced to Live before role loads.
  assert.match(js, /const roleFallback = name === "setting" && bootstrapRoleKnown && !isAdminUser;/);
  assert.match(js, /if \(roleFallback\) name = "live";/);
  assert.match(js, /if \(name === "users"\) \{\s*name = "setting";\s*selectSettingSection\("users", false, false\);/);
  assert.match(js, /if \(name === "users"\) loadUsersTab\(\)/);
  assert.match(worker, /searchForAdmin/);
  assert.doesNotMatch(worker, /adminUsers: store\.listForAdmin/);
});
