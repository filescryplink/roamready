import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const SECTIONS = ["profile", "documents", "crawl", "summary", "test", "inbox", "export"];

test("knowledge: sidebar sections with icons for both role scopes", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  for (const scope of ["user", "system"]) {
    assert.match(html, new RegExp(`class="knowledge-sidebar" id="${scope}-knowledge-sidebar" role="tablist"`));
    for (const section of SECTIONS) {
      assert.match(html, new RegExp(
        `id="${scope}-knowledge-nav-${section}" data-knowledge-scope="${scope}" data-knowledge-section="${section}"[^>]*aria-controls="${scope}-knowledge-panel-${section}"[^>]*><svg class="menu-icon" width="20" height="20"[^>]*stroke="currentColor"`,
      ));
      assert.match(html, new RegExp(
        `id="${scope}-knowledge-panel-${section}" data-knowledge-scope="${scope}" data-knowledge-panel="${section}" aria-labelledby="${scope}-knowledge-nav-${section}"`,
      ));
    }
  }
  assert.equal((html.match(/data-knowledge-section=/g) || []).length, 14);
  assert.equal((html.match(/data-knowledge-panel=/g) || []).length, 14);
  // Only the selected section shows; the choice is remembered.
  assert.match(css, /\.knowledge-layout\{display:grid;grid-template-columns:232px minmax\(0,1fr\)/);
  assert.match(css, /\.knowledge-section\[hidden\]\{display:none\}/);
  assert.match(css, /\.knowledge-nav-item\[aria-selected="true"\] \.menu-icon\{color:var\(--accent\)\}/);
  assert.match(js, /const KNOWLEDGE_SECTIONS = \["profile", "documents", "crawl", "summary", "test", "inbox", "export"\]/);
  assert.match(js, /storageGet\("localStorage", "roamreadyKnowledgeSection"\)/);
  assert.match(js, /storageSet\("localStorage", "roamreadyKnowledgeSection", name\)/);
  assert.match(js, /panel\.hidden = panel\.dataset\.knowledgePanel !== name/);
  // Initial select must not sync the mobile menu before phoneSection exists.
  assert.match(js, /selectKnowledgeSection\(knowledgeSection, false, null, false\);/);
  assert.match(css, /\.tabbar \[role=tab\]\[hidden\],\.mobile-menu-item\[hidden\]\{display:none!important\}/);
  // Keyboard: arrows + Home/End like the Phone sidebar.
  for (const key of ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"]) {
    assert.match(js, new RegExp(`e\\.key === "${key}"`));
  }
  // EN/VI labels; other languages fall back through t().
  assert.match(js, /"websiteCrawl": "Website crawl"/);
  assert.match(js, /"websiteCrawl": "Quét website"/);
  assert.match(js, /"knowledgeMenu": "Menu kiến thức"/);
});

test("knowledge: mobile hamburger carries the subsections", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  assert.match(html, /id="mobile-knowledge-group" hidden/);
  for (const section of SECTIONS) {
    assert.match(html, new RegExp(`data-mobile-knowledge-section="${section}"[^>]*><svg class="menu-icon"`));
  }
  assert.match(js, /knowledgeGroup\.hidden = activeTab !== "knowledge"/);
  assert.match(js, /selectKnowledgeSection\(item\.dataset\.mobileKnowledgeSection, false\);\s*setMobileMenu\(false, false\)/);
  // Sidebar itself is desktop-only; the drawer is the mobile menu.
  assert.match(css, /@media \(max-width:820px\)\{\s*\.knowledge-layout\{grid-template-columns:minmax\(0,1fr\);gap:12px\}\s*\.knowledge-sidebar\{display:none\}/);
});

test("knowledge: no duplicate user management, crawl feedback in its section", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  assert.doesNotMatch(html, /admin-users/);
  assert.doesNotMatch(js, /admin-users|loadAdminUsers|renderAdminUsers/);
  assert.match(html, /id="setting-panel-users"/);
  assert.match(html, /id="user-crawl-doc-list"/);
  assert.match(html, /id="system-crawl-status"/);
  assert.match(js, /knowledgePost\(scope, "\/docs\/url", \{ url \}, "crawl-status", null\)/);
  assert.match(js, /kel\(scope, "crawl-doc-list"\)/);
});
