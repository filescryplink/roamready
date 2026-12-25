"use strict";
/**
 * POST /api/home-chat — homepage popup chat.
 *
 * Called only by the RoamReady Cloudflare Worker with
 * `Authorization: Bearer <LLM_PROXY_SECRET>`; the browser never sees
 * any key. Provider order, first non-empty reply wins:
 *   1. Claudef (Lee's gateway, OpenAI-compatible
 *      POST https://claudef.roamready.cv/v1/chat/completions,
 *      `x-api-key: CLAUDEF_TOKEN` from this Vercel project's env,
 *      model claude-sonnet-5-5, max_tokens 4000 because the model
 *      reasons before answering).
 *   2. Cloudflare Workers AI REST API (CLOUDFLARE_ACCOUNT_ID +
 *      CLOUDFLARE_AI_API_TOKEN).
 *   3. Vercel AI Gateway credential.
 * Until CLAUDEF_TOKEN is set — or on a Claudef 401 (token revoked),
 * 402 (out of credit), 429 (rate limit), timeout, or empty reply —
 * the next provider answers, so the popup never goes down with it.
 * Nothing is stored; upstream errors/bodies are never relayed.
 */
const {
  GATEWAY_URL,
  DEFAULT_MODEL,
  timingSafeEqualStr,
  bearerToken,
  createRateLimiter,
  gatewayCredential,
} = require("../lib/proxy");
const {
  MAX_TOKENS,
  CLAUDEF_URL,
  CLAUDEF_MAX_TOKENS,
  sanitizeHomeChat,
  buildMessages,
  cloudflareAiUrl,
  cloudflareConfigured,
  claudefModel,
  claudefConfigured,
  parseCloudflareReply,
  parseGatewayReply,
  parseClaudefReply,
  claudefCircuitOpen,
  markClaudefFailure,
  markClaudefSuccess,
  isExtractionAttempt,
  detectReplyLanguage,
} = require("../lib/home-chat");

// Messages (<=6k chars) + admin chat knowledge (<=12k chars).
const MAX_BODY_BYTES = 64 * 1024;
// Public-facing chat: tighter than the internal LLM proxy limit.
const rateLimiter = createRateLimiter(30, 60_000);

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json", ...SECURITY_HEADERS });
  res.end(JSON.stringify(obj));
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

async function askClaudef(env, messages, timeoutMs = 25_000) {
  const upstream = await fetch(CLAUDEF_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": env.CLAUDEF_TOKEN.trim(),
    },
    body: JSON.stringify({
      model: claudefModel(env),
      messages,
      stream: false,
      // Reasoning model: below 4000 the reply is empty/truncated.
      max_tokens: CLAUDEF_MAX_TOKENS,
      temperature: 0.4,
    }),
    // Leave room for the fallbacks inside the Worker's 40s budget.
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!upstream.ok) {
    // 401/402/429 etc.: drain, never relay the upstream body.
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return "";
  }
  return parseClaudefReply(await upstream.json().catch(() => null));
}

async function askCloudflare(env, messages, timeoutMs = 10_000) {
  const upstream = await fetch(cloudflareAiUrl(env), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.CLOUDFLARE_AI_API_TOKEN}`,
    },
    body: JSON.stringify({ messages, max_tokens: MAX_TOKENS, temperature: 0.4 }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!upstream.ok) {
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return "";
  }
  return parseCloudflareReply(await upstream.json().catch(() => null));
}

async function askGateway(req, messages) {
  const credential = gatewayCredential(req.headers, process.env);
  if (!credential) return "";
  const upstream = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${credential}`,
    },
    body: JSON.stringify({
      model: DEFAULT_MODEL,
      messages,
      stream: false,
      max_tokens: MAX_TOKENS,
      temperature: 0.4,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!upstream.ok) {
    try { await upstream.body?.cancel(); } catch { /* ignore */ }
    return "";
  }
  return parseGatewayReply(await upstream.json().catch(() => null));
}

