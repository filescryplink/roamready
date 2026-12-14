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
