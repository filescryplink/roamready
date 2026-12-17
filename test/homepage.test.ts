import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("homepage: English landing with features, steps, tech, dashboard CTA", async () => {
  const home = await readFile("public/index.html", "utf8");
  assert.match(home, /<html lang="en">/);
  assert.match(home, /Your company knowledge, answering the phone\./);
  for (const text of [
    "Answers from your documents",
    "Natural voice, your choice",
    "Human handoff built in",
    "Live transcript dashboard",
    "Multi-user with Google sign-in",
    "Phone setup in one place",
    "Teach it your business",
    "Shape the agent",
    "Answer every call",
    "Real-time voice, grounded answers",
  ]) assert.ok(home.includes(text), text);
  assert.doesNotMatch(home, /hero-actions|demo-note|Demo phone number|See how it works/i);
  assert.match(home, /class="nav-cta home-login-btn" href="\/auth\/google\/start">Login<\/a>/);
  // Header Login + hero "Try the workspace" (final CTA removed 17/12/2026).
  assert.equal((home.match(/href="\/auth\/google\/start"/g) || []).length, 2);
  assert.doesNotMatch(home, /class="cta"|ctaTitle|Try the workspace today/);
  // Homepage v2 (Lee, 16/12/2026): demo video top-right in hero, real
  // credit pricing, no invented claims. Reviews section hidden the same
  // evening until real, consented customer reviews exist.
  assert.match(home, /id="demo-video-frame"/);
  assert.match(home, /\/demo-thumbnail\.png/);
  for (const text of ["$10", "$25", "$50", "1,050", "2,875", "6,500", "18 credits per call minute"])
    assert.ok(home.includes(text), text);
  assert.doesNotMatch(home, /id="reviews"|Sample review|Customer reviews/);
  assert.doesNotMatch(home, /\+\d{7,}|customers trust/i);
  // Social icons sit under the footer logo, not inside the footer menu.
  const footer = home.slice(home.indexOf("<footer>"), home.indexOf("</footer>"));
  const footerNav = footer.slice(footer.indexOf("<nav"), footer.indexOf("</nav>"));
  assert.ok(footer.indexOf('class="footer-social"') < footer.indexOf("<nav"));
  for (const href of [
    "https://x.com/brianroamready",
    "https://www.instagram.com/roamready.cv/",
    "https://www.threads.com/@roamready.cv",
  ]) {
    assert.ok(footer.includes(`href="${href}"`), href);
    assert.ok(!footerNav.includes(href), href);
  }
});

test("homepage routing: / home, /dashboard dashboard, legacy hashes kept", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  const homeJs = await readFile("public/home.js", "utf8");
  const headers = await readFile("public/_headers", "utf8");
  const dash = await readFile("public/dashboard.html", "utf8");
  assert.match(worker, /Response\.redirect\(url\.origin \+ "\/", 302\)/);
  assert.match(worker, /public\/dashboard\.html at \/dashboard/);
  assert.match(homeJs, /\["live", "knowledge", "phone", "billing", "setting", "users", "script"\]/);
  assert.match(homeJs, /location\.replace\("\/dashboard"\)/);
  // Dashboard links back home (header + mobile drawer).
  assert.match(dash, /class="credit-pill" id="header-credit"/);
  assert.match(dash, /class="mobile-menu-item" href="\/"[^>]*><svg class="menu-icon"/);
  // Cache: pages revalidate, home assets 1h + SWR like dashboard assets.
  assert.match(headers, /\/home\.css\n  Cache-Control: public, max-age=31536000, immutable/);
  assert.match(headers, /\/dashboard\n  Cache-Control: no-store/);
});

test("homepage: responsive, one stylesheet + home script, no GIS", async () => {
  const home = await readFile("public/index.html", "utf8");
  const css = await readFile("public/home.css", "utf8");
  assert.equal((home.match(/rel="stylesheet"/g) || []).length, 1);
  assert.equal((home.match(/<script/g) || []).length, 1);
  assert.doesNotMatch(home, /accounts\.google\.com\/gsi\/client/);
  assert.match(css, /@media \(max-width:900px\)/);
  assert.match(css, /@media \(max-width:620px\)/);
  assert.match(css, /\.hero\{display:grid;grid-template-columns:1\.05fr \.95fr/);
  assert.match(css, /overflow-x:hidden/);
  // FAQ section centered (Lee, 17/12/2026).
  assert.match(home, /class="section faq-section" id="faq"/);
  assert.match(css, /\.faq-section\{text-align:center\}/);
  assert.match(css, /\.faq-section \.faq-list\{margin-inline:auto;text-align:left\}/);
  // Technology signal panel + waveform + chips (team redesign 17/12/2026).
  assert.match(home, /class="tech-panel"/);
  assert.match(home, /class="tech-wave" aria-hidden="true"/);
  assert.equal((home.match(/tech-chip-dot/g) || []).length, 3);
  assert.match(css, /\.tech-panel\{max-width:880px;margin-inline:auto;text-align:center/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.tech-wave span\{animation:none\}\}/);
});
