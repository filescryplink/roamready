/**
 * WhatsApp reply language (17/12/2026): detect the user's language
 * from their message so Romy answers in that language instead of
 * defaulting to English. Detection is script/keyword based and
 * conservative: ambiguous short commands ("credits", "live") return
 * "" so the caller keeps the previously stored language for that
 * WhatsApp number, falling back to English only for a first contact.
 */

export type WhatsAppLang =
  | "en" | "vi" | "ja" | "ko" | "zh" | "es" | "fr" | "de" | "pt" | "hi";

const VI_WORDS =
  /\b(xin chào|chào|cảm ơn|tôi|mình|anh|chị|em|không|được|muốn|kiểm tra|số dư|cuộc gọi|nạp tiền|thông tin|hoàn thiện|giúp|bao nhiêu|thế nào|làm sao)\b/;
const VI_PLAIN =
  /\b(chao|cam on|so du|cuoc goi|nap tien|thong tin|hoan thien|kiem tra|bao nhieu|lam sao|the nao)\b/;
const ES_WORDS = /\b(hola|gracias|quiero|saldo|llamada|cuenta|por favor|buenos|precio|cuánto|cuanto|cuesta|términos|reembolso)\b/;
const FR_WORDS = /\b(bonjour|merci|solde|appel|compte|s'il vous plaît|je veux|prix|combien|coûte|conditions|remboursement)\b/;
const DE_WORDS = /\b(hallo|danke|guthaben|anruf|konto|bitte|ich möchte|preis|wie viel|kostet|bedingungen|rückerstattung)\b/;
const PT_WORDS = /\b(olá|obrigado|obrigada|saldo|chamada|conta|por favor|preço|quanto|custa|termos|reembolso)\b/;

export function detectWhatsAppLang(text: string): WhatsAppLang | "" {
  const t = text.toLowerCase().trim();
  if (!t) return "";
  if (/[぀-ヿ]/.test(t)) return "ja";
  if (/[가-힯]/.test(t)) return "ko";
  if (/[ऀ-ॿ]/.test(t)) return "hi";
  if (/[一-鿿]/.test(t)) return "zh";
  // Vietnamese diacritics that do not occur in the other supported
  // Latin-script languages.
  if (/[ăâđêôơưàảãạằẳẵặầẩẫậèẻẽẹềểễệìỉĩịòỏõọồổỗộờởỡợùủũụừửữựỳỷỹỵ]/.test(t)) {
    return "vi";
  }
  if (VI_WORDS.test(t) || VI_PLAIN.test(t)) return "vi";
  if (ES_WORDS.test(t)) return "es";
  if (FR_WORDS.test(t)) return "fr";
  if (DE_WORDS.test(t)) return "de";
  if (PT_WORDS.test(t)) return "pt";
  if (/\b(hello|hi|thanks|please|balance|credits?|live calls?|setup|top up|how|what|check|price|pricing|cost|terms|refund|how much)\b/.test(t)) {
    return "en";
  }
  return "";
}

export interface WhatsAppReplies {
  connected(balance: string): string;
  codeExpired: string;
  codeInvalid: string;
  notLinked: string;
  balance(balance: string): string;
  liveSome(n: number): string;
  liveNone: string;
  setup: string;
  help: string;
}

const EN: WhatsAppReplies = {
  connected: (b) =>
    `RoamReady connected. I am Romy, your AI agent. Your balance is ${b} credits. Ask me: live calls, credits, or setup.`,
  codeExpired:
    "That link code expired. Open the RoamReady dashboard popup to get a fresh QR code.",
  codeInvalid:
    "That link code is not valid. Open the RoamReady dashboard popup and scan the QR code again.",
  notLinked:
    "Hi, I am Romy from RoamReady. To connect this WhatsApp to your account, sign in at roamready.cv/dashboard, tap the RoamReady logo at the bottom right, and scan the QR code.",
  balance: (b) =>
    `Your balance is ${b} credits. To top up, open roamready.cv/dashboard and tap the RoamReady logo, then Top up credits.`,
  liveSome: (n) =>
    `${n} call(s) live right now. Open the dashboard Live call tab for the transcript.`,
  liveNone:
    "No calls are live right now. I will message you here when something needs attention.",
  setup:
    "Send me your company website and I will draft your agent setup for you to approve in the dashboard.",
  help: "I can help with: live calls, credits, and setup. What would you like to check?",
};

const VI: WhatsAppReplies = {
  connected: (b) =>
    `Đã kết nối RoamReady. Em là Romy, trợ lý AI của anh/chị. Số dư hiện tại là ${b} credits. Anh/chị có thể hỏi: cuộc gọi live, credits, hoặc setup.`,
  codeExpired:
    "Mã liên kết đã hết hạn. Anh/chị mở popup trong dashboard RoamReady để lấy mã QR mới nhé.",
  codeInvalid:
    "Mã liên kết không hợp lệ. Anh/chị mở popup trong dashboard RoamReady và quét lại mã QR nhé.",
  notLinked:
    "Xin chào, em là Romy từ RoamReady. Để kết nối WhatsApp này với tài khoản, anh/chị đăng nhập roamready.cv/dashboard, bấm logo RoamReady ở góc dưới phải và quét mã QR nhé.",
  balance: (b) =>
    `Số dư của anh/chị là ${b} credits. Để nạp thêm, mở roamready.cv/dashboard, bấm logo RoamReady rồi chọn Top up credits.`,
  liveSome: (n) =>
    `Hiện có ${n} cuộc gọi đang live. Anh/chị mở tab Live call trong dashboard để xem transcript nhé.`,
  liveNone:
    "Hiện không có cuộc gọi nào đang live. Có việc cần chú ý em sẽ nhắn tại đây.",
  setup:
    "Anh/chị gửi website công ty, em soạn bản setup agent để anh/chị duyệt trong dashboard nhé.",
  help: "Em hỗ trợ được: cuộc gọi live, credits và setup. Anh/chị muốn kiểm tra mục nào?",
};

/** Canned command replies; languages beyond vi/en get English canned
 * text but free-form answers come from Claudef in their language. */
export function whatsappReplies(lang: WhatsAppLang): WhatsAppReplies {
  return lang === "vi" ? VI : EN;
}
