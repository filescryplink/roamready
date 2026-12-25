import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("language toggle button sits next to the call-status pill", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const statusAt = html.indexOf('id="status"');
  const toggleAt = html.indexOf('id="lang-toggle"');
  const accountAt = html.indexOf('id="account-box"');
  assert.ok(statusAt >= 0 && toggleAt > statusAt && accountAt > toggleAt);
  assert.match(html, /id="lang-toggle"[^>]*aria-label="Switch language/);
  assert.match(html, /<span id="lang-label">VI<\/span>/);
});

test("i18n dictionary covers main labels in English and Vietnamese", async () => {
  const js = await readFile("public/app.js", "utf8");
  const html = await readFile("public/dashboard.html", "utf8");
  for (const key of ["tabLive", "tabKnowledge", "tabPhone", "waiting",
    "transcript", "yourKnowledge", "systemKnowledge", "aiAgent", "agentName",
    "tone", "replyLanguage", "documents", "summarize", "phoneSetup", "voice", "greeting"]) {
    assert.ok((js.match(new RegExp('"?' + key + '"?:', "g")) || []).length >= 2, key);
  }
  assert.match(js, /Đang chờ cuộc gọi…/);
  assert.match(js, /storageSet\("localStorage", "roamreadyLang"/);
  assert.match(js, /document\.documentElement\.lang = uiLang/);
  // Login/Logout labels stay as Lee requested.
  assert.match(html, />Login</);
  assert.match(html, />Logout</);
  // Every data-i18n key used in HTML exists in the dictionary.
  const keys = [...html.matchAll(/data-i18n="([A-Za-z0-9]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length >= 30);
  for (const key of new Set(keys)) {
    assert.ok(js.includes(key + ":") || js.includes('"' + key + '":'), "missing dictionary key " + key);
  }
});

test("language dropdown lists 10 popular languages with radio semantics", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  assert.match(html, /id="lang-toggle"[^>]*aria-haspopup="menu"[^>]*aria-expanded="false"/);
  assert.match(html, /id="lang-menu"[^>]*role="menu"/);
  const items = [...html.matchAll(/role="menuitemradio"[^>]*data-lang="([a-z]{2})"/g)].map((m) => m[1]);
  assert.deepEqual(items, ["en", "vi", "ja", "ko", "zh", "es", "fr", "de", "pt", "hi"]);
  for (const name of ["English", "Tiếng Việt", "日本語", "한국어", "中文简体", "Español", "Français", "Deutsch", "Português", "हिन्दी"]) {
    assert.ok(html.includes(name), name);
  }
  // Every language dictionary carries the main UI keys.
  items.forEach((code, i) => {
    const start = Math.max(js.indexOf("\n  " + code + ": {"), js.indexOf('\n  "' + code + '": {'));
    assert.ok(start >= 0, code);
    const end = i + 1 < items.length
      ? js.indexOf('\n  "' + items[i + 1] + '": {', start)
      : js.indexOf("\n};\nlet uiLang", start);
    const slice = js.slice(start, end > start ? end : undefined);
    for (const key of ["tabLive", "tabKnowledge", "waiting", "aiAgent", "documents", "phoneSetup"]) {
      assert.ok(slice.includes(key + ":") || slice.includes('"' + key + '":'), code + " " + key);
    }
  });
  assert.match(js, /Escape/);
  assert.match(js, /aria-checked/);
});