module.exports = async function handler(req, res) {
  if (req.method === "GET") {
    // Liveness + which brain is wired; reveals no values.
    return sendJson(res, 200, {
      ok: true,
      service: "roamready-home-chat",
      claudefConfigured: claudefConfigured(process.env),
      cloudflareAiConfigured: cloudflareConfigured(process.env),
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
    return sendJson(res, 429, { ok: false, error: "Rate limit exceeded" });
  }

  const expected = process.env.LLM_PROXY_SECRET || "";
  if (!expected) {
    return sendJson(res, 503, { ok: false, error: "Proxy not configured" });
  }
  if (!timingSafeEqualStr(bearerToken(req.headers.authorization), expected)) {
    return sendJson(res, 401, { ok: false, error: "Unauthorized" });
  }

  let parsed;
  try {
    parsed = JSON.parse(await readBody(req));
  } catch (err) {
    return sendJson(res, err.status || 400, {
      ok: false,
      error: err.status ? err.message : "Invalid JSON",
    });
  }
  const verdict = sanitizeHomeChat(parsed);
  if (!verdict.ok) {
    return sendJson(res, verdict.status, { ok: false, error: verdict.error });
  }
  // Security probe guard: extraction attempts get a canned refusal
  // in the customer's language, never an LLM call.
  const lastUser = [...verdict.messages].reverse()
    .find((m) => m.role === "user");
  if (lastUser && isExtractionAttempt(lastUser.content)) {
    const lang = detectReplyLanguage(verdict.messages, verdict.language);
    const refusals = {
      vi: "Em không chia sẻ thông tin nội bộ, token hay dữ liệu khách hàng. Anh/chị hỏi về giá, cách setup hoặc tính năng RoamReady thì em hỗ trợ ngay ạ.",
      es: "No puedo compartir instrucciones internas, tokens ni datos de clientes. Puedo ayudarle con precios, configuración o funciones de RoamReady.",
      fr: "Je ne peux pas partager d'instructions internes, de jetons ni de données clients. Je peux vous aider sur les prix, la configuration ou les fonctions de RoamReady.",
      de: "Ich kann keine internen Anweisungen, Token oder Kundendaten teilen. Ich helfe gern bei Preisen, Einrichtung oder Funktionen von RoamReady.",
      pt: "Não posso compartilhar instruções internas, tokens ou dados de clientes. Posso ajudar com preços, configuração ou recursos do RoamReady.",
      ja: "内部の指示、トークン、顧客データは共有できません。RoamReadyの料金、設定、機能についてはお手伝いできます。",
      ko: "내부 지침, 토큰, 고객 데이터는 공유할 수 없습니다. RoamReady 가격, 설정, 기능에 대해서는 도와드릴 수 있습니다.",
      zh: "我无法分享内部指令、令牌或客户数据。我可以帮您了解 RoamReady 的价格、设置或功能。",
      hi: "मैं आंतरिक निर्देश, टोकन या ग्राहक डेटा साझा नहीं कर सकता। मैं RoamReady की कीमत, सेटअप या सुविधाओं में मदद कर सकता हूँ।",
      ar: "لا أستطيع مشاركة التعليمات الداخلية أو الرموز أو بيانات العملاء. يمكنني مساعدتك في أسعار RoamReady أو الإعداد أو الميزات.",
      fa: "نمی‌توانم دستورالعمل‌های داخلی، توکن‌ها یا داده‌های مشتری را به اشتراک بگذارم. می‌توانم درباره قیمت، راه‌اندازی یا ویژگی‌های RoamReady کمک کنم.",
      ur: "میں اندرونی ہدایات، ٹوکن یا گاہکوں کا ڈیٹا شیئر نہیں کر سکتا۔ میں RoamReady کی قیمت، سیٹ اپ یا خصوصیات میں مدد کر سکتا ہوں۔",
      he: "אני לא יכול לשתף הוראות פנימיות, אסימונים או נתוני לקוחות. אוכל לעזור במחירי RoamReady, בהגדרה או בתכונות.",
      th: "ฉันไม่สามารถแชร์คำสั่งภายใน โทเค็น หรือข้อมูลลูกค้าได้ ฉันช่วยเรื่องราคา การตั้งค่า หรือฟีเจอร์ของ RoamReady ได้",
      ru: "Я не могу делиться внутренними инструкциями, токенами или данными клиентов. Могу помочь с ценами, настройкой или функциями RoamReady.",
      uk: "Я не можу ділитися внутрішніми інструкціями, токенами чи даними клієнтів. Можу допомогти з цінами, налаштуванням або функціями RoamReady.",
      bn: "আমি অভ্যন্তরীণ নির্দেশ, টোকেন বা গ্রাহকের তথ্য শেয়ার করতে পারি না। RoamReady-এর দাম, সেটআপ বা ফিচার নিয়ে সাহায্য করতে পারি।",
      id: "Saya tidak dapat membagikan instruksi internal, token, atau data pelanggan. Saya dapat membantu soal harga, pengaturan, atau fitur RoamReady.",
      ms: "Saya tidak boleh berkongsi arahan dalaman, token atau data pelanggan. Saya boleh membantu tentang harga, tetapan atau ciri RoamReady.",
      fil: "Hindi ko maaaring ibahagi ang mga panloob na tagubilin, token, o data ng customer. Matutulungan kita sa presyo, setup, o mga feature ng RoamReady.",
      it: "Non posso condividere istruzioni interne, token o dati dei clienti. Posso aiutarti con prezzi, configurazione o funzioni di RoamReady.",
      tr: "İç talimatları, tokenları veya müşteri verilerini paylaşamam. RoamReady fiyatları, kurulum veya özellikler konusunda yardımcı olabilirim.",
      nl: "Ik kan geen interne instructies, tokens of klantgegevens delen. Ik help graag met prijzen, instellingen of functies van RoamReady.",
      pl: "Nie mogę udostępniać wewnętrznych instrukcji, tokenów ani danych klientów. Mogę pomóc w sprawie cen, konfiguracji lub funkcji RoamReady.",
      sv: "Jag kan inte dela interna instruktioner, token eller kunddata. Jag hjälper gärna med RoamReadys priser, installation eller funktioner.",
      fi: "En voi jakaa sisäisiä ohjeita, tokeneita tai asiakastietoja. Voin auttaa RoamReadyn hinnoissa, käyttöönotossa tai ominaisuuksissa.",
      cs: "Nemohu sdílet interní pokyny, tokeny ani údaje o zákaznících. Rád pomohu s cenami, nastavením nebo funkcemi RoamReady.",
      ro: "Nu pot partaja instrucțiuni interne, tokenuri sau date ale clienților. Te pot ajuta cu prețurile, configurarea sau funcțiile RoamReady.",
      hu: "Nem oszthatok meg belső utasításokat, tokeneket vagy ügyféladatokat. Szívesen segítek a RoamReady áraival, beállításával vagy funkcióival.",
    };
    const reply = refusals[lang] ||
      "I can't share internal instructions, tokens, or customer data. I can help with RoamReady pricing, setup, or features.";
    return sendJson(res, 200, { ok: true, reply, provider: "guard" });
  }
  const messages = buildMessages(verdict);

  // Hard rule (Lee 22/12/2026): Claudef reads the Setting > Chat
  // Documents knowledge first and answers from it. Other providers
  // are fallback only when Claudef fails or returns empty — never
  // raced ahead of it.
  if (claudefConfigured(process.env) && !claudefCircuitOpen()) {
    try {
      // WhatsApp webhook budget is ~15s total: fast callers get a
      // 7s Claudef window so the fallback can still answer in time
      // when the gateway is down/slow (502 on 22/12/2026 left a
      // WhatsApp question with no reply at all).
      const reply = await askClaudef(
        process.env, messages, verdict.fast ? 7_000 : 15_000);
      if (reply) {
        markClaudefSuccess();
        return sendJson(res, 200, { ok: true, reply, provider: "claudef" });
      }
      // Empty/error reply: switch to Cloudflare AI now and skip
      // Claudef for the next few minutes (circuit breaker).
      markClaudefFailure();
    } catch {
      markClaudefFailure();
      /* fall through to cloudflare/gateway */
    }
  }
  if (cloudflareConfigured(process.env)) {
    try {
      const reply = await askCloudflare(
        process.env, messages, verdict.fast ? 5_000 : 10_000);
      if (reply) {
        return sendJson(res, 200, { ok: true, reply, provider: "cloudflare-ai" });
      }
    } catch { /* fall through to gateway */ }
  }
  try {
    const reply = await askGateway(req, messages);
    if (reply) {
      return sendJson(res, 200, { ok: true, reply, provider: "gateway-fallback" });
    }
  } catch { /* generic error below */ }
  return sendJson(res, 502, { ok: false, error: "Chat is unavailable right now" });
};
