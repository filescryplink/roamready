"use strict";
/**
 * Twilio WhatsApp webhook helpers for Romy Copilot linking.
 *
 * Twilio signs every webhook with HMAC-SHA1 over the exact URL plus
 * the sorted form parameters, keyed by the account Auth Token. The
 * token lives only in this Vercel project's env (TWILIO_AUTH_TOKEN);
 * after verification the message is forwarded to the RoamReady
 * Worker with the shared LLM_PROXY_SECRET. No WhatsApp-specific
 * secret exists.
 */
const crypto = require("node:crypto");

function twilioSignature(authToken, url, params) {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + params[key], url);
  return crypto.createHmac("sha1", authToken).update(data).digest("base64");
}

function verifyTwilioSignature(authToken, signature, url, params) {
  if (!authToken || !signature) return false;
  const expected = twilioSignature(authToken, url, params);
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function escapeXml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function messageTwiml(reply) {
  const text = String(reply || "").slice(0, 1500);
  if (!text) return "<Response></Response>";
  return `<Response><Message>${escapeXml(text)}</Message></Response>`;
}

module.exports = { twilioSignature, verifyTwilioSignature, messageTwiml, escapeXml };
