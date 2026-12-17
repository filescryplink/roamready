"use strict";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  twilioSignature,
  verifyTwilioSignature,
  messageTwiml,
} = require("../lib/whatsapp");

test("twilio whatsapp signature verification", () => {
  const params = { From: "whatsapp:+84976254731", Body: "LINK-AB12" };
  const url = "https://api.roamready.cv/api/whatsapp";
  const sig = twilioSignature("test-auth-token", url, params);
  assert.equal(verifyTwilioSignature("test-auth-token", sig, url, params), true);
  assert.equal(verifyTwilioSignature("wrong-token", sig, url, params), false);
  assert.equal(
    verifyTwilioSignature("test-auth-token", sig, url, { ...params, Body: "LINK-ZZZ9" }),
    false);
  assert.equal(verifyTwilioSignature("", sig, url, params), false);
  assert.equal(verifyTwilioSignature("test-auth-token", "", url, params), false);
});

test("whatsapp reply twiml escapes xml", () => {
  assert.equal(messageTwiml("a <b> & c"),
    "<Response><Message>a &lt;b&gt; &amp; c</Message></Response>");
  assert.equal(messageTwiml(""), "<Response></Response>");
});
