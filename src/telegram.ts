/**
 * Telegram new-order notifications for the admin (Setting > Telegram).
 *
 * The bot token is a secret: it is stored server-side only (Durable
 * Object storage, or the TELEGRAM_BOT_TOKEN Worker secret as a
 * fallback) and is never returned to the browser — the settings API
 * only reports whether one is configured. Messages are plain text
 * (no parse_mode) so user-controlled values like email/name can
 * never inject Telegram markup.
 */

export interface TelegramSettings {
  enabled: boolean;
  botToken: string;
  chatId: string;
}

export const DEFAULT_TELEGRAM_SETTINGS: TelegramSettings = {
  enabled: false,
  botToken: "",
  chatId: "",
};

/** BotFather token shape: "<bot id>:<secret>". */
export function isValidBotToken(raw: unknown): raw is string {
  return typeof raw === "string" &&
    /^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(raw.trim());
}

/** Numeric chat id (user/group/supergroup, may be negative) or a
 * public channel username like @roamready. */
export function isValidChatId(raw: unknown): raw is string {
  return typeof raw === "string" &&
    (/^-?\d{3,}$/.test(raw.trim()) || /^@[A-Za-z0-9_]{4,}$/.test(raw.trim()));
}

export function parseTelegramSettings(raw: unknown): TelegramSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_TELEGRAM_SETTINGS };
  const obj = raw as Record<string, unknown>;
  return {
    enabled: obj.enabled === true,
    botToken: isValidBotToken(obj.botToken) ? (obj.botToken as string).trim() : "",
    chatId: isValidChatId(obj.chatId) ? (obj.chatId as string).trim() : "",
  };
}

/** Settings safe to show the admin: never includes the bot token. */
export function publicTelegramSettings(settings: TelegramSettings): {
  enabled: boolean;
  configured: boolean;
  hasBotToken: boolean;
  chatId: string;
} {
  return {
    enabled: settings.enabled,
    configured: Boolean(settings.botToken && settings.chatId),
    hasBotToken: Boolean(settings.botToken),
    chatId: settings.chatId,
  };
}

export interface NewOrderNotice {
  provider: string; // "Creem" | "Polar"
  email?: string;
  name?: string;
  amountUsd?: number;
  credits: number;
  packId?: string;
  orderId: string;
  balanceAfter?: number;
  autoTopUp?: boolean;
  testMode?: boolean;
}

function clean(value: string | undefined, max = 120): string {
  return (value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}

/** Plain-text Vietnamese new-order message for the admin's Telegram. */
export function buildNewOrderMessage(order: NewOrderNotice): string {
  const lines = [
    `🛎️ Đơn hàng mới trên RoamReady${order.testMode ? " (TEST MODE)" : ""}`,
  ];
  const who = clean(order.email) || clean(order.name);
  if (who) lines.push(`👤 User: ${who}`);
  if (typeof order.amountUsd === "number" && order.amountUsd > 0) {
    lines.push(`💵 Số tiền: $${order.amountUsd.toFixed(2)} qua ${clean(order.provider, 30)}`);
  } else {
    lines.push(`💳 Kênh: ${clean(order.provider, 30)}`);
  }
  lines.push(`🪙 Credits cộng: +${Math.max(0, Math.floor(order.credits)).toLocaleString("en-US")}` +
    (order.packId && order.packId !== "custom" ? ` (gói ${clean(order.packId, 40)})` : ""));
  if (order.autoTopUp) lines.push("🔁 Đây là đơn auto top-up (thẻ đã lưu).");
  if (typeof order.balanceAfter === "number") {
    lines.push(`📊 Số dư sau cộng: ${order.balanceAfter.toLocaleString("en-US")} credits`);
  }
  lines.push(`🧾 Mã đơn: ${clean(order.orderId, 80)}`);
  return lines.join("\n");
}

export function buildTelegramTestMessage(): string {
  return "✅ RoamReady: kết nối Telegram thành công. " +
    "Từ giờ mỗi đơn hàng mới từ user sẽ được báo về đây.";
}

type FetchFn = typeof fetch;

/**
 * Send one Telegram message. Returns { ok } only — Telegram's error
 * description is surfaced without ever echoing the bot token (the
 * token lives in the URL path, so URLs are never logged/returned).
 */
export async function sendTelegramMessage(
  settings: TelegramSettings,
  text: string,
  fetchFn: FetchFn = fetch,
): Promise<{ ok: boolean; error?: string }> {
  if (!settings.botToken || !settings.chatId) {
    return { ok: false, error: "Telegram is not configured yet." };
  }
  try {
    const res = await fetchFn(
      `https://api.telegram.org/bot${settings.botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: settings.chatId,
          text: text.slice(0, 4000),
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => null)) as
      { description?: unknown } | null;
    const description = typeof data?.description === "string"
      ? data.description.slice(0, 200) : "";
    return {
      ok: false,
      error: `Telegram send failed (${res.status})${description ? `: ${description}` : ""}`,
    };
  } catch {
    return { ok: false, error: "Telegram send failed (network)." };
  }
}
