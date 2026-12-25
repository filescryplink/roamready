import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("mobile: single header hamburger holds all navigation", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  // One hamburger in the header, drawer with main tabs.
  assert.match(html, /id="mobile-menu-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="mobile-menu"/);
  assert.match(html, /id="mobile-menu"[^>]*aria-hidden="true"/);
  assert.match(html, /id="mobile-backdrop"[^>]*hidden/);
  assert.match(html, /id="mobile-menu-close"/);
  for (const tab of ["live", "knowledge", "phone", "setting"]) {
    assert.match(html, new RegExp(`data-mobile-tab="${tab}"`));
  }
  // Phone subsections, language and Login/Logout inside the drawer.
  for (const name of ["overview", "owned", "find", "messages", "call", "forwarding", "hours", "limits", "spam", "test"]) {
    assert.match(html, new RegExp(`data-mobile-phone-section="${name}"`));
  }
  assert.match(html, /id="mobile-phone-group" hidden/);
  // Phone > Call in the drawer follows the admin user-access toggle
  // (call-tab-item), like the desktop phone-nav-call.
  assert.match(html, /class="mobile-menu-item mobile-sub call-tab-item" data-mobile-phone-section="call"/);
  for (const name of ["profile", "documents", "crawl", "summary", "test", "inbox", "export"]) {
    assert.match(html, new RegExp(`data-mobile-knowledge-section="${name}"`));
  }
  assert.match(html, /id="mobile-knowledge-group" hidden/);
  for (const name of ["users", "chat", "whatsapp", "call", "payment", "telegram"]) {
    assert.match(html, new RegExp(`data-mobile-setting-section="${name}"`));
  }
  assert.equal((html.match(/data-mobile-lang=/g) || []).length, 10);
  assert.match(html, /id="mobile-account-btn"[^>]*>.*id="mobile-account-label">Login</);
  // Every mobile menu item carries a 20px currentColor SVG icon before its label.
  const menuItems = html.match(/class="mobile-menu-item[^"]*"[^>]*><svg class="menu-icon" width="20" height="20"[^>]*stroke="currentColor"/g) || [];
  assert.equal(menuItems.length, 30); // + Setting > WhatsApp/Call/Payment/Telegram, + Messages tab, + Phone > Call (admin)
  assert.match(css, /\.menu-icon\{width:20px;height:20px;flex:none\}/);
  assert.match(css, /\.mobile-menu-item\.selected \.menu-icon\{color:var\(--accent\)\}/);
  assert.match(js, /mobile-account-label/);
  // Mobile hides the sticky tab bar + header language/account rows.
  assert.match(css, /@media \(max-width:820px\)[\s\S]*\.lang-wrap,#account-box,\.tabbar,\.phone-mobilebar\{display:none!important\}/);
  assert.match(css, /\.mobile-menu\{display:block;position:fixed;[^}]*transform:translateX\(-105%\)/);
  assert.match(css, /\.mobile-menu\.open\{transform:none\}/);
  assert.match(css, /\.mobile-menu-item\{[^}]*min-height:48px/);
  assert.match(css, /\.mobile-menu-toggle\{display:grid;[^}]*width:48px;height:48px/);
  // Selecting closes the drawer; Esc/backdrop/close button dismiss it.
  assert.match(js, /function setMobileMenu\(open, refocus\)/);
  assert.match(js, /activateTab\(item\.dataset\.mobileTab, false\);\s*setMobileMenu\(false, false\)/);
  assert.match(js, /selectPhoneSection\(item\.dataset\.mobilePhoneSection, false\);\s*setMobileMenu\(false, false\)/);
  assert.match(js, /group\.hidden = activeTab !== "phone"/);
  assert.match(js, /e\.key === "Escape" && mobileMenu\.classList\.contains\("open"\)/);
});

test("desktop header + tab bar stay fixed while scrolling", async () => {
  const css = await readFile("public/styles.css", "utf8");
  assert.match(css, /@media \(min-width:821px\)\{[^}]*header\{position:sticky;top:0;z-index:40/);
  assert.match(css, /\.tabbar\{top:72px;z-index:39\}/);
});
