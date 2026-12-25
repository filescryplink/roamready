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
  assert.ok(keys.length >= 41, // few-words homepage (20/12/2026)
     `expected translated homepage keys, got ${keys.length}`);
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


const LANGS = ["en", "vi", "ja", "ko", "zh", "es", "fr", "de", "pt", "hi"];

function extractObject(source: string, startMarker: string, endMarker: string) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, startMarker);
  const from = start + startMarker.length;
  const end = source.indexOf(endMarker, from);
  assert.notEqual(end, -1, endMarker);
  return Function(`return (${source.slice(from, end + 4)})`)();
}

test("homepage dictionaries are complete in all 10 languages", async () => {
  const home = await readFile("public/index.html", "utf8");
  const homeJs = await readFile("public/home.js", "utf8");
  const i18n = extractObject(homeJs, "var I18N = ", "\n  };\n\n  var toggle");
  assert.deepEqual(Object.keys(i18n), LANGS);
  const allKeys = new Set<string>();
  for (const lang of LANGS) Object.keys(i18n[lang]).forEach((k) => allKeys.add(k));
  for (const lang of LANGS) {
    for (const key of allKeys) {
      assert.equal(typeof i18n[lang][key], "string", `${lang}.${key}`);
      assert.ok(i18n[lang][key].length > 0, `${lang}.${key} non-empty`);
    }
    // Approved price slogan stays verbatim in every language.
    assert.equal(i18n[lang].priceTitle, "From $5.");
    assert.equal(i18n[lang].pricePerMin, "Pay per minute. No monthly fee.");
    assert.equal(i18n[lang].bottomFaq6a, "From $5. Pay per minute. No monthly fee.");
  }
  // Every tagged text/attribute key exists in every dictionary.
  const tagged = new Set(
    [...home.matchAll(/data-home-i18n(?:-aria|-title|-placeholder|-alt)?="([^"]+)"/g)]
      .map((m) => m[1]),
  );
  assert.ok(tagged.size >= 80, `tagged keys ${tagged.size}`);
  for (const key of tagged) {
    for (const lang of LANGS) assert.ok(key in i18n[lang], `${lang}.${key}`);
  }
  // Chat labels, including the floating call button, complete too.
  const chat = extractObject(homeJs, "var CHAT_I18N = ", "\n  };\n  var callBtn");
  assert.deepEqual(Object.keys(chat), LANGS);
  const chatKeys = new Set<string>();
  for (const lang of LANGS) Object.keys(chat[lang]).forEach((k) => chatKeys.add(k));
  for (const lang of LANGS) {
    for (const key of chatKeys) assert.ok(key in chat[lang], `chat ${lang}.${key}`);
  }
});

