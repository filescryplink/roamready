import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTwilioLanguages } from "../src/languages.js";

test("twilio language parser keeps built-ins and adds new codes", () => {
  const codes = parseTwilioLanguages(
    "<td>vi-VN</td><td>ar-EG</td><td>en-US</td> not-a-code xx");
  assert.ok(codes.includes("ar-EG"));
  assert.ok(codes.includes("th-TH"));
  assert.equal(new Set(codes).size, codes.length);
});
