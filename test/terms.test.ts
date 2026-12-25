import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const terms = readFileSync("public/terms.html", "utf8");
const appJs = readFileSync("public/app.js", "utf8");
const sitemap = readFileSync("public/sitemap.xml", "utf8");
const home = readFileSync("public/index.html", "utf8");

test("terms: updated date and prohibited-use coverage", () => {
  assert.match(terms, /Last updated: December 20, 2026/);
  assert.match(terms, /Acceptable use and prohibited use/);
  // No breaking the law in any applicable country, across all channels.
  assert.match(terms, /violates the laws or regulations of any country/);
  assert.match(terms, /outbound calling, SMS or WhatsApp/);
  for (const phrase of [
    /fraud, scams, impersonation/,
    /spam, unsolicited bulk calling or messaging, harassment, threats/,
    /infringing privacy or data-protection rights/,
    /gambling, drugs, weapons or deceptive financial/,
    /money laundering/,
    /evading identity verification \(KYC\) or usage limits/,
    /register accounts in bulk or to abuse one-time passcodes \(OTP\)/,
  ]) assert.match(terms, phrase);
});

test("terms: political activity is prohibited", () => {
  assert.match(terms, /political activity of any kind/);
  assert.match(terms, /election or candidate campaigning/);
  assert.match(terms, /political advocacy or propaganda/);
  assert.match(terms, /election interference or influencing, lobbying/);
  assert.match(terms,
    /impersonating a government body, public official, political party/);
});

test("terms: user responsibilities for consent and calling law", () => {
  assert.match(terms, /Your responsibilities/);
  assert.match(terms, /every consent and lawful basis/);
  assert.match(terms, /do-not-call rules, permitted calling hours/);
  assert.match(terms, /recording or transcribing calls/);
  assert.match(terms, /tax, licensing and other regulatory requirements/);
});

test("terms: suspension and number revocation without prior notice", () => {
  assert.match(terms, /Suspension and number revocation/);
  assert.match(terms, /without prior notice<\/strong>/);
  assert.match(terms, /revoke or release any phone number/);
  assert.match(terms, /not your permanent property/);
  assert.match(terms, /may not be recoverable/);
  assert.match(terms, /policies of Twilio, Meta or an underlying carrier/);
  assert.match(terms, /identity verification \(KYC\) is inaccurate/);
  assert.match(terms, /amounts you owe are unpaid/);
});

