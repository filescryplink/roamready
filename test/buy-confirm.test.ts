import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("buy: in-page confirmation, no native confirm, inline errors", async () => {
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  // Regression: native confirm() was suppressed in Lee's browser,
  // so Buy looked dead. The buy flow must not use it.
  const buyStart = js.indexOf('const confirmBox = document.createElement("div")');
  assert.ok(buyStart > 0, "inline confirm box exists");
  const buyBlock = js.slice(buyStart, buyStart + 6000);
  assert.ok(!buyBlock.includes("window.confirm"), "buy flow has no native confirm");
  assert.match(buyBlock, /confirmBuyAction/);
  assert.match(buyBlock, /cancelBuy/);
  assert.match(buyBlock, /buyTrialBlocked/);
  assert.match(buyBlock, /buyInsufficientBlocked/);
  assert.match(buyBlock, /catch \(err\) \{/);
  assert.match(buyBlock, /buyStatus\.textContent = message/);
  // Price unknown must still reach the trial/balance check.
  assert.match(buyBlock, /expectedMonthlyPrice: monthlyPrice/);
  assert.match(js, /const monthlyPrice = Number\.isFinite\(price\) && price > 0 \? price : null/);
  // api() surfaces network failures instead of throwing silently.
  assert.match(js, /Network error\. Please try again\./);
  assert.match(css, /\.buy-confirm\{/);
  assert.match(css, /\.buy-confirm\[hidden\]\{display:none\}/);
});

test("buy: admin pays Twilio balance only, sees real error; failures logged", async () => {
  const js = await readFile("public/app.js", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  // Admin confirm text: no credits deducted (en + vi).
  assert.match(js, /confirmBuyAdmin/);
  assert.match(js, /Admin: no credits deducted/);
  assert.match(js, /Admin: không trừ credits/);
  assert.match(js, /isAdminUser && monthlyPrice !== null/);
  // Admin sees appended server error; users keep generic message.
  assert.match(js, /!res\.data\.ok && isAdminUser && res\.data\.error/);
  // Worker: admin skips credit charge/refund, records 0 credits.
  assert.match(worker, /!buyIsAdmin && !chargeNumberPurchase/);
  assert.match(worker, /creditsCharged: buyIsAdmin \? 0 : credits/);
  assert.match(worker, /credits: buyIsAdmin \? 0 : credits/);
  assert.match(worker, /creditsRefunded: buyIsAdmin \? 0 : credits/);
  // Buy failures/refusals land in Setting > Logs.
  assert.match(worker, /logError\("number-buy",\s*\n?\s*`Buy failed for/);
  assert.match(worker, /code=price_unverified/);
  assert.match(worker, /code=\$\{guard\.code\}/);
});
