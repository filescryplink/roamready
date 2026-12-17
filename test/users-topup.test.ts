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

test("users: Top up credits button beside Disable, admin rows too", () => {
  assert.match(app, /topUpBtn\.textContent = t\("topUpUserBtn"\)/);
  assert.match(app, /"topUpUserBtn": "Top up credits"/);
  assert.match(app, /"topUpUserBtn": "Nạp credit"/);
  // Top-up button is created for every row (admin included), before
  // the non-admin-only reset button.
  assert.match(app, /openTopUpUserPopup\(user, topUpBtn\)[\s\S]*?actions\.appendChild\(topUpBtn\);\s*\n\s*if \(!user\.isAdmin\) \{/);
  assert.match(app, /actions\.appendChild\(topUpBtn\)[\s\S]*?actions\.appendChild\(btn\)/);
  assert.match(app, /row\.append\(main, actions\)/);
});

test("users: admin top-up + reset credits wiring", () => {
  // Admin popup branch + endpoint, selected admin row credited.
  assert.match(app, /api\("\/api\/admin\/credits\/topup-admin"/);
  assert.match(app, /"topUpAdminTitle": "Top up admin credits"/);
  assert.match(app, /"topUpAdminTitle": "Nạp credit cho admin"/);
  assert.match(worker, /\/api\/admin\/credits\/topup-admin/);
  assert.match(worker, /topUpAdminCredits\(account, amount/);
  assert.match(worker, /code: "not_admin"/);
  // Reset button: danger, non-admin, disabled at 0 balance.
  assert.match(app, /resetBtn\.className = "ghost-btn danger-btn"/);
  assert.match(app, /resetBtn\.textContent = t\("resetCreditsBtn"\)/);
  assert.match(app, /"resetCreditsBtn": "Reset credit về 0"/);
  assert.match(app, /resetBtn\.disabled = !\(Number\(user\.balance\) > 0\)/);
  assert.match(html, /id="reset-user-backdrop" class="modal-backdrop" hidden/);
  assert.match(html, /id="reset-user-confirm"[^>]*data-i18n="resetCreditsConfirm"/);
  assert.match(app, /api\("\/api\/admin\/credits\/reset"/);
  assert.match(app, /NOT returned to the admin balance/);
  assert.match(app, /KHÔNG được trả lại số dư admin/);
  assert.match(worker, /resetUserCredits\(account/);
  assert.match(worker, /code: "admin_reset_blocked"/);
  // Both endpoints sit behind the same adminAccess gate.
  assert.match(worker, /path === "\/admin\/credits\/topup-admin" \|\|\s*\n\s*path === "\/admin\/credits\/reset"\) \{\s*\n\s*const access = adminAccess/);
});

test("users: user top-up preview shows admin deduction", () => {
  assert.match(html, /id="topup-user-preview"/);
  assert.match(app, /"topUpDeductPreview": "Deducted from admin balance: \{from\} → \{to\} credits"/);
  assert.match(app, /"topUpDeductPreview": "Trừ từ số dư admin: \{from\} → \{to\} credits"/);
  assert.match(app, /\$\("topup-user-amount"\)\.addEventListener\("input", renderTopUpUserBalances\)/);
});

test("users: popup uses verified transfer flow with validation", () => {
  // Two-step: request-code -> confirm; no direct transfer call.
  assert.match(app, /"\/api\/admin\/credits\/transfer\/request-code"/);
  assert.match(app, /"\/api\/admin\/credits\/transfer\/confirm"/);
  assert.match(app, /"\/api\/admin\/credits\/transfer\/resend"/);
  assert.doesNotMatch(app, /api\(\s*"\/api\/admin\/credits\/transfer",/);
  assert.match(app, /body: \{ email: topUpUserTarget\.email, sub: topUpUserTarget\.sub, amount \}/);
  assert.match(app, /amount < 1 \|\| amount > 100000/);
  assert.match(app, /amount > admin/);
  assert.match(app, /topUpUserBalances/);
  assert.match(app, /closeTopUpUserPopup\(\);\s*\n\s*loadUsersTab\(true\)/);
  // Step-2 code UI + resend cooldown + missing-key message en/vi.
  assert.match(html, /id="topup-user-verify" hidden/);
  assert.match(html, /id="topup-user-code"[^>]*maxlength="6"/);
  assert.match(html, /id="topup-user-resend"/);
  assert.match(app, /"topUpSendCode": "Send verification code"/);
  assert.match(app, /"topUpSendCode": "Gửi mã xác minh"/);
  assert.match(app, /resend_not_configured/);
  assert.match(app, /RESEND_API_KEY missing/);
  assert.match(app, /thiếu RESEND_API_KEY/);
  assert.match(worker, /code: "verification_required"/);
  assert.match(worker, /code: "resend_not_configured"/);
  assert.match(worker, /RESEND_API_KEY\?: string/);
  assert.match(worker, /RESEND_FROM\?: string/);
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
