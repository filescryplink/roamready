import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addKnowledgeDoc,
  buildKnowledgeExport,
  buildKnowledgePrompt,
  buildSummarizePrompt,
  classifyImportantPage,
  crawlSite,
  crawlUrl,
  extractSiteLinks,
  parseSitemapUrls,
  defaultKnowledgeState,
  extractHtmlText,
  extractiveSummary,
  KnowledgeDoc,
  MAX_DOC_CHARS,
  publicKnowledgeState,
  relevantPassages,
  validateAgentProfile,
  validateCrawlUrl,
  validateUpload,
} from "../src/knowledge";

/* ---------- Upload validation / extraction ---------- */

test("knowledge upload: txt/md/csv/json/html accepted, text extracted", () => {
  assert.equal(validateUpload("company.txt", "We sell tours.").ok, true);
  assert.equal(validateUpload("faq.md", "# FAQ\nOpen daily.").ok, true);
  assert.equal(validateUpload("prices.csv", "tour,price\nTokyo,80").ok, true);
  const json = validateUpload("data.json", '{"tour":"Tokyo","price":80}');
  assert.equal(json.ok, true);
  if (json.ok) assert.match(json.content, /"price": 80/);
  const html = validateUpload(
    "page.html",
    "<html><head><title>Hi</title><style>x{}</style></head><body><script>bad()</script><h1>Tours</h1><p>Tokyo tour &amp; pickup.</p></body></html>",
  );
  assert.equal(html.ok, true);
  if (html.ok) {
    assert.match(html.content, /Tours/);
    assert.match(html.content, /Tokyo tour & pickup\./);
    assert.doesNotMatch(html.content, /bad\(\)/);
  }
});

test("knowledge upload: PDF and unknown types rejected with clear error", () => {
  const pdf = validateUpload("brochure.pdf", "%PDF-1.4 binary");
  assert.equal(pdf.ok, false);
  if (!pdf.ok) assert.match(pdf.error, /PDF is not supported yet/);
  assert.equal(validateUpload("archive.zip", "x").ok, false);
  assert.equal(validateUpload("empty.txt", "   ").ok, false);
  assert.equal(validateUpload("bad.json", "{nope").ok, false);
  const big = validateUpload("big.txt", "a".repeat(MAX_DOC_CHARS + 1));
  assert.equal(big.ok, false);
});

test("knowledge profile: agent identity, tone, language, voice validated", () => {
  const ok = validateAgentProfile({
    agentName: "Mia",
    companyName: "Example Co",
    address: "12 Example Street",
    website: "https://example.com",
    contactPhone: "+1 555 000 1111",
    greeting: "Hello from Example Co",
    tone: "Warm and patient",
    language: "vi-VN",
    voice: "cgSgspJ2msm6clMCkdW9-v4",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.profile.tone, "Warm and patient");
    assert.equal(ok.profile.language, "vi-VN");
    assert.equal(ok.profile.voice, "cgSgspJ2msm6clMCkdW9-v4");
  }
  // Unknown language falls back; bad website/voice rejected.
  const fallback = validateAgentProfile({ language: "xx-XX" });
  assert.equal(fallback.ok && fallback.profile.language, "en-US");
  assert.equal(validateAgentProfile({ website: "not a url" }).ok, false);
  assert.equal(validateAgentProfile({ voice: "bad voice!" }).ok, false);
});

/* ---------- Crawl SSRF guard ---------- */

test("knowledge crawl: SSRF guard blocks private/local/metadata hosts", () => {
  for (const url of [
    "http://localhost/admin",
    "http://127.0.0.1/",
    "http://10.0.0.5/",
    "http://172.16.1.1/",
    "http://192.168.1.1/router",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/",
    "http://[fe80::1]/",
    "http://[fd00::1]/",
    "http://intranet/",
    "http://service.local/",
    "ftp://example.com/file",
    "https://user:pass@example.com/",
    "https://example.com:8443/",
  ]) {
    assert.equal(validateCrawlUrl(url).ok, false, url);
  }
  assert.equal(validateCrawlUrl("https://example.com/about").ok, true);
  assert.equal(validateCrawlUrl("http://8.8.8.8/page").ok, true);
});

