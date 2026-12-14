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
    "Twilio Conversation Relay",
    "Gemini",
    "Cloudflare Workers",
  ]) assert.ok(home.includes(text), text);
  assert.doesNotMatch(home, /hero-actions|demo-note|Demo phone number|See how it works|coming soon/i);
  assert.match(home, /class="nav-cta home-login-btn" href="\/auth\/google\/start">Login<\/a>/);
  assert.equal((home.match(/href="\/auth\/google\/start"/g) || []).length, 2);
  // No invented prices, phone numbers or customer claims.
  assert.doesNotMatch(home, /\$\d|\+\d{7,}|customers trust|testimonial/i);
});

test("homepage routing: / home, /dashboard dashboard, legacy hashes kept", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  const homeJs = await readFile("public/home.js", "utf8");
  const headers = await readFile("public/_headers", "utf8");
  const dash = await readFile("public/dashboard.html", "utf8");
  assert.match(worker, /Response\.redirect\(url\.origin \+ "\/", 302\)/);
  assert.match(worker, /public\/dashboard\.html at \/dashboard/);
  assert.match(homeJs, /\["live", "knowledge", "phone", "setting", "users", "script"\]/);
  assert.match(homeJs, /location\.replace\("\/dashboard#" \+ tab\)/);
  // Dashboard links back home (header + mobile drawer).
  assert.match(dash, /class="home-link" href="\/" data-i18n="homeLabel"/);
  assert.match(dash, /class="mobile-menu-item" href="\/"[^>]*><svg class="menu-icon"/);
  // Cache: pages revalidate, home assets 1h + SWR like dashboard assets.
  assert.match(headers, /\/home\.css\n  Cache-Control: public, max-age=3600, stale-while-revalidate=86400/);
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
});
