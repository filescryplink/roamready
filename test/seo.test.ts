import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const PUBLIC_PAGES: Array<[string, string]> = [
  ["public/index.html", "https://roamready.cv/"],
  ["public/about.html", "https://roamready.cv/about"],
  ["public/contact.html", "https://roamready.cv/contact"],
  ["public/faq.html", "https://roamready.cv/faq"],
  ["public/terms.html", "https://roamready.cv/terms"],
  ["public/privacy.html", "https://roamready.cv/privacy"],
];

function jsonLd(html: string): unknown {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match, "JSON-LD block present");
  return JSON.parse(match[1]);
}

test("seo P0: canonical, OG/Twitter and valid JSON-LD on every public page", async () => {
  for (const [file, url] of PUBLIC_PAGES) {
    const html = await readFile(file, "utf8");
    assert.ok(html.includes(`<link rel="canonical" href="${url}" />`), `${file} canonical`);
    assert.ok(html.includes(`<meta property="og:url" content="${url}" />`), `${file} og:url`);
    assert.match(html, /property="og:type" content="website"/);
    assert.match(html, /property="og:image" content="https:\/\/roamready\.cv\/og-image\.png"/);
    assert.match(html, /name="twitter:card" content="summary_large_image"/);
    assert.match(html, /name="robots" content="index, follow"/);
    jsonLd(html);
  }
});

test("seo P0: homepage schema has Organization, SoftwareApplication offers", async () => {
  const home = await readFile("public/index.html", "utf8");
  const graph = (jsonLd(home) as { "@graph": Array<Record<string, unknown>> })["@graph"];
  const types = graph.map((node) => node["@type"]);
  for (const type of ["Organization", "WebSite", "SoftwareApplication"]) {
    assert.ok(types.includes(type), type);
  }
  const app = graph.find((node) => node["@type"] === "SoftwareApplication") as {
    offers: { lowPrice: string; highPrice: string };
  };
  assert.equal(app.offers.lowPrice, "5");
  assert.equal(app.offers.highPrice, "50");
  assert.match(home, /<title>AI Receptionist, Customer-Care Calls & WhatsApp Summaries \| RoamReady<\/title>/);
});

test("seo P0: sitemap, robots, llms.txt and noindex app pages", async () => {
  const sitemap = await readFile("public/sitemap.xml", "utf8");
  for (const [, url] of PUBLIC_PAGES) assert.ok(sitemap.includes(`<loc>${url}</loc>`), url);
  assert.doesNotMatch(sitemap, /dashboard|auth/);

  const robots = await readFile("public/robots.txt", "utf8");
  assert.match(robots, /Sitemap: https:\/\/roamready\.cv\/sitemap\.xml/);
  for (const path of ["/dashboard", "/auth/", "/api/"]) {
    assert.ok(robots.includes(`Disallow: ${path}`), path);
  }

  const llms = await readFile("public/llms.txt", "utf8");
  assert.match(llms, /AI receptionist/);
  assert.match(llms, /18 credits per started minute/);
  assert.match(llms, /customer-care calls/);
  assert.match(llms, /WhatsApp summary after every call/);

  for (const file of ["public/dashboard.html", "public/auth-callback.html", "public/maintenance.html"]) {
    const html = await readFile(file, "utf8");
    assert.match(html, /name="robots" content="noindex, nofollow"/, file);
  }
});

test("seo P0: GA4 tag on public pages, CSP allows Google Analytics", async () => {
  for (const [file] of PUBLIC_PAGES) {
    const html = await readFile(file, "utf8");
    assert.ok(html.includes("googletagmanager.com/gtag/js?id=G-VQT4KGXYCR"), file);
    assert.ok(html.includes('src="/analytics.js"'), file);
  }
  const analytics = await readFile("public/analytics.js", "utf8");
  assert.match(analytics, /gtag\("config", "G-VQT4KGXYCR"\)/);
  const headers = await readFile("public/_headers", "utf8");
  assert.match(headers, /script-src[^\n]*www\.googletagmanager\.com/);
  assert.match(headers, /connect-src[^\n]*www\.google-analytics\.com/);
  const privacy = await readFile("public/privacy.html", "utf8");
  assert.match(privacy, /Google Analytics 4/);
});