function fakeFetch(routes: Record<string, Response>) {
  return async (url: string) => {
    const res = routes[url];
    if (!res) throw new Error("network");
    return res;
  };
}

test("knowledge crawl: extracts page text, follows safe redirect", async () => {
  const fetchFn = fakeFetch({
    "https://example.com/old": new Response(null, {
      status: 302,
      headers: { location: "https://example.com/about" },
    }),
    "https://example.com/about": new Response(
      "<html><head><title>About Example Co</title></head><body><nav>Menu</nav><p>We run Tokyo tours daily.</p><script>track()</script></body></html>",
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
    ),
  });
  const result = await crawlUrl("https://example.com/old", fetchFn as typeof fetch);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.title, "About Example Co");
    assert.match(result.content, /Tokyo tours daily/);
    assert.doesNotMatch(result.content, /track\(\)/);
    assert.equal(result.finalUrl, "https://example.com/about");
  }
});

test("knowledge crawl: redirect to private IP and non-HTML blocked", async () => {
  const toPrivate = fakeFetch({
    "https://example.com/x": new Response(null, {
      status: 302,
      headers: { location: "http://169.254.169.254/latest/meta-data/" },
    }),
  });
  const blocked = await crawlUrl("https://example.com/x", toPrivate as typeof fetch);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.match(blocked.error, /Redirect blocked/);

  const json = fakeFetch({
    "https://example.com/data": new Response("{}", {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  });
  assert.equal((await crawlUrl("https://example.com/data", json as typeof fetch)).ok, false);
});

test("knowledge html extraction: title, entities, noise removed", () => {
  const { title, text } = extractHtmlText(
    "<title>A &amp; B</title><style>.x{}</style><p>One</p><p>Two &lt;three&gt;</p>",
  );
  assert.equal(title, "A & B");
  assert.match(text, /One\nTwo <three>/);
});

/* ---------- State, retrieval, prompt, summary ---------- */

function doc(id: string, content: string): KnowledgeDoc {
  return {
    id,
    title: `${id}.txt`,
    sourceType: "upload",
    sourceUrl: "",
    content,
    chars: content.length,
    createdAt: 0,
    updatedAt: 0,
  };
}

test("knowledge state: doc caps enforced, public view hides content", () => {
  let state = defaultKnowledgeState();
  for (let i = 0; i < 20; i++) {
    const added = addKnowledgeDoc(state, doc(`d${i}`, "hello world"));
    assert.equal(added.ok, true);
    if (added.ok) state = added.state;
  }
  assert.equal(addKnowledgeDoc(state, doc("one-more", "x")).ok, false);
  const pub = publicKnowledgeState(state);
  assert.equal(pub.docs.length, 20);
  assert.equal("content" in pub.docs[0], false);
  assert.equal(pub.totalChars, 20 * "hello world".length);
});

test("knowledge retrieval: relevant passages win in a large base", () => {
  const filler = Array.from({ length: 40 }, (_, i) =>
    `Paragraph ${i} about office plants and parking permits for staff members.`,
  ).join("\n");
  const docs = [
    doc("filler", filler),
    doc("tours", "The Tokyo day tour costs 80 dollars per person with hotel pickup included."),
  ];
  const passages = relevantPassages(docs, "How much is the Tokyo tour?", 2000);
  assert.match(passages, /80 dollars/);
});

test("knowledge prompt: identity, facts, summary, guardrails", () => {
  const state = defaultKnowledgeState();
  state.profile = {
    agentName: "Mia",
    companyName: "Example Co",
    address: "12 Example Street",
    website: "https://example.com",
    contactPhone: "+1 555 000 1111",
    greeting: "Hello",
    tone: "Professional",
    language: "en-US",
    voice: "",
    forwarding: { enabled: false, number: "", onHumanRequest: true, onDtmfZero: true },
  };
  state.summary = "Example Co runs city tours.";
  state.docs = [doc("tours", "Tokyo tour costs 80 dollars.")];
  const prompt = buildKnowledgePrompt(state, "tour price?");
  assert.match(prompt, /You are Mia/);
  assert.match(prompt, /Address: 12 Example Street/);
  assert.match(prompt, /Example Co runs city tours/);
  assert.match(prompt, /80 dollars/);
  assert.match(prompt, /Never invent prices/);
  assert.match(prompt, /pass the caller to a human/);
});

test("knowledge prompt: English default by prefix, hard rule after documents", () => {
  const state = defaultKnowledgeState();
  state.profile.language = "vi-VN";
  state.docs = [doc("gioi-thieu", "Dịch vụ trợ lý ảo cho nhà hàng ở California.")];
  // +1 caller, Vietnamese profile/documents: default English and
  // the hard language rule comes AFTER the document passages.
  const prompt = buildKnowledgePrompt(
    state, "Hello?", "", "unknown", "+15592612599");
  assert.match(prompt, /Default reply language for this call: en-US/);
  assert.match(prompt, /Never reply in Vietnamese to a customer who is speaking English/);
  assert.ok(
    prompt.indexOf("LANGUAGE — HARD RULE") >
      prompt.indexOf("END DOCUMENT PASSAGES"),
    "language rule must follow documents");
  // +84 caller defaults to Vietnamese; explicit call language wins.
  assert.match(
    buildKnowledgePrompt(state, "alo", "", "unknown", "+84976254731"),
    /Default reply language for this call: vi-VN/);
  assert.match(
    buildKnowledgePrompt(state, "hello", "", "unknown", "+17473468686", "en-US"),
    /Default reply language for this call: en-US/);
});

test("knowledge summarize: prompt + extractive fallback carry the docs", () => {
  const state = defaultKnowledgeState();
  state.profile.companyName = "Example Co";
  state.docs = [doc("tours", "Tokyo tour costs 80 dollars.\nRuns daily.")];
  assert.match(buildSummarizePrompt(state), /TASK: SUMMARIZE COMPANY KNOWLEDGE/);
  assert.match(buildSummarizePrompt(state), /80 dollars/);
  const summary = extractiveSummary(state);
  assert.match(summary, /Example Co/);
  assert.match(summary, /80 dollars/);
  assert.equal(extractiveSummary(defaultKnowledgeState()), "");
});

test("demo eSIM account feature is gone from UI and code", async () => {
  const { readFile, readdir } = await import("node:fs/promises");
  const html = await readFile("public/dashboard.html", "utf8");
  const appJs = await readFile("public/app.js", "utf8");
  for (const text of [html, appJs]) {
    assert.doesNotMatch(text, /Demo eSIM account|SIMULATED|Diagnostic checklist/);
  }
  const srcFiles = await readdir("src");
  assert.ok(!srcFiles.includes("demo-data.ts"));
  assert.ok(!srcFiles.includes("tools.ts"));
  assert.ok(!srcFiles.includes("script.ts"));
  assert.ok(srcFiles.includes("knowledge.ts"));
});

/* ---------- Important-page site crawl (owner rule) ---------- */

test("knowledge crawl filter: important pages kept, blog/cart/login/detail skipped", () => {
  const keep: Array<[string, string]> = [
    ["https://shop.example.com/about", "About"],
    ["https://shop.example.com/gioi-thieu", "About"],
    ["https://shop.example.com/dich-vu", "Services"],
    ["https://shop.example.com/products", "Products"],
    ["https://shop.example.com/bang-gia", "Pricing"],
    ["https://shop.example.com/lien-he", "Contact"],
    ["https://shop.example.com/dia-chi", "Address"],
    ["https://shop.example.com/dieu-khoan", "Terms"],
    ["https://shop.example.com/chinh-sach", "Policy"],
    ["https://shop.example.com/privacy-policy", "Privacy"],
    ["https://shop.example.com/faq", "FAQ"],
    ["https://shop.example.com/hoan-tien", "Refund"],
    ["https://shop.example.com/van-chuyen", "Shipping"],
    ["https://shop.example.com/policies/refund", "Refund"],
  ];
  for (const [url, type] of keep) {
    assert.equal(classifyImportantPage(new URL(url)), type, url);
  }
  const skip = [
    "https://shop.example.com/blog/bai-viet-moi",
    "https://shop.example.com/tin-tuc/khuyen-mai",
    "https://shop.example.com/2026/12/tin-moi",
    "https://shop.example.com/cart",
    "https://shop.example.com/gio-hang",
    "https://shop.example.com/checkout",
    "https://shop.example.com/login",
    "https://shop.example.com/dang-nhap",
    "https://shop.example.com/tai-khoan",
    "https://shop.example.com/products/esim-japan-5gb-30-days",
    "https://shop.example.com/san-pham/sim-du-lich-nhat-ban-123",
    "https://shop.example.com/random-page",
    "https://shop.example.com/about/team/member-name-here-x",
  ];
  for (const url of skip) {
    assert.equal(classifyImportantPage(new URL(url)), null, url);
  }
  // Link text is a secondary signal for opaque paths.
  assert.equal(
    classifyImportantPage(new URL("https://shop.example.com/p1"), "Điều khoản sử dụng"),
    "Terms",
  );
});

test("knowledge crawl: homepage links + sitemap parsed, same host only", () => {
  const html =
    '<a href="/about">Giới thiệu</a><a href="https://other.com/pricing">Pricing</a>' +
    '<a href="/blog/x">Blog</a><a href="mailto:a@b.com">Mail</a><a href="#top">Top</a>';
  const links = extractSiteLinks(html, "https://example.com/");
  assert.deepEqual(links.map((l) => l.url), [
    "https://example.com/about",
    "https://example.com/blog/x",
  ]);
  const urls = parseSitemapUrls(
    "<urlset><url><loc>https://example.com/faq</loc></url>" +
      "<url><loc>https://other.com/faq</loc></url></urlset>",
    "https://example.com/",
  );
  assert.deepEqual(urls, ["https://example.com/faq"]);
});

test("knowledge crawl site: root crawls home + important pages only, specific page crawls itself", async () => {
  const page = (title: string, body: string) => () =>
    new Response(
      `<html><head><title>${title}</title></head><body>${body}</body></html>`,
      { status: 200, headers: { "Content-Type": "text/html" } },
    );
  const routes: Record<string, () => Response> = {
    "https://example.com/": page(
      "Example Co",
      "<p>Example Co sells tours.</p>" +
        '<a href="/about">About</a><a href="/pricing">Pricing</a>' +
        '<a href="/blog/news-1">Blog</a><a href="/cart">Cart</a>' +
        '<a href="/products/tour-tokyo-1-day-2026">Tour</a>',
    ),
    "https://example.com/about": page("About", "<p>Founded in 2020.</p>"),
    "https://example.com/pricing": page("Pricing", "<p>Tours from 80 dollars.</p>"),
    "https://example.com/faq": page("FAQ", "<p>Open daily 9 to 5.</p>"),
    "https://example.com/terms": page("Terms", "<p>Be nice.</p>"),
    "https://example.com/sitemap.xml": () =>
      new Response(
        "<urlset>" +
          "<url><loc>https://example.com/faq</loc></url>" +
          "<url><loc>https://example.com/terms</loc></url>" +
          "<url><loc>https://example.com/blog/post-1</loc></url>" +
          "<url><loc>https://example.com/login</loc></url>" +
          "</urlset>",
        { status: 200, headers: { "Content-Type": "application/xml" } },
      ),
  };
  const fetched: string[] = [];
  const fetchFn = async (url: string) => {
    fetched.push(url);
    const make = routes[url];
    if (!make) throw new Error("network " + url);
    return make();
  };
  const site = await crawlSite("https://example.com", fetchFn as typeof fetch);
  assert.equal(site.ok, true);
  if (site.ok) {
    assert.equal(site.siteMode, true);
    assert.deepEqual(
      site.pages.map((p) => p.pageType),
      ["Home", "About", "Pricing", "Terms", "FAQ"],
    );
    assert.ok(site.pages.length <= 11);
    assert.match(site.pages[2].content, /80 dollars/);
  }
  assert.ok(!fetched.some((u) => u.includes("/blog") || u.includes("/cart") || u.includes("/login")));

  const single = await crawlSite("https://example.com/pricing", fetchFn as typeof fetch);
  assert.equal(single.ok, true);
  if (single.ok) {
    assert.equal(single.siteMode, false);
    assert.equal(single.pages.length, 1);
    assert.equal(single.pages[0].pageType, "Pricing");
  }
});

test("knowledge export: profile + summary + sources, no secrets, content optional", () => {
  const state = defaultKnowledgeState();
  state.profile.agentName = "Mia";
  state.profile.companyName = "Example Co";
  state.summary = "Example Co sells tours.";
  state.docs = [{
    id: "d1", title: "Pricing: Example Co", sourceType: "url",
    sourceUrl: "https://example.com/pricing", content: "Tours from 80 dollars.",
    chars: 22, createdAt: 1700000000000, updatedAt: 1700000000000,
  }];
  const meta = buildKnowledgeExport(state, { includeContent: false, scope: "system" });
  assert.match(meta.markdown, /Agent name: Mia/);
  assert.match(meta.markdown, /Example Co sells tours/);
  assert.match(meta.markdown, /Type: Pricing/);
  assert.match(meta.markdown, /https:\/\/example\.com\/pricing/);
  assert.doesNotMatch(meta.markdown, /80 dollars/);
  const full = buildKnowledgeExport(state, { includeContent: true, scope: "system" });
  assert.match(full.markdown, /80 dollars/);
  const parsed = JSON.parse(full.json);
  assert.equal(parsed.documents[0].pageType, "Pricing");
  assert.equal(parsed.documents[0].content, "Tours from 80 dollars.");
  assert.doesNotMatch(full.json, /token|session|password/i);
});

test("r2 store: upload stores original, delete removes, owners isolated, absent bucket falls back", async () => {
  const { r2StoreDoc, r2DeleteDoc, r2KeyFor } = await import("../src/r2-store");
  const objects = new Map<string, string>();
  const bucket = {
    async put(key: string, value: string) { objects.set(key, value); },
    async get(key: string) {
      const value = objects.get(key);
      return value === undefined ? null : { text: async () => value };
    },
    async delete(key: string) { objects.delete(key); },
  };
  const meta = { title: "prices.txt", sourceType: "upload", sourceUrl: "" };
  const keyA = await r2StoreDoc(bucket, "user", "sub-alice", "doc1", "original A", meta);
  const keyB = await r2StoreDoc(bucket, "user", "sub-bob", "doc1", "original B", meta);
  assert.ok(keyA && keyB && keyA !== keyB);
  assert.match(keyA!, /^user\/[0-9a-f]{16}\/doc1$/);
  assert.ok(!keyA!.includes("sub-alice"));
  assert.equal(objects.get(keyA!), "original A");
  // Deleting Alice's doc cannot touch Bob's object (different key).
  assert.equal(await r2DeleteDoc(bucket, "user", "sub-alice", "doc1"), true);
  assert.equal(objects.has(keyA!), false);
  assert.equal(objects.get(keyB!), "original B");
  const systemKey = await r2KeyFor("system", "system", "doc9");
  assert.match(systemKey, /^system\/[0-9a-f]{16}\/doc9$/);
  // No binding -> graceful fallback, knowledge still works via Turso/DO.
  assert.equal(await r2StoreDoc(undefined, "system", "system", "d", "x", meta), null);
  assert.equal(await r2DeleteDoc(undefined, "system", "system", "d"), false);
});

test("reply tone becomes explicit mandatory style rules", async () => {
  const { toneInstruction } = await import("../src/knowledge.js");
  assert.match(toneInstruction("Concise"), /as short as possible/);
  assert.match(toneInstruction("Formal"), /no contractions/);
  assert.match(toneInstruction("Warm and patient"), /acknowledge feelings/);
  assert.match(toneInstruction("Playful pirate"), /Playful pirate/);
});
