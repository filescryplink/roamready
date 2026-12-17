import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const html = readFileSync("public/dashboard.html", "utf8");
const app = readFileSync("public/app.js", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");
const css = readFileSync("public/styles.css", "utf8");

test("users: bottom top-up section removed, popup present", () => {
  assert.doesNotMatch(html, /transferTitle/);
  assert.doesNotMatch(html, /id="transfer-email"/);
  assert.doesNotMatch(html, /id="transfer-amount"/);
  assert.doesNotMatch(html, /id="transfer-btn"/);
  assert.doesNotMatch(html, /transfer-user-emails/);
  assert.match(html, /id="topup-user-backdrop" class="modal-backdrop" hidden/);
  assert.match(html, /id="topup-user-modal"[^>]*role="dialog" aria-modal="true"/);
  assert.match(html, /id="topup-user-amount" type="number" min="1" max="100000"/);
  assert.match(html, /data-topup-preset="100"/);
  assert.match(html, /data-topup-preset="500"/);
  assert.match(html, /data-topup-preset="1000"/);
  assert.match(html, /id="topup-user-cancel"/);
  assert.match(html, /id="topup-user-confirm"/);
  assert.match(css, /\.modal-backdrop\[hidden\]\{display:none\}/);
});

test("users: Top up credits button beside Disable, non-admin only", () => {
  assert.match(app, /topUpBtn\.textContent = t\("topUpUserBtn"\)/);
  assert.match(app, /"topUpUserBtn": "Top up credits"/);
  assert.match(app, /"topUpUserBtn": "Nạp credit"/);
  assert.match(app, /if \(!user\.isAdmin\) \{[\s\S]*?openTopUpUserPopup\(user, topUpBtn\)/);
  // Both buttons live in the same actions span, top-up first.
  assert.match(app, /actions\.appendChild\(topUpBtn\)[\s\S]*?actions\.appendChild\(btn\)/);
  assert.match(app, /row\.append\(main, actions\)/);
});

test("users: popup reuses transfer endpoint with validation", () => {
  assert.match(app, /api\("\/api\/admin\/credits\/transfer"/);
  assert.match(app, /body: \{ email: topUpUserTarget\.email, amount \}/);
  assert.match(app, /amount < 1 \|\| amount > 100000/);
  assert.match(app, /amount > admin/);
  assert.match(app, /topUpUserBalances/);
  assert.match(app, /closeTopUpUserPopup\(\);\s*\n\s*loadUsersTab\(true\)/);
  // Esc + backdrop close, focus trap.
  assert.match(app, /e\.key === "Escape"/);
  assert.match(app, /e\.target === \$\("topup-user-backdrop"\)/);
  assert.match(app, /e\.key !== "Tab"/);
  // Old bottom-section wiring gone.
  assert.doesNotMatch(app, /transfer-confirm-btn/);
  assert.doesNotMatch(app, /transfer-user-emails/);
});

test("users: admin list carries balances for the popup", () => {
  assert.match(worker, /balance: accounts\[u\.sub\]\?\.balance \?\? 0/);
  assert.match(worker, /adminBalance: accounts\[session!\.sub\]\?\.balance \?\? 0/);
});
