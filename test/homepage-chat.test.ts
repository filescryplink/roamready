import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("homepage chat: popup markup, mobile full screen, XSS-safe rendering", async () => {
  const home = await readFile("public/index.html", "utf8");
  const css = await readFile("public/home.css", "utf8");
  const js = await readFile("public/home.js", "utf8");
  assert.match(home, /id="home-chat-toggle"[^>]*aria-controls="home-chat-panel"/);
  assert.match(home, /id="home-chat-panel"[^>]*role="dialog"/);
  assert.match(home, /id="home-chat-input"[^>]*maxlength="1000"/);
  assert.match(css, /\.home-chat-panel\{position:fixed;inset:0;width:100vw;height:100dvh/);
  assert.match(js, /fetch\("\/api\/home-chat"/);
  assert.match(js, /bubble\.textContent = text/);
  assert.doesNotMatch(js, /home-chat[^;]*innerHTML/);
  for (const lang of ["en", "vi", "ja", "ko", "zh", "es", "fr", "de", "pt", "hi"]) {
    assert.match(js, new RegExp(`\\b${lang}: \\{ open:`), lang);
  }
});

test("homepage chat: worker forwards with shared secret, origin checked", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(worker, /url\.pathname === "\/api\/home-chat"/);
  assert.match(worker, /\/api\/home-chat`;/);
  assert.match(worker, /Authorization: `Bearer \$\{env\.LLM_PROXY_SECRET\}`/);
  assert.match(worker, /originHost !== url\.host/);
  assert.doesNotMatch(worker, /CLOUDFLARE_AI_API_TOKEN/);
});
