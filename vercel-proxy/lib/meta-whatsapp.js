"use strict";
/** Meta WhatsApp Cloud API helpers: signature + payload parsing. */
const crypto = require("node:crypto");

function verifyMetaSignature(appSecret, rawBody, header) {
  if (!appSecret || !header || typeof header !== "string") return false;
  const expected = "sha256=" + crypto
    .createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(header.trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Extract inbound text messages: [{ from, text, profileName, id }]. */
function extractMetaMessages(payload) {
  const out = [];
  const entries = Array.isArray(payload && payload.entry) ? payload.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change.value || {};
      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      const nameByWaId = new Map(contacts.map((c) => [
        c.wa_id, (c.profile && c.profile.name) || "",
      ]));
      const messages = Array.isArray(value.messages) ? value.messages : [];
      for (const m of messages) {
        if (!m || typeof m.from !== "string") continue;
        const text = m.type === "text" && m.text ? String(m.text.body || "")
          : m.type === "button" && m.button ? String(m.button.text || "")
          : m.type === "interactive" && m.interactive &&
              m.interactive.button_reply
            ? String(m.interactive.button_reply.title || "")
            : "";
        if (!text.trim()) continue;
        out.push({
          from: m.from,
          text: text.slice(0, 1000),
          profileName: nameByWaId.get(m.from) || "",
          id: String(m.id || ""),
        });
      }
    }
  }
  return out;
}

module.exports = { verifyMetaSignature, extractMetaMessages };
