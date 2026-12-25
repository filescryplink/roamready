"use strict";
/**
 * POST /api/whatsapp — Twilio WhatsApp webhook for Romy Copilot.
 *
 * Configure this URL (https://api.roamready.cv/api/whatsapp) as the
 * "When a message comes in" webhook of the Twilio WhatsApp Sandbox
 * (later: the production WhatsApp sender). The Twilio signature is
 * verified with TWILIO_AUTH_TOKEN from this project's env, then the
 * message is forwarded to the RoamReady Worker, whose reply is
 * returned as TwiML so Romy answers in the same WhatsApp thread.
 * GET reports config presence only, never values.
 */
const { createRateLimiter } = require("../lib/proxy");
const { verifyTwilioSignature, messageTwiml } = require("../lib/whatsapp");

const MAX_BODY_BYTES = 16 * 1024;
const WORKER_INBOUND_URL = "https://roamready.cv/api/whatsapp/inbound";
const rateLimiter = createRateLimiter(60);

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json", ...SECURITY_HEADERS });
  res.end(JSON.stringify(obj));
}

function sendTwiml(res, reply) {
  res.writeHead(200, {
    "Content-Type": "text/xml; charset=utf-8",
    ...SECURITY_HEADERS,
  });
  res.end(messageTwiml(reply));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Body too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

module.exports = async function handler(req, res) {
  if (req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      service: "roamready-whatsapp-webhook",
      twilioConfigured: Boolean(process.env.TWILIO_AUTH_TOKEN),
      proxyConfigured: Boolean(process.env.LLM_PROXY_SECRET),
    });
  }
  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed" });
  }
  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    (req.socket && req.socket.remoteAddress) ||
    "unknown";
  if (!rateLimiter.tryAcquire(ip)) {
    return sendJson(res, 429, { error: "Rate limit exceeded" });
  }
  const authToken = process.env.TWILIO_AUTH_TOKEN || "";
  const proxySecret = process.env.LLM_PROXY_SECRET || "";
  if (!authToken || !proxySecret) {
    return sendJson(res, 503, { error: "Webhook not configured" });
  }
  let raw;
  try {
    raw = await readBody(req);
  } catch (err) {
    return sendJson(res, err.status || 400, { error: "Invalid body" });
  }
  const params = Object.fromEntries(new URLSearchParams(raw));
  const host = req.headers.host || "api.roamready.cv";
  const candidateUrls = [
    `https://${host}/api/whatsapp`,
    "https://api.roamready.cv/api/whatsapp",
    "https://roamready-llm-proxy.vercel.app/api/whatsapp",
  ];
  const signature = req.headers["x-twilio-signature"] || "";
  const verified = [...new Set(candidateUrls)].some((url) =>
    verifyTwilioSignature(authToken, signature, url, params));
  if (!verified) {
    return sendJson(res, 403, { error: "Invalid Twilio signature" });
  }
  try {
    const upstream = await fetch(WORKER_INBOUND_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${proxySecret}`,
      },
      body: JSON.stringify({
        from: params.From || "",
        to: params.To || "",
        body: params.Body || "",
        profileName: params.ProfileName || "",
        id: params.MessageSid || "",
        channel: "twilio",
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await upstream.json().catch(() => ({}));
    if (upstream.ok && typeof data.reply === "string") {
      return sendTwiml(res, data.reply);
    }
    return sendTwiml(res, "Romy is unavailable right now. Please try again in a minute.");
  } catch {
    return sendTwiml(res, "Romy is unavailable right now. Please try again in a minute.");
  }
};
