import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { guardNumberPurchase } from "../src/number-guard";

test("number guard: cap, reserve, high price, unknown balance", () => {
  const base = { isAdmin: false, ownedCount: 0, basePriceUsd: 1.15, twilioBalanceUsd: 25 };
  assert.equal(guardNumberPurchase(base).ok, true);
  assert.equal(guardNumberPurchase({ ...base, ownedCount: 5 }).ok, false);
  assert.equal(guardNumberPurchase({ ...base, isAdmin: true, ownedCount: 9 }).ok, true);
  assert.equal(guardNumberPurchase({ ...base, basePriceUsd: 30 }).ok, false);
  assert.equal(guardNumberPurchase({ ...base, twilioBalanceUsd: 11 }).ok, false);
  assert.equal(guardNumberPurchase({ ...base, twilioBalanceUsd: null }).ok, false);
  const denied = guardNumberPurchase({ ...base, twilioBalanceUsd: 5 });
  assert.ok(!denied.ok && !/\$|balance/i.test(denied.error));
});

test("buy flow: serialized, guarded before deduct, no ownership slice", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(worker, /queueBuy\(async \(\) => \{/);
  assert.ok(worker.indexOf("guardNumberPurchase({") <
    worker.indexOf("chargeNumberPurchase(account"));
  assert.doesNotMatch(worker, /userNumbers\[session!\.sub\] = \[[\s\S]{0,300}slice\(0, 20\)/);
  assert.match(worker, /alertLowTwilioBalance/);
});
