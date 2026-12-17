"use strict";
/**
 * /api/meta-whatsapp — Meta WhatsApp Cloud API webhook for Romy.
 *
 * Meta app dashboard > WhatsApp > Configuration:
 *   Callback URL: https://api.roamready.cv/api/meta-whatsapp
 *   Verify token: value of META_WHATSAPP_VERIFY_TOKEN (Vercel env)
 *   Subscribe to the "messages" webhook field.
 *
 * Env (Vercel Production, values pasted by Lee himself):
 *   META_WHATSAPP_VERIFY_TOKEN  - any random string, same in Meta
 *   META_WHATSAPP_APP_SECRET    - Meta app secret (signature check)
 *   META_WHATSAPP_TOKEN         - permanent access token (send)
 *   META_WHATSAPP_PHONE_NUMBER_ID - sender phone number id
 * Inbound messages are signature-verified, forwarded to the
 * RoamReady Worker (same LINK/commands logic as Twilio), and the
 * Worker's reply is sent back through the Graph API.
 */
const { createRateLimiter } = require("../lib/proxy");
const { verifyMetaSignature, extractMetaMessages } = require("../lib/meta-whatsapp");

const MAX_BODY_BYTES = 64 * 1024;
const WORKER_INBOUND_URL = "https://roamready.cv/api/whatsapp/inbound";
const GRAPH_VERSION = "v21.0";
const rateLimiter = createRateLimiter(120);
const seenIds = new Map(); // message id -> at (Meta retries webhooks)

function send(res, status, body, type = "application/json") {
  res.writeHead(status, {
    "Content-Type": type,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  });
  res.end(body);
}
const sendJson = (res, status, obj) => send(res, status, JSON.stringify(obj));

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("body_too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function sendWhatsAppText(to, text) {
  const token = process.env.META_WHATSAPP_TOKEN || "";
  const phoneId = process.env.META_WHATSAPP_PHONE_NUMBER_ID || "";
  if (!token || !phoneId) return false;
  const res = await fetch(
    `https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { body: String(text).slice(0, 4096) },
      }),
      signal: AbortSignal.timeout(15000),
    },
  ).catch(() => null);
  return Boolean(res && res.ok);
}

module.exports = async (req, res) => {
  const url = new URL(req.url, "https://api.roamready.cv");
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    const expected = process.env.META_WHATSAPP_VERIFY_TOKEN || "";
    if (mode === "subscribe" && expected && token === expected && challenge) {
      return send(res, 200, challenge, "text/plain");
    }
    if (!mode) {
      // Config presence only, never values.
      return sendJson(res, 200, {
        ok: true,
        service: "roamready-meta-whatsapp-webhook",
        verifyConfigured: Boolean(expected),
        appSecretConfigured: Boolean(process.env.META_WHATSAPP_APP_SECRET),
        sendConfigured: Boolean(
          process.env.META_WHATSAPP_TOKEN &&
          process.env.META_WHATSAPP_PHONE_NUMBER_ID),
        proxyConfigured: Boolean(process.env.LLM_PROXY_SECRET),
      });
    }
    return sendJson(res, 403, { ok: false, error: "Verify token mismatch." });
  }
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed." });
  }
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  if (!rateLimiter(ip || "unknown")) {
    return sendJson(res, 429, { ok: false, error: "Too many requests." });
  }
  let raw;
  try {
    raw = await readBody(req);
  } catch {
    return sendJson(res, 413, { ok: false, error: "Body too large." });
  }
  const appSecret = process.env.META_WHATSAPP_APP_SECRET || "";
  if (!appSecret ||
      !verifyMetaSignature(appSecret, raw, req.headers["x-hub-signature-256"])) {
    return sendJson(res, 403, { ok: false, error: "Invalid signature." });
  }
  let payload;
  try {
    payload = JSON.parse(raw.toString("utf8"));
  } catch {
    return sendJson(res, 400, { ok: false, error: "Invalid JSON." });
  }
  // Ack fast; Meta retries on slow/non-200 responses.
  sendJson(res, 200, { ok: true });
  const proxySecret = process.env.LLM_PROXY_SECRET || "";
  for (const msg of extractMetaMessages(payload)) {
    if (msg.id) {
      if (seenIds.has(msg.id)) continue;
      seenIds.set(msg.id, Date.now());
      if (seenIds.size > 500) {
        for (const [id, at] of seenIds) {
          if (Date.now() - at > 3600_000) seenIds.delete(id);
        }
      }
    }
    try {
      const workerRes = await fetch(WORKER_INBOUND_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${proxySecret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: msg.from, body: msg.text, profileName: msg.profileName,
          id: msg.id || "", channel: "meta",
        }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await workerRes.json().catch(() => null);
      if (data && data.ok && data.reply) {
        await sendWhatsAppText(msg.from, data.reply);
      }
    } catch {
      // Already acked; a failed reply is logged by absence, Meta
      // must not retry and duplicate the link redemption.
    }
  }
};
