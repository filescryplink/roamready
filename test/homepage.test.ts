import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("homepage: AI-agent landing, few words, footer kept (20/12/2026)", async () => {
  const home = await readFile("public/index.html", "utf8");
  assert.match(home, /<html lang="en">/);
  assert.match(home, /Never miss a call\./);
  assert.match(home, /Never miss a follow-up\./);
  for (const text of [
    "AI VOICE AGENT · INBOUND + OUTBOUND · LIVE 24/7",
    "Your AI agent answers inbound calls, makes customer-care calls, and sends a clear summary of every conversation to your WhatsApp.",
    "Start for $5",
    "Hear it answer",
    "Inbound + outbound · WhatsApp summaries · Human handoff · No monthly fee",
    "Romy · AI Agent",
    "Incoming call",
    "Are you open Sunday?",
    "Answered from your docs",
    "Human handoff ready",
    "Clinics", "Restaurants", "Hotels", "Real estate", "Local services",
    "Teach it", "Get a number", "Calls answered",
    "From $5.", "Pay per minute. No monthly fee.",
  ]) assert.ok(home.includes(text), text);
  for (const text of [
    "Outbound customer-care call",
    "WhatsApp summary sent",
    "Customer confirmed Friday 10 AM · Next: send directions",
    "Answers inbound calls", "From your business knowledge, 24/7.",
    "Calls your customers", "Care, reminders and follow-up calls.",
    "Summaries on WhatsApp", "Outcome and next step after every call.",
  ]) assert.ok(home.includes(text), text);
  assert.match(home, /class="capability-cards"/);
  assert.ok(home.indexOf('class="capability-cards"') < home.indexOf('class="industry-strip"'));
  assert.ok(home.indexOf('id="demo-video-frame"') < home.indexOf('class="agent-outbound"'));
  assert.ok(home.indexOf('class="agent-outbound"') < home.indexOf('class="whatsapp-summary-card"'));
  // Long sections cut at Lee's order: no feature/use-case/FAQ walls.
  for (const gone of ["Everything a small support line needs", "Made for businesses that live on the phone", "Questions, answered", "Simple credits, no surprises", "calc-minutes"])
    assert.ok(!home.includes(gone), gone);
  assert.doesNotMatch(home, /hero-actions|demo-note|Demo phone number|See how it works/i);
  assert.match(home, /class="nav-signin home-login-btn" href="\/auth\/google\/start" data-home-i18n="signIn">Sign in<\/a>/);
  // Sign in + hero/price-band "Start for $5"; top-menu CTA removed
  // at Lee's order 20/12/2026.
  assert.equal((home.match(/href="\/auth\/google\/start"/g) || []).length, 3);
  assert.doesNotMatch(home, /class="nav-cta/);
  assert.doesNotMatch(home, /class="cta"|ctaTitle|Try the workspace today/);
  // Homepage v2 (Lee, 16/12/2026): demo video top-right in hero, real
  // credit pricing, no invented claims. Reviews section hidden the same
  // evening until real, consented customer reviews exist.
  assert.match(home, /id="demo-video-frame"/);
  assert.match(home, /class="agent-console" id="features"/);
  assert.match(home, /class="industry-strip" id="use-cases"/);
  assert.match(home, /class="price-band" id="pricing"/);
  assert.doesNotMatch(home, /id="reviews"|Sample review|Customer reviews/);
  assert.doesNotMatch(home.replace(/\+17473468686|\+1 747 346 8686/g, ""),
    /\+\d{7,}|customers trust/i); // only the real hotline may appear
  // Social icons sit under the footer logo, not inside the footer menu.
  // Icons kept but NOT linked to any social profile (Lee, 25/12/2026):
  // plain spans, no href, and no sameAs profile links in the JSON-LD.
  const footer = home.slice(home.indexOf("<footer>"), home.indexOf("</footer>"));
  assert.ok(footer.indexOf('class="footer-social"') < footer.indexOf("<nav"));
  assert.equal((footer.match(/class="footer-social-icon"/g) || []).length, 6);
  for (const name of ["X", "Facebook", "YouTube", "Instagram", "Threads", "Pinterest"])
    assert.ok(footer.includes(`<span class="footer-social-icon" role="img" aria-label="${name}"`), name);
  assert.doesNotMatch(home,
    /x\.com\/roamreadycv|facebook\.com\/roamreadycv|youtube\.com\/@RoamReadyAI|instagram\.com\/roamready|threads\.com\/@roamready|pinterest\.com\/roamreadycv|"sameAs"/);
  // Footer information kept as-is at Lee's order (20/12/2026).
  for (const text of ['data-home-i18n="contactEmailLabel">Email</span>: ', "contact@roamready.cv",
    'data-home-i18n="contactPhoneLabel">Phone</span>: ', "+1 747 346 8686",
    'data-home-i18n="contactAddressLabel">Address</span>: 4350 NE 5th Terrace, Bay #3, MB-45907, Oakland Park, FL 33334, USA',
    "AI voice concierge for businesses — answers customer calls, makes customer-care calls, and sends WhatsApp summaries.", "© 2026 RoamReady"])
    assert.ok(footer.includes(text), text);
  // Footer badges removed entirely, link and logo (Lee, 25/12/2026):
  // no Product Hunt / RoamReady Launch badge marquee anywhere.
  assert.doesNotMatch(home,
    /footer-badge-marquee|footer-launch-badge|producthunt\.com|launch\.roamready\.cv|product-hunt-badge|Featured on Product Hunt|Featured on RoamReady Launch/);
});

test("homepage routing: / home, /dashboard dashboard, legacy hashes kept", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  const homeJs = await readFile("public/home.js", "utf8");
  const headers = await readFile("public/_headers", "utf8");
  const dash = await readFile("public/dashboard.html", "utf8");
  assert.match(worker, /Response\.redirect\(url\.origin \+ "\/", 302\)/);
  assert.match(worker, /public\/dashboard\.html at \/dashboard/);
  assert.match(homeJs, /\["live", "knowledge", "phone", "billing", "setting", "users", "script"\]/);
  assert.match(homeJs, /location\.replace\("\/dashboard"\)/);
  // Dashboard links back home (header + mobile drawer).
  assert.match(dash, /class="credit-pill" id="header-credit"/);
  assert.match(dash, /class="mobile-menu-item" href="\/"[^>]*><svg class="menu-icon"/);
  // Cache: pages revalidate, home assets 1h + SWR like dashboard assets.
  assert.match(headers, /\/home\.css\n  Cache-Control: public, max-age=31536000, immutable/);
  // Badge strip removed (Lee, 25/12/2026): CSP no longer allows the
  // RoamReady Launch badge image host.
  assert.match(headers, /img-src 'self' data: https:\/\/www\.google-analytics\.com/);
  assert.doesNotMatch(headers, /launch\.roamready\.cv/);
  assert.doesNotMatch(worker, /launch\.roamready\.cv/);
  // Secret-wipe hard guard (18/12/2026): required secrets declared in
  // wrangler.toml and deploy goes through the checking script, so a deploy
  // can never silently ship without the 13 Worker secrets again.
  const wranglerToml = await readFile("worker/wrangler.toml", "utf8");
  assert.match(wranglerToml, /\[secrets\]\nrequired = \[/);
  for (const name of [
    "CREEM_API_KEY", "CREEM_WEBHOOK_SECRET", "CREEM_TEST_API_KEY",
    "CREEM_TEST_WEBHOOK_SECRET", "DIDIT_API_KEY", "LLM_PROXY_SECRET",
    "LOGS_API_TOKEN", "MUSE_INBOX_SECRET", "POLAR_ACCESS_TOKEN",
    "POLAR_WEBHOOK_SECRET", "RESEND_API_KEY", "TWILIO_AUTH_TOKEN",
    "WHATSAPP_WEBHOOK_KEY",
  ]) assert.ok(wranglerToml.includes(`"${name}"`), name);
  const pkg = JSON.parse(await readFile("package.json", "utf8"));
  assert.equal(pkg.scripts.deploy, "bash scripts/deploy-worker.sh");
  const deployScript = await readFile("scripts/deploy-worker.sh", "utf8");
  assert.match(deployScript, /wrangler secret list/);
  assert.match(deployScript, /ABORT: missing Worker secrets/);
  assert.match(headers, /\/dashboard\n  Cache-Control: no-store/);
});

test("homepage: responsive, one stylesheet + home script, no GIS", async () => {
  const home = await readFile("public/index.html", "utf8");
  const css = await readFile("public/home.css", "utf8");
  assert.equal((home.match(/rel="stylesheet"/g) || []).length, 1);
  assert.equal((home.match(/<script/g) || []).length, 5); // early language pick + home.js + JSON-LD + GA4 gtag + analytics.js
  assert.doesNotMatch(home, /accounts\.google\.com\/gsi\/client/);
  assert.match(css, /@media \(max-width:900px\)/);
  assert.match(css, /@media \(max-width:620px\)/);
  assert.match(css, /\.hero\{display:grid;grid-template-columns:1\.05fr \.95fr/);
  assert.match(css, /overflow-x:hidden/);
  // AI-agent console + waveform (mockup approved 20/12/2026); bottom FAQ
  // section added later that evening, full FAQ still lives at /faq.
  assert.doesNotMatch(home, /tech-panel/);
  assert.match(home, /class="home-faq" id="faq"/);
  assert.match(home, /class="agent-wave-bars" aria-hidden="true"/);
  assert.match(css, /\.agent-console\{display:grid/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.agent-wave-bars span\{animation:none\}\}/);
});

test("homepage outbound + WhatsApp copy exists in all 10 languages", async () => {
  const homeJs = await readFile("public/home.js", "utf8");
  const css = await readFile("public/home.css", "utf8");
  for (const key of [
    "pageTitle", "metaDescription", "heroEyebrow", "heroTitle", "heroTitle2",
    "heroLead", "heroTrust", "outboundCall", "whatsappSummaryTitle",
    "whatsappSummaryBody", "cap1t", "cap1p", "cap2t", "cap2p", "cap3t",
    "cap3p", "footerTagline",
  ]) {
    const count = (homeJs.match(new RegExp(`^\\s*${key}:`, "gm")) || []).length;
    assert.equal(count, 10, key);
  }
  assert.ok(homeJs.includes("AI agent trả lời cuộc gọi đến, chủ động gọi chăm sóc khách hàng"));
  assert.ok(homeJs.includes("Đã gửi tóm tắt WhatsApp"));
  assert.match(css, /\.capability-cards\{display:grid;grid-template-columns:repeat\(3,1fr\)/);
  assert.match(css, /@media \(max-width:900px\)\{\s*\.capability-cards\{grid-template-columns:1fr\}/);
});

test("homepage bottom FAQ after price, before footer, CTA kept (20/12/2026)", async () => {
  const home = await readFile("public/index.html", "utf8");
  const homeJs = await readFile("public/home.js", "utf8");
  const css = await readFile("public/home.css", "utf8");
  const price = home.indexOf('class="price-band"');
  const faq = home.indexOf('class="home-faq" id="faq"');
  const footer = home.indexOf("<footer>");
  assert.ok(price > -1 && faq > price && footer > faq);
  assert.equal((home.match(/class="home-faq-item"/g) || []).length, 6);
  assert.equal((home.match(/<details class="home-faq-item" open>/g) || []).length, 1);
  assert.ok(home.indexOf('<details class="home-faq-item" open>') <
    home.indexOf('<details class="home-faq-item">'));
  for (const text of [
    "Frequently asked questions",
    "Everything you need to know before your AI agent starts answering and calling.",
    "Can the AI agent call my customers?",
    "Yes. It can make customer-care, reminder and follow-up calls from your approved contact list.",
    "How do WhatsApp call summaries work?",
    "After each inbound or outbound conversation, RoamReady sends the outcome and next step to your linked WhatsApp.",
    "What does the agent answer from?",
    "Your business documents, website and setup information — not made-up answers.",
    "Which languages and voices are supported?",
    "The agent can speak with callers in multiple languages using the voice you choose.",
    "What happens when a caller asks for a human?",
    "RoamReady can hand the call to your team using your forwarding setup.",
    "How much does it cost?",
    "From $5. Pay per minute. No monthly fee.",
    "View all FAQs →",
  ]) assert.ok(home.includes(text), text);
  // Price band keeps its final CTA button (Lee: "Giữ button cuối nhé").
  const priceBand = home.slice(price, faq);
  assert.match(priceBand, /<strong data-home-i18n="priceTitle">From \$5\.<\/strong> <span data-home-i18n="pricePerMin">Pay per minute\. No monthly fee\.<\/span>/);
  assert.match(priceBand, /<a class="btn primary" href="\/auth\/google\/start" data-home-i18n="heroCtaTry">Start for \$5<\/a>/);
  assert.match(home, /<a class="home-faq-all" href="\/faq" data-home-i18n="bottomFaqViewAll">View all FAQs →<\/a>/);
  assert.match(home, /<a href="#faq" data-home-i18n="navFaq">FAQ<\/a>/);
  assert.ok(home.slice(footer).includes('<a href="/faq" data-home-i18n="faq">FAQ</a>'));
  // Floating call/chat buttons preserved.
  assert.match(home, /id="home-call-btn"/);
  assert.match(home, /id="home-chat-toggle"/);
  // FAQPage schema mirrors the six visible English Q&As exactly once.
  assert.equal((home.match(/"@type": "FAQPage"/g) || []).length, 1);
  const schema = JSON.parse(home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
  const faqPage = schema["@graph"].find((x: any) => x["@type"] === "FAQPage");
  assert.equal(faqPage.mainEntity.length, 6);
  assert.equal(faqPage.mainEntity[5].acceptedAnswer.text,
    "From $5. Pay per minute. No monthly fee.");
  for (const key of [
    "bottomFaqEyebrow", "bottomFaqTitle", "bottomFaqSub",
    "bottomFaq1q", "bottomFaq1a", "bottomFaq2q", "bottomFaq2a",
    "bottomFaq3q", "bottomFaq3a", "bottomFaq4q", "bottomFaq4a",
    "bottomFaq5q", "bottomFaq5a", "bottomFaq6q", "bottomFaq6a",
    "bottomFaqViewAll",
  ]) {
    const count = (homeJs.match(new RegExp(`^\\s*${key}:`, "gm")) || []).length;
    assert.equal(count, 10, key);
  }
  assert.ok(homeJs.includes("Câu hỏi thường gặp"));
  assert.ok(homeJs.includes("AI agent có gọi cho khách hàng của tôi được không?"));
  assert.ok(homeJs.includes("Tóm tắt cuộc gọi WhatsApp hoạt động thế nào?"));
  assert.match(css, /\.home-faq\{width:min\(1000px,100%\)/);
  assert.match(css, /\.home-faq-item\[open\] \.home-faq-toggle::after\{display:none\}/);
  assert.match(home, /home\.css\?v=20261225nobadges1/);
  assert.match(home, /home\.js\?v=20261225nobadges1/);
});

test("public pages: footer social icons kept, social links and badges removed (Lee, 25/12/2026)", async () => {
  for (const page of ["index", "about", "contact", "faq", "privacy", "terms"]) {
    const html = await readFile(`public/${page}.html`, "utf8");
    assert.equal((html.match(/class="footer-social-icon"/g) || []).length, 6, page);
    assert.doesNotMatch(html,
      /footer-social-link|x\.com\/roamreadycv|facebook\.com\/roamreadycv|youtube\.com\/@RoamReadyAI|instagram\.com\/roamready|threads\.com\/@roamready|pinterest\.com\/roamreadycv/,
      page);
    assert.doesNotMatch(html,
      /footer-badge-marquee|footer-launch-badge|producthunt\.com|launch\.roamready\.cv|product-hunt-badge/,
      page);
  }
});