test("terms: no refund when revoked for breach, with fault distinction", () => {
  assert.match(terms, /No refund if revoked for breach/);
  assert.match(terms, /not entitled to any refund of money or credits/);
  assert.match(terms, /remaining rental term, fees already paid/);
  assert.match(terms, /credits already used or purchased/);
  assert.match(terms, /fraud, spam, abuse or political activity/);
  assert.match(terms, /identity verification that cannot be verified/);
  assert.match(terms, /to the extent permitted by applicable law/);
  assert.match(terms, /does not remove payment obligations/);
  // RoamReady-fault service failures are not swept into the no-refund rule.
  assert.match(terms, /solely RoamReady's fault and not caused by your breach/);
});

test("terms: footer and sitemap link to /terms", () => {
  assert.match(terms, /href="\/terms">Terms<\/a>/);
  assert.match(home, /href="\/terms"/);
  assert.match(sitemap,
    /<loc>https:\/\/roamready\.cv\/terms<\/loc><lastmod>2026-12-20<\/lastmod>/);
});

test("buy confirmation: terms acceptance note with /terms link (EN + VI)", () => {
  assert.match(appJs,
    /"buyTermsNote": "By buying\/renting this number you accept the \{terms\}\. RoamReady may revoke the number without prior notice if the terms are violated\. No refund if revoked for breach\."/);
  assert.match(appJs, /"buyTermsLink": "Terms"/);
  assert.match(appJs,
    /"buyTermsNote": "Mua\/thuê số này đồng nghĩa anh chấp nhận \{terms\}\. RoamReady có thể thu hồi số mà không cần báo trước nếu vi phạm điều khoản\. Không hoàn tiền\/credits khi thu hồi do vi phạm\."/);
  assert.match(appJs, /"buyTermsLink": "Điều khoản"/);
  // The note is built as DOM with a real link, inside the buy box.
  assert.match(appJs, /termsLink\.href = "\/terms";/);
  assert.match(appJs, /termsLink\.target = "_blank";/);
  assert.match(appJs,
    /confirmBox\.append\(confirmText, termWrap, termsNote, confirmBtn, cancelBtn\);/);
});

test("terms: RoamReady may change service, prices, limits and providers prospectively", () => {
  assert.match(terms, /add, change, limit, suspend or discontinue any feature/);
  assert.match(terms, /change prices, credit rates, usage or rate limits, providers, carriers/);
  assert.match(terms, /number of phone numbers available to an account/);
  assert.match(terms, /only to future purchases, usage and renewals/);
  assert.match(terms, /does not retrospectively change amounts already paid/);
});

test("terms: as-is service with no availability, AI or business-result guarantee", () => {
  assert.match(terms, /“as is” and “as available”/);
  assert.match(terms, /does not guarantee uninterrupted, secure or error-free service/);
  assert.match(terms, /phone number will remain available or be retained/);
  assert.match(terms, /call or message will connect, be delivered or be answered/);
  assert.match(terms, /AI answers, transcripts or summaries will be accurate/);
  assert.match(terms, /produce revenue, customers or any other business result/);
  assert.match(terms, /not your lawyer, tax adviser, medical adviser, financial adviser/);
});

test("terms: liability cap and third-party/force-majeure exclusion", () => {
  assert.match(terms, /Limitation of liability/);
  assert.match(terms, /lost revenue, profit, customers, business, goodwill, reputation or data/);
  assert.match(terms, /total aggregate liability/);
  assert.match(terms, /three months immediately before the event/);
  assert.match(terms, /USD 100/);
  assert.match(terms, /lower of/);
  assert.match(terms, /Twilio, Meta, carriers, AI or language-model providers/);
  assert.match(terms, /events beyond RoamReady's reasonable control/);
  assert.match(terms, /number reclamation/);
  assert.match(terms, /liability that cannot lawfully be excluded or limited/);
});

test("terms: user indemnifies RoamReady", () => {
  assert.match(terms, /<h2>Indemnity<\/h2>/);
  assert.match(terms, /defend, indemnify and hold harmless RoamReady/);
  assert.match(terms, /fines, penalties/);
  assert.match(terms, /reasonable legal costs/);
  assert.match(terms, /contact lists or lack of consent/);
  assert.match(terms, /disputes between you and your customers/);
});

test("terms: investigation, KYC, records and immediate-effect decisions", () => {
  assert.match(terms, /may investigate suspected misuse/);
  assert.match(terms, /request additional information or identity verification \(KYC\)/);
  assert.match(terms, /retain account, usage, billing and communications records and logs/);
  assert.match(terms, /cooperate with, providers, carriers, payment processors, regulators/);
  assert.match(terms, /takes effect immediately/);
  assert.match(terms, /does not automatically restore the service/);
});

test("terms: credits are service units and chargebacks can be reversed", () => {
  assert.match(terms, /Credits are a unit for using RoamReady services only/);
  assert.match(terms, /not a bank deposit, stored monetary value, cash equivalent/);
  assert.match(terms, /cannot be withdrawn, redeemed for cash or transferred outside the service/);
  assert.match(terms, /granted in error, obtained fraudulently/);
  assert.match(terms, /fraudulent, reversed or charged back/);
  assert.match(terms, /revoke credits and phone numbers/);
  assert.doesNotMatch(terms, /credits expire|credit expiry|credits will expire/i);
});

test("terms: IP, feedback, assignment and general provisions", () => {
  assert.match(terms, /RoamReady and its licensors own the service/);
  assert.match(terms, /limited, revocable, non-transferable right/);
  assert.match(terms, /feedback or suggestions, RoamReady may use them freely/);
  assert.match(terms, /assign or transfer these terms/);
  assert.match(terms, /successor, acquirer or affiliated entity/);
  assert.match(terms, /without RoamReady's prior written consent/);
  assert.match(terms, /continuing to use RoamReady after an update is posted means you accept/);
  assert.match(terms, /remaining provisions continue in effect/);
  assert.match(terms, /failure or delay in enforcing any provision is not a waiver/);
  assert.match(terms, /entire agreement between you and RoamReady/);
  assert.match(terms, /payment obligations, no-refund rules, intellectual property, indemnity, limitation of liability/);
});
