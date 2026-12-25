import assert from "node:assert/strict";
import test from "node:test";
import { detectWhatsAppLang, whatsappReplies } from "../src/whatsapp-lang.js";

test("whatsapp language detection", () => {
  assert.equal(detectWhatsAppLang("số dư của tôi bao nhiêu"), "vi");
  assert.equal(detectWhatsAppLang("kiem tra cuoc goi live"), "vi");
  assert.equal(detectWhatsAppLang("what is my balance"), "en");
  assert.equal(detectWhatsAppLang("こんにちは"), "ja");
  assert.equal(detectWhatsAppLang("안녕하세요"), "ko");
  assert.equal(detectWhatsAppLang("hola, quiero ver mi saldo"), "es");
  assert.equal(detectWhatsAppLang("LINK-AB12"), "");
  // Pricing/terms questions detect the customer's language too.
  assert.equal(detectWhatsAppLang("gia bao nhieu, dieu khoan sao"), "vi");
  assert.equal(detectWhatsAppLang("how much is the price"), "en");
  assert.equal(detectWhatsAppLang("¿cuánto cuesta?"), "es");
  assert.equal(detectWhatsAppLang("combien coûte le prix"), "fr");
  assert.equal(detectWhatsAppLang("wie viel kostet das"), "de");
  assert.equal(detectWhatsAppLang("quanto custa"), "pt");
  assert.match(whatsappReplies("vi").balance("3,599"), /Số dư/);
  assert.match(whatsappReplies("en").balance("3,599"), /balance is 3,599/);
});
