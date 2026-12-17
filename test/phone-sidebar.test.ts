import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";


test("phone setup: sidebar sections with panels, aria and persistence", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  const sections = ["overview", "owned", "find", "forwarding", "hours", "limits", "spam", "test"];
  for (const name of sections) {
    assert.match(html, new RegExp(`data-phone-section="${name}"`));
    assert.match(html, new RegExp(`data-phone-panel="${name}"`));
    assert.match(html, new RegExp(`aria-controls="phone-panel-${name}"`));
  }
  assert.match(html, /class="phone-sidebar" id="phone-sidebar" role="tablist"/);
  assert.match(js, /roamreadyPhoneSection/);
  assert.match(js, /ArrowDown/);
  assert.match(js, /setPhoneAdminVisible/);
  // Desktop two columns; mobile hamburger drawer, 46px touch.
  assert.match(css, /\.phone-layout\{display:grid;grid-template-columns:232px/);
  assert.match(css, /@media \(max-width:820px\)[\s\S]*\.phone-sidebar\{display:grid;position:fixed;[^}]*transform:translateX\(-105%\)/);
  assert.match(css, /\.phone-sidebar\.open\{transform:none\}/);
  assert.match(css, /\.phone-nav-item\{[^}]*min-height:46px/);
  assert.match(html, /id="phone-menu-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="phone-sidebar"/);
  assert.match(html, /id="phone-menu-close"/);
  assert.match(html, /id="phone-backdrop"[^>]*hidden/);
  assert.match(js, /setPhoneMenu/);
  assert.match(js, /e\.key === "Escape"/);
  // Only the selected section/tab shows; the rest stay hidden.
  assert.match(js, /panel\.hidden = panel\.dataset\.phonePanel !== name/);
  assert.match(js, /panel\.hidden = panel\.dataset\.panel !== name/);
  // Existing controls survive the regrouping.
  for (const id of ["owned-results", "number-search", "fwd-enabled", "biz-tz",
    "ctl-daily-cap", "blocklist", "browser-call-btn", "phone-health-btn", "phone-save"]) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
});

test("buy: trial/insufficient refusal is explained inline at the Buy button", async () => {
  const js = await readFile("public/app.js", "utf8");
  assert.match(js, /buy-status/);
  assert.match(js, /res\.data\.code === "trial" \? t\("buyTrialBlocked"\)/);
  assert.match(js, /res\.data\.code === "insufficient" \? t\("buyInsufficientBlocked"\)/);
  assert.match(js, /"buyInsufficientBlocked": "Số dư không đủ"/);
});

test("find & buy: users are told to top up credits before searching numbers", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  // Visible notice + top-up button inside the Find panel.
  assert.match(html, /id="number-credit-notice"[^>]*role="status"/);
  assert.match(html, /id="number-credit-topup"[^>]*data-i18n="topUpCredits"/);
  assert.match(css, /\.credit-notice\{/);
  // English + Vietnamese copy names the rule and the balance.
  assert.match(js, /"creditsRequiredForSearch": "Top up credits before searching for a phone number\./);
  assert.match(js, /"creditsRequiredForSearch": "Bạn cần nạp credits trước khi tìm kiếm số điện thoại\./);
  assert.match(js, /"topUpCredits": "Nạp credits"/);
  // Button routes to Billing > Top up; search is disabled at 0 credits.
  assert.match(js, /number-credit-topup[\s\S]*activateTab\("billing", false\)[\s\S]*selectBillingSection\("topup", false\)/);
  assert.match(js, /search\.disabled = !ready \|\| !twilioKeysReady/);
  assert.match(js, /creditsSearchAdminNote/);
  // Server enforces it too (admin exempt), with a stable error code.
  assert.match(worker, /code: "credits_required_for_search"/);
  assert.match(worker, /if \(!searchIsAdmin && billingBalance <= 0\)/);
  assert.match(js, /data\.code === "credits_required_for_search"/);
});

test("phone setup: exactly one Save button per section", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  // Global save row is addressable and starts hidden.
  assert.match(html, /class="phone-admin-only" id="phone-save-row" hidden/);
  assert.match(html, /id="phone-save-row"[\s\S]*?id="phone-save-status"[\s\S]*?id="phone-save"/);
  // Spam keeps its own save + status inside its panel.
  const spamPanel = html.slice(html.indexOf('id="phone-panel-spam"'),
    html.indexOf('id="phone-panel-test"'));
  assert.match(spamPanel, /id="spam-save-status"/);
  assert.match(spamPanel, /id="spam-save"/);
  assert.doesNotMatch(spamPanel, /id="phone-save"/);
  // Per-section visibility: Save only where settings need saving —
  // global row for forwarding/hours/limits; spam has its own save;
  // overview/owned/find/messages/test show no Save button at all.
  const list = js.match(/PHONE_GLOBAL_SAVE_SECTIONS = \[([^\]]+)\]/);
  assert.ok(list, "PHONE_GLOBAL_SAVE_SECTIONS defined");
  const sections = [...list[1].matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(sections, ["forwarding", "hours", "limits"]);
  for (const name of ["overview", "owned", "find", "spam", "messages", "test"]) {
    assert.ok(!sections.includes(name), name);
  }
  // selectPhoneSection applies it, still admin-gated.
  assert.match(js, /const saveRow = \$\("phone-save-row"\);/);
  assert.match(js, /saveRow\.hidden = !phoneAdminVisible \|\|\s*!PHONE_GLOBAL_SAVE_SECTIONS\.includes\(name\);/);
  // Both handlers intact: spam saves blocklist, global saves setup.
  assert.match(js, /api\("\/api\/phone-setup\/blocklist"/);
  assert.match(js, /\$\("phone-save"\)\.addEventListener\("click"/);
  assert.match(js, /body: phoneFormBody\(\)/);
});
