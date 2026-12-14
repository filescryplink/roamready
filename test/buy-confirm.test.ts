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
  const buyBlock = js.slice(buyStart, buyStart + 3500);
  assert.ok(!buyBlock.includes("window.confirm"), "buy flow has no native confirm");
  assert.match(buyBlock, /confirmBuyAction/);
  assert.match(buyBlock, /cancelBuy/);
  assert.match(buyBlock, /buyTrialBlocked/);
  assert.match(buyBlock, /buyInsufficientBlocked/);
  assert.match(buyBlock, /catch \{/);
  assert.match(buyBlock, /buyStatus\.textContent = message/);
  // Price unknown must still reach the trial/balance check.
  assert.match(buyBlock, /expectedMonthlyPrice: monthlyPrice/);
  assert.match(js, /const monthlyPrice = Number\.isFinite\(price\) && price > 0 \? price : null/);
  // api() surfaces network failures instead of throwing silently.
  assert.match(js, /Network error\. Please try again\./);
  assert.match(css, /\.buy-confirm\{/);
  assert.match(css, /\.buy-confirm\[hidden\]\{display:none\}/);
});
