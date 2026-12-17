"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { verifyMetaSignature, extractMetaMessages } = require("../lib/meta-whatsapp");

test("meta signature verifies and rejects tampering", () => {
  const body = Buffer.from('{"entry":[]}');
  const sig = "sha256=" + crypto.createHmac("sha256", "secret").update(body).digest("hex");
  assert.equal(verifyMetaSignature("secret", body, sig), true);
  assert.equal(verifyMetaSignature("secret", Buffer.from("{}"), sig), false);
  assert.equal(verifyMetaSignature("", body, sig), false);
  assert.equal(verifyMetaSignature("secret", body, ""), false);
});

test("extracts text messages with profile names, skips statuses", () => {
  const msgs = extractMetaMessages({ entry: [{ changes: [{ value: {
    contacts: [{ wa_id: "84976254731", profile: { name: "Lee" } }],
    messages: [
      { from: "84976254731", id: "wamid.1", type: "text", text: { body: "LINK-AB12" } },
      { from: "84976254731", id: "wamid.2", type: "image", image: {} },
    ],
    statuses: [{ id: "wamid.0", status: "delivered" }],
  } }] }] });
  assert.deepEqual(msgs, [{
    from: "84976254731", text: "LINK-AB12", profileName: "Lee", id: "wamid.1",
  }]);
});
