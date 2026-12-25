import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseWhatsAppIntent,
  intentToCommand,
} from "../src/whatsapp-intent.js";

test("parses set_threshold with value", () => {
  assert.deepEqual(
    parseWhatsAppIntent('{"action":"set_threshold","value":200}'),
    { action: "set_threshold", value: 200 });
});

test("parses JSON wrapped in prose/markdown", () => {
  assert.deepEqual(
    parseWhatsAppIntent('```json\n{"action":"history","value":null}\n```'),
    { action: "history", value: null });
});

test("set_threshold without a number becomes get_threshold", () => {
  assert.deepEqual(
    parseWhatsAppIntent('{"action":"set_threshold","value":null}'),
    { action: "get_threshold", value: null });
});

test("rejects unknown actions and garbage", () => {
  assert.equal(parseWhatsAppIntent('{"action":"delete_account"}'), null);
  assert.equal(parseWhatsAppIntent("no json here"), null);
});

test("maps intents to canonical commands, chat stays free-form", () => {
  assert.equal(
    intentToCommand({ action: "set_threshold", value: 500 }), "ngưỡng 500");
  assert.equal(intentToCommand({ action: "summary", value: null }), "tóm tắt");
  assert.equal(intentToCommand({ action: "chat", value: null }), null);
});
