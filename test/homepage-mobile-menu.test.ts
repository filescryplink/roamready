import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("homepage mobile header collapses into hamburger drawer", async () => {
  const home = await readFile("public/index.html", "utf8");
  const js = await readFile("public/home.js", "utf8");
  const css = await readFile("public/home.css", "utf8");

  assert.match(home, /id="home-menu-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="home-main-nav"/);
  assert.match(home, /id="home-main-nav"/);
  assert.match(home, /id="home-menu-close"/);
  assert.match(home, /id="home-menu-backdrop"[^>]*hidden/);
  // Drawer reuses the one nav: links, language picker, dashboard CTA.
  const nav = home.slice(home.indexOf('id="home-main-nav"'), home.indexOf("</nav>"));
  assert.match(nav, /href="#features"/);
  assert.match(nav, /id="home-lang-toggle"/);
  assert.match(nav, /class="nav-signin home-login-btn" href="\/auth\/google\/start" data-home-i18n="signIn">Sign in<\//);
  // Top-menu "Start for $5" CTA removed at Lee's order 20/12/2026.
  assert.doesNotMatch(nav, /nav-cta|Start for \$5/);
  assert.equal((nav.match(/data-home-lang=/g) || []).length, 10);

  // Desktop keeps the inline nav; hamburger only appears on mobile.
  assert.match(css, /\.menu-toggle,\.menu-close,\.menu-backdrop\{display:none\}/);
  assert.match(css, /@media \(max-width:620px\)\{[\s\S]*\.menu-toggle\{display:grid;[^}]*width:48px;height:48px/);
  assert.match(css, /\.site-header nav\{position:fixed;[^}]*width:min\(320px,86vw\)/);
  assert.match(css, /\.site-header nav\.open\{transform:translateX\(0\)/);
  assert.match(css, /\.lang-item\{min-height:48px\}/);

  // Close paths: toggle, close button, backdrop, Esc, link + language select.
  assert.match(js, /setMobileMenuOpen\(!isMobileMenuOpen\(\)\)/);
  assert.match(js, /mobileBackdrop\.addEventListener\("click"/);
  assert.match(js, /event\.key === "Escape" && isMobileMenuOpen\(\)/);
  assert.match(js, /mobileNav\.querySelectorAll\("a"\)/);
  assert.match(js, /if \(isMobileMenuOpen\(\)\) \{\s*setMobileMenuOpen\(false\)/);
  assert.match(js, /mobileToggle\.setAttribute\("aria-expanded"/);
  assert.equal((js.match(/openMenu:/g) || []).length, 10);
  assert.equal((js.match(/closeMenu:/g) || []).length, 10);
});

test("homepage Sign in / Start buttons use OAuth redirect, no GIS popup", async () => {
  const home = await readFile("public/index.html", "utf8");
  const js = await readFile("public/home.js", "utf8");
  assert.equal((home.match(/home-login-btn" href="\/auth\/google\/start" data-home-i18n="signIn">Sign in</g) || []).length, 1);
  assert.doesNotMatch(home, />Open dashboard</);
  assert.match(home, /nav-signin home-login-btn" href="\/auth\/google\/start" data-home-i18n="signIn">Sign in</);
  assert.doesNotMatch(home, /accounts\.google\.com\/gsi\/client/);
  assert.doesNotMatch(js, /initTokenClient|requestAccessToken/);
  assert.match(js, /signedIn \? "\/dashboard" : "\/auth\/google\/start"/);
  assert.match(js, /dict\.signIn/);
  assert.match(js, /classList\.contains\("nav-signin"\)/);
});
