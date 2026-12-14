import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("knowledge panels start hidden with a compact guest login note", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  assert.match(html, /id="knowledge-login-note"[^>]*data-i18n="loginToEdit"[^>]*hidden/);
  assert.match(html, /class="knowledge-panel user-panel" id="user-knowledge-panel" hidden/);
  assert.match(html, /class="knowledge-panel system-panel" id="system-knowledge-panel" hidden/);
  assert.match(css, /\.knowledge-panel\[hidden\],\.knowledge-login-note\[hidden\]\{display:none\}/);
});

test("knowledge visibility is role-exclusive: user, admin, guest, loading", async () => {
  const js = await readFile("public/app.js", "utf8");
  // Exactly one of note / user panel / system panel per role; loading hides all.
  assert.match(js, /\$\("knowledge-login-note"\)\.hidden = role !== "guest";/);
  assert.match(js, /\$\("user-knowledge-panel"\)\.hidden = role !== "user";/);
  assert.match(js, /\$\("system-knowledge-panel"\)\.hidden = role !== "admin";/);
  // Saved session: loading (no wrong-panel flash); no session: guest note.
  assert.match(js, /applyKnowledgeRole\(userToken \|\| hasSessionMarker\(\) \? "loading" : "guest"\);/);
  // Sign-out clears the session and authenticated data, then replaces
  // the dashboard in history with the public homepage.
  const signOut = js.slice(js.indexOf('$("sign-out").addEventListener'));
  const handler = signOut.slice(0, signOut.indexOf('location.replace("/")') + 30);
  assert.match(handler, /storageRemove\("sessionStorage", "roamreadyUserToken"\)/);
  assert.match(js, /applyKnowledgeRole\(userToken \|\| hasSessionMarker\(\) \? "loading" : "guest"\);/);
  assert.match(handler, /clearKnowledge\("user"\)/);
  assert.match(handler, /clearKnowledge\("system"\)/);
  assert.match(handler, /location\.replace\("\/"\)/);
  assert.doesNotMatch(handler, /loadBootstrap\(\)/);
  assert.match(js, /event\.persisted && !storageGet\("sessionStorage", "roamreadyUserToken"\) && !hasSessionMarker\(\)/);
});

test("bootstrap splits by isAdmin in one request", async () => {
  const js = await readFile("public/app.js", "utf8");
  const start = js.indexOf("async function loadBootstrap()");
  const end = js.indexOf('for (const scope of ["user", "system"])', start);
  const fn = js.slice(start, end);
  assert.match(fn, /api\("\/api\/bootstrap", \{ token: userToken \}\)/);
  assert.doesNotMatch(fn, /refreshKnowledge\(/);
  const adminBranch = fn.slice(fn.indexOf("if (data.isAdmin)"), fn.indexOf("} else {"));
  assert.match(js, /applyKnowledgeRole\(userToken \|\| hasSessionMarker\(\) \? "loading" : "guest"\);/);
  assert.match(adminBranch, /clearKnowledge\("user"\)/);
  assert.match(adminBranch, /renderKnowledge\("system", data\.knowledge\)/);
  const userBranch = fn.slice(fn.indexOf("} else {", fn.indexOf("if (data.isAdmin)")));
  assert.match(js, /applyKnowledgeRole\(userToken \|\| hasSessionMarker\(\) \? "loading" : "guest"\);/);
  assert.match(userBranch, /clearKnowledge\("system"\)/);
  assert.match(userBranch, /renderKnowledge\("user", data\.knowledge\)/);
});
