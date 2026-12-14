import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("homepage language dropdown syncs with dashboard choice", async () => {
  const home = await readFile("public/index.html", "utf8");
  const homeJs = await readFile("public/home.js", "utf8");
  const homeCss = await readFile("public/home.css", "utf8");
  const dashboardJs = await readFile("public/app.js", "utf8");

  assert.match(home, /id="home-lang-toggle"[^>]*aria-haspopup="menu"/);
  assert.match(home, /id="home-lang-menu"[^>]*role="menu"/);
  for (const lang of ["en", "vi", "ja", "ko", "zh", "es", "fr", "de", "pt", "hi"]) {
    assert.match(home, new RegExp(`data-home-lang="${lang}"`));
    assert.match(homeJs, new RegExp(`(^|\\W)${lang}\\s*:`));
  }

  const keys = [...new Set(
    [...home.matchAll(/data-home-i18n="([^"]+)"/g)].map((m) => m[1]),
  )];
  assert.ok(keys.length >= 48, `expected translated homepage keys, got ${keys.length}`);
  for (const key of keys) {
    const occurrences = homeJs.match(new RegExp(`\\b${key}:`, "g")) || [];
    assert.equal(occurrences.length, 10, `${key} translated in all 10 languages`);
  }

  // Same storage key as dashboard, remembered and live-synced both ways.
  assert.match(homeJs, /STORAGE_KEY = "roamreadyLang"/);
  assert.match(homeJs, /localStorage\.getItem\(STORAGE_KEY\)/);
  assert.match(homeJs, /localStorage\.setItem\(STORAGE_KEY/);
  assert.match(homeJs, /addEventListener\("storage"/);
  assert.match(dashboardJs, /addEventListener\("storage"/);
  assert.match(dashboardJs, /e\.key !== "roamreadyLang"/);
  assert.match(homeCss, /\.lang-menu\{position:absolute/);
  assert.match(homeCss, /\.lang-item\[aria-checked="true"\]/);
});