test("browser language detection maps to supported languages, stored choice wins", async () => {
  const home = await readFile("public/index.html", "utf8");
  const homeJs = await readFile("public/home.js", "utf8");
  const fnStart = homeJs.indexOf("function mapBrowserLanguage");
  const fnEnd = homeJs.indexOf("function normalizeLang", fnStart);
  const { mapBrowserLanguage, detectBrowserLanguage } = Function(
    `var SUPPORTED_LANGS = ${JSON.stringify(LANGS)};` +
    homeJs.slice(fnStart, fnEnd) +
    "return { mapBrowserLanguage, detectBrowserLanguage };",
  )();
  assert.equal(mapBrowserLanguage("vi-VN"), "vi");
  assert.equal(mapBrowserLanguage("ja"), "ja");
  assert.equal(mapBrowserLanguage("ko-KR"), "ko");
  assert.equal(mapBrowserLanguage("zh-Hant-TW"), "zh");
  assert.equal(mapBrowserLanguage("es-419"), "es");
  assert.equal(mapBrowserLanguage("fr-CA"), "fr");
  assert.equal(mapBrowserLanguage("de-DE"), "de");
  assert.equal(mapBrowserLanguage("pt-BR"), "pt");
  assert.equal(mapBrowserLanguage("hi-IN"), "hi");
  assert.equal(mapBrowserLanguage("en-GB"), "en");
  assert.equal(mapBrowserLanguage("th-TH"), null);
  assert.equal(detectBrowserLanguage(["th-TH", "vi-VN", "en"]), "vi");
  assert.equal(detectBrowserLanguage(["th-TH", "id-ID"]), "en");
  assert.equal(detectBrowserLanguage([]), "en");
  // Stored choice is read before any browser detection, in the early
  // inline script and in home.js; first-visit detection is saved.
  assert.match(home, /localStorage\.getItem\("roamreadyLang"\)[\s\S]{0,400}navigator\.languages/);
  assert.match(home, /window\.__roamreadyHomeLang = lang/);
  assert.match(home, /document\.documentElement\.lang = lang/);
  assert.match(homeJs, /function initialLanguage\(\) \{[\s\S]*?__roamreadyHomeLang[\s\S]*?localStorage\.getItem\(STORAGE_KEY\)[\s\S]*?detectBrowserLanguage\(/);
  assert.match(homeJs, /storeLang\(detected\)/);
  assert.match(homeJs, /applyLanguage\(readStoredLang\(\)\)/);
  // Picker: immediate apply, persisted, aria-checked synced.
  assert.match(homeJs, /function selectLanguage\(lang\) \{\s*applyLanguage\(lang\);\s*storeLang\(currentLang\);/);
  assert.match(homeJs, /item\.setAttribute\("aria-checked", String\(selected\)\)/);
  assert.match(homeJs, /label\.textContent = currentLang\.toUpperCase\(\)/);
});

test("no main visible homepage string is left untranslated", async () => {
  const home = await readFile("public/index.html", "utf8");
  const body = home.slice(home.indexOf("<body>"))
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<svg[\s\S]*?<\/svg>/g, "");
  // Elements whose text is set by JS from the chat dictionary, plus
  // proper nouns / contact details / language names / icons.
  const jsRendered = /id="home-chat-(toggle-label|title|subtitle|email-title|email-note|email-label|email-submit|input-label)"/;
  const allowed = new Set([
    "Roam", "Ready", "Romy", "EN", "English", "Tiếng Việt", "日本語", "한국어",
    "中文简体", "Español", "Français", "Deutsch", "Português", "हिन्दी",
    "▶", "✓", "☎", "↗", "✦", "→", "1", "2", "3", ":",
    "+1 (747) 346-8686 ·", "+1 747 346 8686", "+1 930 200 6868", "contact@roamready.cv",
    ": 4350 NE 5th Terrace, Bay #3, MB-45907, Oakland Park, FL 33334, USA",
    "© 2026 RoamReady · Voice Concierge", // composed from brandTag in JS
  ]);
  const stack: { tag: string; attrs: string }[] = [];
  const tokenRe = /<(\/?)([a-zA-Z0-9-]+)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  for (const m of body.matchAll(tokenRe)) {
    if (m[4] !== undefined) {
      const text = m[4].replace(/\s+/g, " ").trim();
      if (!text || allowed.has(text)) continue;
      const tagged = stack.some((el) => el.attrs.includes("data-home-i18n="));
      const js = stack.some((el) => jsRendered.test(el.attrs));
      assert.ok(tagged || js, `untranslated visible text: ${text}`);
    } else if (m[1] === "/") {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === m[2]) { stack.length = i; break; }
      }
    } else if (!/^(img|br|input|meta|link|hr)$/.test(m[2])) {
      stack.push({ tag: m[2], attrs: m[3] || "" });
    }
  }
  // aria-label/title/alt in the body are tagged, proper names, or JS-set.
  for (const m of body.matchAll(/<([a-zA-Z0-9-]+)((?:[^>"']|"[^"]*"|'[^']*')*)>/g)) {
    const attrs = m[2] || "";
    for (const attr of ["aria-label", "title", "placeholder", "alt"]) {
      const value = attrs.match(new RegExp(`${attr}="([^"]*)"`))?.[1];
      if (value === undefined || value === "") continue;
      const tagged = attrs.includes(`data-home-i18n-${attr === "aria-label" ? "aria" : attr}=`);
      const proper = ["X", "Facebook", "YouTube", "Instagram", "Threads", "Pinterest",
        "you@company.com"].includes(value);
      const jsSet = /id="home-(call-btn|chat-toggle|chat-new|chat-close|chat-send|chat-input)"/.test(attrs);
      assert.ok(tagged || proper || jsSet, `untranslated ${attr}: ${value}`);
    }
  }
});
