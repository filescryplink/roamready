import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  emptyWhatsAppLinkStore,
  extractLinkCode,
  maskPhone,
  mintLinkCode,
  normalizePhone,
  parseWhatsAppLinkStore,
  redeemLinkCode,
  subForPhone,
  waMeUrl,
} from "../src/whatsapp-link";

test("whatsapp link: mint, redeem once, move number, expiry", () => {
  const store = emptyWhatsAppLinkStore();
  const now = 1_700_000_000_000;
  const { code, expiresAt } = mintLinkCode(store, "user-a", now, () => 0);
  assert.match(code, /^LINK-[A-Z0-9]{8}$/);
  assert.equal(expiresAt, now + 10 * 60 * 1000);
  // A second mint replaces the first pending code.
  const again = mintLinkCode(store, "user-a", now, () => 0.5);
  assert.equal(store.codes[code], undefined);
  assert.ok(store.codes[again.code]);
  // Redeem from a Twilio-style From value.
  const ok = redeemLinkCode(store, again.code, "whatsapp:+84 976 254 731", now + 1000);
  assert.deepEqual(ok, { ok: true, sub: "user-a", phone: "84976254731" });
  assert.equal(subForPhone(store, "+84976254731"), "user-a");
  // Single use.
  assert.equal(redeemLinkCode(store, again.code, "+84976254731", now).ok, false);
  // Relinking the same number to another account moves it.
  const other = mintLinkCode(store, "user-b", now, () => 0.9);
  assert.equal(redeemLinkCode(store, other.code, "+84976254731", now).ok, true);
  assert.equal(store.bySub["user-a"], undefined);
  assert.equal(subForPhone(store, "84976254731"), "user-b");
  // Expired codes are consumed and refused.
  const stale = mintLinkCode(store, "user-c", now, () => 0.2);
  const expired = redeemLinkCode(store, stale.code, "+14155550123", now + 11 * 60 * 1000);
  assert.deepEqual(expired, { ok: false, reason: "expired_code" });
  assert.equal(store.codes[stale.code], undefined);
});

test("whatsapp link: parsing, masking, wa.me url", () => {
  assert.equal(extractLinkCode("  link-ab12cd34 please"), "LINK-AB12CD34");
  assert.equal(extractLinkCode("hello"), "");
  assert.equal(normalizePhone("whatsapp:+1 (415) 523-8886"), "14155238886");
  assert.equal(normalizePhone("nope"), "");
  assert.equal(maskPhone("84976254731"), "+84 ••• ••• 731");
  assert.equal(waMeUrl("14155238886", "LINK-AB12"),
    "https://wa.me/14155238886?text=LINK-AB12");
  const parsed = parseWhatsAppLinkStore({
    bySub: { a: { phone: "+84 976 254 731", linkedAt: 5 }, bad: { phone: "x" } },
    codes: { "LINK-AB12": { sub: "a", expiresAt: 9 }, junk: { sub: 1 } },
  });
  assert.equal(parsed.bySub.a.phone, "84976254731");
  assert.equal(parsed.bySub.bad, undefined);
  assert.ok(parsed.codes["LINK-AB12"]);
  assert.equal(parsed.codes.junk, undefined);
});

test("romy copilot popup: logo bottom-right, signed-in only, QR flow", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(html, /id="romy-fab"/);
  assert.match(html, /id="romy-panel"[^>]*hidden/);
  assert.match(css, /body:not\(\.authed\) #romy-fab/);
  assert.match(css, /#romy-fab\{position:fixed;right:20px;bottom:20px/);
  assert.match(js, /\/api\/whatsapp\/link-code/);
  assert.match(js, /\/api\/whatsapp\/state/);
  assert.match(worker, /\/api\/whatsapp\/inbound/);
  assert.match(worker, /timingSafeEqual\(token, expected\)/);
});

test("ai setup: draft endpoint + popup form wiring", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  const js = await readFile("public/app.js", "utf8");
  assert.match(worker, /\/api\/ai-setup\/draft/);
  assert.match(worker, /Never invent an address, phone number/);
  assert.match(js, /renderAiSetup/);
  assert.match(js, /\/api\/ai-setup\/draft/);
  assert.match(js, /\/api\/knowledge\/profile/);
});
