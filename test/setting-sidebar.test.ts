import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("setting: admin sidebar left, users content right, gear + people icons", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  assert.match(html, /id="tab-setting" data-tab="setting"[^>]*hidden><svg class="menu-icon"/);
  assert.match(html, /data-i18n="tabSetting">Setting/);
  assert.match(html, /class="setting-layout"/);
  assert.match(html, /class="setting-sidebar" id="setting-sidebar" role="tablist"/);
  assert.match(html, /id="setting-nav-users" data-setting-section="users"[^>]*aria-controls="setting-panel-users"[^>]*><svg class="menu-icon"/);
  assert.match(html, /id="setting-panel-users" data-setting-panel="users" aria-labelledby="setting-nav-users"/);
  assert.match(html, /id="users-search"/);
  assert.match(html, /id="users-pagination"/);
  assert.doesNotMatch(html, /data-panel="users"|id="panel-users"|data-tab="users"/);
  assert.match(css, /\.setting-layout\{display:grid;grid-template-columns:232px minmax\(0,1fr\)/);
  assert.match(css, /\.setting-section\[hidden\]\{display:none\}/);
  assert.match(css, /\.setting-nav-item\[aria-selected="true"\] \.menu-icon\{color:var\(--accent\)\}/);
  assert.match(js, /const SETTING_SECTIONS = \["users", "chat", "email", "logs", "whatsapp", "call", "payment", "telegram", "maintenance"\]/);
  assert.match(js, /storageGet\("localStorage", "roamreadySettingSection"\)/);
  assert.match(js, /"tabSetting": "Setting"/);
  assert.match(js, /"tabSetting": "Cài đặt"/);
  assert.match(html, /id="setting-nav-telegram" data-setting-section="telegram"[^>]*aria-controls="setting-panel-telegram"/);
  assert.match(html, /id="setting-panel-telegram" data-setting-panel="telegram" aria-labelledby="setting-nav-telegram"/);
  assert.match(html, /id="telegram-bot-token" type="password"/);
  assert.match(html, /id="telegram-chat-id"/);
  assert.match(html, /data-mobile-setting-section="telegram"/);
  assert.match(js, /\/api\/admin\/telegram-settings/);
});

test("setting: mobile hamburger subsections and old #users link", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  const homeJs = await readFile("public/home.js", "utf8");
  assert.match(html, /id="mobile-tab-setting" hidden><svg class="menu-icon"/);
  assert.match(html, /id="mobile-setting-group" hidden/);
  assert.match(html, /data-mobile-setting-section="users"><svg class="menu-icon"/);
  assert.match(js, /settingGroup\.hidden = activeTab !== "setting" \|\| !isAdminUser/);
  assert.match(js, /selectSettingSection\(item\.dataset\.mobileSettingSection, false\);\s*setMobileMenu\(false, false\)/);
  assert.match(css, /@media \(max-width:820px\)\{\s*\.setting-layout\{grid-template-columns:minmax\(0,1fr\);gap:12px\}\s*\.setting-sidebar\{display:none\}/);
  assert.match(js, /if \(name === "users"\) \{\s*name = "setting";\s*selectSettingSection\("users", false, false\);/);
  assert.match(homeJs, /\["live", "knowledge", "phone", "billing", "setting", "users", "script"\]/);
});
