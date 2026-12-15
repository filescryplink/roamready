import assert from "node:assert/strict";
import test from "node:test";
import { renewalAnniversary, renewalState } from "../src/number-renewal";
import { chargeNumberRenewal } from "../src/billing";

const DAY = 86_400_000;
const bought = Date.UTC(2026, 0, 15, 10, 0, 0);
const rec = { phoneNumber: "+14155550123", sid: "PN" + "0".repeat(32), credits: 150, at: bought };

test("renewal: warn 3d before charge, charge 1d before anniversary, grace, release", () => {
  const ann = renewalAnniversary(bought, 1);
  assert.equal(new Date(ann).toISOString(), "2026-02-15T10:00:00.000Z");
  assert.equal(renewalState(rec, ann - 5 * DAY).state, "active");
  assert.equal(renewalState(rec, ann - 4 * DAY).state, "warn");
  assert.equal(renewalState(rec, ann - DAY).state, "charge");
  assert.equal(renewalState(rec, ann + DAY).state, "grace");
  assert.equal(renewalState(rec, ann + 7 * DAY).state, "release");
  const charged = { ...rec, renewalCyclesCharged: 1 };
  assert.equal(renewalState(charged, ann + DAY).state, "active");
});

test("renewal charge: idempotent per cycle, insufficient keeps balance", () => {
  const account = { balance: 200, entries: [] as never[] };
  assert.equal(chargeNumberRenewal(account as never, 150, rec.phoneNumber, 1), "charged");
  assert.equal(account.balance, 50);
  assert.equal(chargeNumberRenewal(account as never, 150, rec.phoneNumber, 1), "already");
  assert.equal(chargeNumberRenewal(account as never, 150, rec.phoneNumber, 2), "insufficient");
  assert.equal(account.balance, 50);
});
