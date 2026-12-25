import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const home = readFileSync("public/index.html", "utf8");
const homeCss = readFileSync("public/home.css", "utf8");
const homeJs = readFileSync("public/home.js", "utf8");
const dash = readFileSync("public/dashboard.html", "utf8");
const appJs = readFileSync("public/app.js", "utf8");
const worker = readFileSync("worker/index.ts", "utf8");

test("home call: phone button sits above the chat popup icon", () => {
  const callAt = home.indexOf('id="home-call-btn"');
  const chatAt = home.indexOf('id="home-chat-toggle"');
  assert.ok(callAt > -1 && chatAt > callAt, "call button before/above chat");
  assert.match(home, /id="home-call-btn"[^>]*href="tel:\+17473468686"/);
  assert.match(homeCss,
    /\.home-chat\{[^}]*display:flex;flex-direction:column;align-items:flex-end;gap:12px\}/);
  // Mobile: both become matching 52px circles, number label hidden.
  assert.match(homeCss,
    /\.home-call-btn\{width:52px;height:52px;min-height:52px;padding:0;justify-content:center\}/);
  assert.match(homeJs, /fetch\("\/api\/home-call"/);
  assert.match(homeJs, /callBtn\.hidden = cfg\.enabled === false/);
});

test("home call: admin configures it in Setting > Call", () => {
  assert.match(dash,
    /id="setting-nav-call" data-setting-section="call"[^>]*aria-controls="setting-panel-call"/);
  assert.match(dash, /data-mobile-setting-section="call"/);
  assert.match(dash, /id="setting-panel-call" data-setting-panel="call"/);
  assert.match(dash, /id="call-button-toggle"[^>]*role="switch"/);
  assert.match(dash, /id="call-button-number" type="tel"/);
  assert.match(appJs, /"call", "payment", "telegram", "maintenance"\]/);
  assert.match(appJs, /if \(name === "call"\) loadCallButton\(\);/);
  assert.match(appJs, /api\("\/api\/admin\/home-call"/);
});

test("home call: public read, admin-only save, E.164 validated", () => {
  assert.match(worker, /url\.pathname === "\/api\/home-call"/);
  assert.match(worker, /url\.pathname === "\/api\/admin\/home-call"/);
  assert.match(worker, /path === "\/home-call" \|\| path === "\/admin\/home-call"/);
  assert.match(worker, /storage\.get\("homeCallButton"\)/);
  assert.match(worker, /storage\.put\("homeCallButton", next\)/);
  assert.match(worker, /number: typeof stored\?\.number === "string" && stored\.number\s*\n?\s*\? stored\.number : "\+17473468686"/);
});

test("home call: DO routes /home-call to handleAdmin", () => {
  assert.match(worker, /url\.pathname === "\/home-call" \|\|\n      url\.pathname === "\/email-events"/);
});

test("home call: CSP allows Cloudflare beacon, desktop click copies", () => {
  const headers = readFileSync("public/_headers", "utf8");
  for (const src of [worker, headers]) {
    assert.match(src,
      /script-src 'self' https:\/\/accounts\.google\.com https:\/\/static\.cloudflareinsights\.com/);
    assert.match(src,
      /connect-src 'self' https:\/\/accounts\.google\.com https:\/\/cloudflareinsights\.com/);
  }
  // No tel: handler on desktop: fine-pointer click copies the number.
  assert.match(homeJs, /matchMedia\("\(pointer: coarse\)"\)/);
  assert.match(homeJs, /navigator\.clipboard\.writeText\(callPhone\)/);
  assert.match(homeCss, /\.home-call-toast\{/);
});

test("contact info: email, phone and US mailing address on site pages", () => {
  const contact = readFileSync("public/contact.html", "utf8");
  const privacy = readFileSync("public/privacy.html", "utf8");
  const terms = readFileSync("public/terms.html", "utf8");
  for (const page of [home, contact]) {
    assert.match(page, /mailto:contact@roamready\.cv/);
    assert.match(page, /tel:\+17473468686/);
    assert.match(page,
      /4350 NE 5th Terrace, Bay #3, MB-45907,?(<br>)?\s*Oakland Park, FL 33334, USA/);
  }
  assert.match(contact, /Ba Le Van, 4350 NE 5th Terrace/);
  assert.match(privacy, /mailto:contact@roamready\.cv/);
  assert.match(terms, /mailto:contact@roamready\.cv/);
});

test("footer: four columns brand/product/company/contact", () => {
  assert.match(home, /class="footer-grid"/);
  assert.equal((home.match(/class="footer-col/g) || []).length, 4);
  assert.match(home, /data-home-i18n="footerProduct">Product</);
  assert.match(home, /data-home-i18n="footerCompany">Company</);
  assert.match(home, /data-home-i18n="footerContact">Contact</);
  assert.match(home, /href="https:\/\/affiliates\.creem\.io\/join\/roamready" target="_blank" rel="noopener" data-home-i18n="footerAffiliate">Affiliate</);
  assert.equal((homeJs.match(/footerAffiliate:/g) || []).length, 10);
  assert.match(home, /class="footer-bottom"><span id="footer-copyright">© 2026 RoamReady/);
  assert.match(homeCss,
    /\.footer-grid\{display:grid;grid-template-columns:minmax\(0,1\.7fr\) minmax\(0,1fr\) minmax\(0,1fr\) minmax\(0,1\.5fr\)/);
  assert.match(homeCss,
    /@media \(max-width:620px\)\{[\s\S]*?\.footer-brand,\.footer-contact-col\{grid-column:1\/-1\}/);
});

test("footer: same four columns on every article page", () => {
  const articleCss = readFileSync("public/article.css", "utf8");
  assert.match(articleCss, /\.footer-grid\{display:grid;grid-template-columns:minmax\(0,1\.7fr\)/);
  for (const page of ["about", "contact", "faq", "terms", "privacy"]) {
    const html = readFileSync(`public/${page}.html`, "utf8");
    assert.match(html, /class="footer-grid"/, page);
    assert.equal((html.match(/class="footer-col/g) || []).length, 4, page);
    assert.match(html, /href="\/#features"/, page);
    assert.match(html, /mailto:contact@roamready\.cv/, page);
    assert.match(html, /href="https:\/\/affiliates\.creem\.io\/join\/roamready" target="_blank" rel="noopener">Affiliate</, page);
    assert.match(html, /© 2026 RoamReady/, page);
  }
});

test("whatsapp direct twilio webhook: shared-key form endpoint", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  assert.match(worker, /url\.pathname === "\/api\/whatsapp\/twilio"/);
  assert.match(worker, /WHATSAPP_WEBHOOK_KEY/);
  assert.match(worker, /<Message>\$\{esc\}<\/Message>/);
});
