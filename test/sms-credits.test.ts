import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SMS_CREDITS_INBOUND_PER_SEGMENT,
  SMS_CREDITS_OUTBOUND_PER_SEGMENT,
  SMS_OUTBOUND_CREDITS_BY_COUNTRY,
  SMS_OUTBOUND_DEFAULT_CREDITS_PER_SEGMENT,
  chargeSms,
  countSmsSegments,
  destinationCountryFromE164,
  refundSms,
  smsCreditsFor,
  smsOutboundCreditsPerSegment,
  type BillingAccount,
} from "../src/billing";

test("sms: rates are 2 inbound / 3 outbound credits per segment", () => {
  assert.equal(SMS_CREDITS_INBOUND_PER_SEGMENT, 2);
  assert.equal(SMS_CREDITS_OUTBOUND_PER_SEGMENT, 3);
  assert.equal(smsCreditsFor("in", 1), 2);
  assert.equal(smsCreditsFor("out", 1), 3);
  assert.equal(smsCreditsFor("in", 3), 6);
  assert.equal(smsCreditsFor("out", "hello"), 3);
});

test("sms: GSM-7 segment boundaries 160/161/306/307", () => {
  assert.equal(countSmsSegments(""), 1);
  assert.equal(countSmsSegments("a".repeat(160)), 1);
  assert.equal(countSmsSegments("a".repeat(161)), 2);
  assert.equal(countSmsSegments("a".repeat(306)), 2);
  assert.equal(countSmsSegments("a".repeat(307)), 3);
});

test("sms: GSM-7 extension chars count 2 septets", () => {
  for (const ch of ["^", "{", "}", "\\", "[", "~", "]", "|", "€", "\f"]) {
    assert.equal(countSmsSegments(ch.repeat(80)), 1, ch);
    assert.equal(countSmsSegments(ch.repeat(81)), 2, ch);
  }
  // 158 basic + 1 extension = 160 septets; one more basic overflows.
  assert.equal(countSmsSegments("a".repeat(158) + "€"), 1);
  assert.equal(countSmsSegments("a".repeat(159) + "€"), 2);
});

test("sms: Vietnamese accents force UCS-2 70/71/134/135", () => {
  assert.equal(countSmsSegments("ă".repeat(70)), 1);
  assert.equal(countSmsSegments("ă".repeat(71)), 2);
  assert.equal(countSmsSegments("ă".repeat(134)), 2);
  assert.equal(countSmsSegments("ă".repeat(135)), 3);
  // One accented char in otherwise GSM text switches encoding.
  assert.equal(countSmsSegments("a".repeat(69) + "ă"), 1);
  assert.equal(countSmsSegments("a".repeat(70) + "ă"), 2);
});

test("sms: emoji count as UTF-16 surrogate pairs", () => {
  assert.equal(countSmsSegments("😀".repeat(35)), 1); // 70 units
  assert.equal(countSmsSegments("😀".repeat(36)), 2); // 72 units
  assert.equal(countSmsSegments("😀".repeat(67)), 2); // 134 units
  assert.equal(countSmsSegments("😀".repeat(68)), 3); // 136 units
});

test("sms: chargeSms idempotent per MessageSid, never negative", () => {
  const account: BillingAccount = { balance: 10, entries: [] };
  const first = chargeSms(account, {
    messageSid: "SM1", direction: "in", segments: 2,
    phoneNumber: "+16282659495", at: 1000,
  });
  assert.equal(first.charged, 4);
  assert.equal(first.balance, 6);
  assert.equal(account.entries[0].id, "sms:SM1");
  assert.equal(account.entries[0].kind, "usage");
  assert.equal(account.entries[0].packId, "sms-in");
  assert.equal(account.entries[0].note, "+16282659495 · 2 seg");
  const retry = chargeSms(account, {
    messageSid: "SM1", direction: "in", segments: 2,
    phoneNumber: "+16282659495", at: 2000,
  });
  assert.equal(retry.charged, 0);
  assert.equal(retry.balance, 6);
  // Due exceeds balance: charge only what is there.
  const poor: BillingAccount = { balance: 5, entries: [] };
  const partial = chargeSms(poor, {
    messageSid: "out:1", direction: "out", segments: 3,
    phoneNumber: "+16282659495",
  });
  assert.equal(partial.charged, 5);
  assert.equal(partial.balance, 0);
  assert.equal(poor.entries[0].packId, "sms-out");
});

