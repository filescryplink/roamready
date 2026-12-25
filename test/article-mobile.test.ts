import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync("public/article.css", "utf8");
const pages = ["about", "contact", "faq", "privacy", "terms"];

test("article pages: Back to home hidden on mobile, kept on desktop", () => {
  assert.match(css, /\.back-home\{display:inline-flex/);
  assert.match(css, /@media \(max-width:720px\)\{[^}]*\.back-home\{display:none\}/s);
  assert.match(css, /@media \(max-width:720px\)\{[\s\S]*?\.site-header\{justify-content:flex-start\}/);
});

test("article pages: shared stylesheet on every page with header button", () => {
  for (const page of pages) {
    const html = readFileSync(`public/${page}.html`, "utf8");
    assert.match(html, /class="back-home"/, page);
    assert.match(html, /\/article\.css\?v=20261225nobadges1/, page);
    assert.match(html, /class="brand" href="\//, page);
  }
});

test("maintenance page center Back to home button is kept", () => {
  const html = readFileSync("public/maintenance.html", "utf8");
  assert.match(html, /<a class="btn" href="\/">Back to home<\/a>/);
  assert.doesNotMatch(html, /class="back-home"/);
});