test("sms: refundSms restores credits once", () => {
  const account: BillingAccount = { balance: 100, entries: [] };
  chargeSms(account, {
    messageSid: "out:abc", direction: "out", segments: 2,
    phoneNumber: "+16282659495",
  });
  assert.equal(account.balance, 94);
  const refund = refundSms(account, 6, {
    messageSid: "out:abc", phoneNumber: "+16282659495",
  });
  assert.equal(refund.refunded, 6);
  assert.equal(refund.balance, 100);
  assert.equal(account.entries[0].kind, "refund");
  const again = refundSms(account, 6, {
    messageSid: "out:abc", phoneNumber: "+16282659495",
  });
  assert.equal(again.refunded, 0);
  assert.equal(again.balance, 100);
});

test("sms: destination country from E.164, longest prefix first", () => {
  assert.equal(destinationCountryFromE164("+14155550123"), "US");
  assert.equal(destinationCountryFromE164("+442071234567"), "GB");
  assert.equal(destinationCountryFromE164("+84912345678"), "VN");
  assert.equal(destinationCountryFromE164("+971501234567"), "AE");
  assert.equal(destinationCountryFromE164("+4915123456789"), "DE");
  assert.equal(destinationCountryFromE164("+819012345678"), "JP");
  assert.equal(destinationCountryFromE164("+2348012345678"), "NG");
  // +97 alone is not a country; unknown codes resolve to null.
  assert.equal(destinationCountryFromE164("+9791234567"), null);
  assert.equal(destinationCountryFromE164("+9991234567"), null);
  assert.equal(destinationCountryFromE164(""), null);
  assert.equal(destinationCountryFromE164(null), null);
});

test("sms: outbound credits per segment by destination country", () => {
  assert.deepEqual(SMS_OUTBOUND_CREDITS_BY_COUNTRY, {
    US: 3, CA: 3, GB: 12, DE: 23, AU: 11, FR: 16, IN: 17, BR: 12,
    SG: 12, VN: 58, AE: 24, PK: 95, NG: 78,
  });
  assert.equal(SMS_OUTBOUND_DEFAULT_CREDITS_PER_SEGMENT, 16);
  assert.equal(smsOutboundCreditsPerSegment("+14155550123"), 3);
  assert.equal(smsOutboundCreditsPerSegment("+442071234567"), 12);
  assert.equal(smsOutboundCreditsPerSegment("+4915123456789"), 23);
  assert.equal(smsOutboundCreditsPerSegment("+84912345678"), 58);
  assert.equal(smsOutboundCreditsPerSegment("+971501234567"), 24);
  assert.equal(smsOutboundCreditsPerSegment("+923001234567"), 95);
  // Known country without a table rate, and unknown code: default.
  assert.equal(smsOutboundCreditsPerSegment("+819012345678"), 16);
  assert.equal(smsOutboundCreditsPerSegment("+9791234567"), 16);
  // No destination: base US/CA rate (backward compatible).
  assert.equal(smsOutboundCreditsPerSegment(), 3);
  assert.equal(smsOutboundCreditsPerSegment(null), 3);
});

test("sms: smsCreditsFor outbound uses destination, inbound flat", () => {
  assert.equal(smsCreditsFor("out", 2, "+84912345678"), 116);
  assert.equal(smsCreditsFor("out", 2, "+14155550123"), 6);
  assert.equal(smsCreditsFor("out", "hello", "+442071234567"), 12);
  assert.equal(smsCreditsFor("in", 2, "+84912345678"), 4);
  assert.equal(smsCreditsFor("in", 2, "+14155550123"), 4);
});

test("sms: chargeSms outbound charges destination rate", () => {
  const account: BillingAccount = { balance: 200, entries: [] };
  const charged = chargeSms(account, {
    messageSid: "out:vn1", direction: "out", segments: 2,
    phoneNumber: "+16282659495", destination: "+84912345678", at: 3000,
  });
  assert.equal(charged.charged, 116);
  assert.equal(account.balance, 84);
  assert.equal(account.entries[0].packId, "sms-out");
  assert.equal(account.entries[0].note, "+16282659495 · 2 seg · VN");
});
