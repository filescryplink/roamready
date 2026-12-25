import { Config } from "./config";
import { isMaleVoice, vietnameseSelfPronoun } from "./phone-setup";
export { isMaleVoice };

/**
 * TwiML returned by POST /twiml. <Connect><ConversationRelay> routes the
 * call to Conversation Relay, which opens a WebSocket to `url` (wss://).
 * Attribute names verified against Twilio's TwiML reference:
 * https://www.twilio.com/docs/voice/twiml/connect/conversationrelay
 */
export function buildTwiml(
  config: Config,
  wsUrlOverride?: string,
  actionUrl?: string,
  mediaStreamUrl?: string,
): string {
  const attrs: Array<[string, string]> = [
    ["url", wsUrlOverride ?? config.publicWsUrl],
    ["language", config.relayLanguage],
    ["ttsProvider", config.relayTtsProvider],
    ["transcriptionProvider", config.relayTranscriptionProvider],
    ["dtmfDetection", "true"],
    ["interruptible", "speech"],
    ["welcomeGreeting", config.welcomeGreeting],
    ["welcomeGreetingInterruptible", "any"],
  ];
  if (config.relayVoice) attrs.push(["voice", config.relayVoice]);
  const attrString = attrs.map(([k, v]) => `${k}="${escapeXml(v)}"`).join(" ");
  const action = actionUrl ? ` action="${escapeXml(actionUrl)}"` : "";
  // Fork the caller's audio (inbound track only) so the Worker can
  // detect male/female voice pitch and address the caller as
  // anh/chị without asking (Lee 20/12/2026). Audio is analysed in
  // memory and never stored; the stream closes once decided.
  const stream = mediaStreamUrl
    ? `<Start><Stream url="${escapeXml(mediaStreamUrl)}" track="inbound_track" /></Start>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>${stream}<Connect${action}><ConversationRelay ${attrString} /></Connect></Response>`;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Languages Twilio <Say> can actually speak (warning 13512 lists
 * them). Vietnamese is NOT among them: a vi-VN <Say> is read by the
 * default English male voice, which Lee heard as "a male voice
 * speaking English" after a transfer (20/12/2026). For unsupported
 * languages we omit <Say> rather than speak gibberish; callers who
 * need a spoken sentence are routed back to Conversation Relay.
 */
export const SAY_SUPPORTED_LANGUAGES = new Set([
  "da-DK", "de-DE", "en-AU", "en-CA", "en-GB", "en-IN", "en-US",
  "es-ES", "es-MX", "fi-FI", "fr-CA", "fr-FR", "hi-IN", "it-IT",
  "ja-JP", "ko-KR", "nb-NO", "nl-NL", "pl-PL", "pt-BR", "pt-PT",
  "ru-RU", "sv-SE", "zh-CN", "zh-HK", "zh-TW",
]);

export function saySupported(language: string): boolean {
  return SAY_SUPPORTED_LANGUAGES.has(language);
}

/** <Say> then hang up (blocked caller, daily cap, busy forwarding...). */
export function buildSayHangupTwiml(message: string, language = "en-US"): string {
  const say = saySupported(language)
    ? `<Say language="${escapeXml(language)}">${escapeXml(message)}</Say>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>${say}<Hangup/></Response>`;
}

/**
 * Fixed call-flow sentences spoken OUTSIDE Conversation Relay
 * (transfer announcement, dial result, voicemail). These must follow
 * the language the caller is actually speaking — a Vietnamese caller
 * transferred to a human must not suddenly hear English just because
 * the dashboard default message is English (Lee, 20/12/2026). A
 * custom configured message is respected verbatim; only the shipped
 * English defaults are localized.
 */
export type CallMessageKind =
  | "transfer" | "dialFailed" | "goodbye" | "recordThanks" | "voicemailPrompt";

const CALL_MESSAGES: Record<CallMessageKind, Record<string, string>> = {
  transfer: {
    "en-US": "Please hold while I connect you to a member of our team.",
    "vi-VN": "Dạ, mình chờ {self} một chút, {self} chuyển máy cho nhân viên hỗ trợ ngay ạ.",
    "th-TH": "กรุณารอสักครู่ค่ะ ดิฉันกำลังโอนสายให้เจ้าหน้าที่ค่ะ",
    "id-ID": "Mohon tunggu sebentar, saya sambungkan ke tim kami.",
    "ja-JP": "少々お待ちください。担当者におつなぎします。",
    "ko-KR": "잠시만 기다려 주세요. 담당자에게 연결해 드리겠습니다.",
    "zh-CN": "请稍等，我为您转接工作人员。",
    "hi-IN": "कृपया प्रतीक्षा करें, मैं आपको हमारी टीम से जोड़ रही हूँ।",
    "es-ES": "Espere un momento, le paso con un miembro de nuestro equipo.",
    "es-US": "Espere un momento, le paso con un miembro de nuestro equipo.",
    "fr-FR": "Veuillez patienter, je vous mets en relation avec un membre de notre équipe.",
    "fr-CA": "Veuillez patienter, je vous mets en relation avec un membre de notre équipe.",
    "de-DE": "Bitte warten Sie einen Moment, ich verbinde Sie mit einem Mitarbeiter.",
    "it-IT": "Attenda un momento, la metto in contatto con un nostro collega.",
    "pt-BR": "Aguarde um momento, vou transferir você para nossa equipe.",
    "pt-PT": "Aguarde um momento, vou transferir a chamada para a nossa equipa.",
    "nl-NL": "Een ogenblik geduld, ik verbind u door met een collega.",
    "pl-PL": "Proszę chwilę poczekać, łączę z naszym pracownikiem.",
    "ru-RU": "Подождите, пожалуйста, я соединяю вас с нашим сотрудником.",
    "uk-UA": "Зачекайте, будь ласка, я з'єдную вас із нашим працівником.",
    "tr-TR": "Lütfen bekleyin, sizi ekibimizden birine bağlıyorum.",
    "sv-SE": "Vänta ett ögonblick, jag kopplar dig till en kollega.",
    "da-DK": "Vent venligst et øjeblik, jeg stiller dig om til en kollega.",
    "fi-FI": "Odota hetki, yhdistän sinut tiimimme jäsenelle.",
    "cs-CZ": "Počkejte prosím chvíli, přepojím vás na našeho kolegu.",
    "hu-HU": "Kérjük, várjon egy pillanatot, kapcsolom a kollégánkat.",
    "ro-RO": "Așteptați un moment, vă fac legătura cu un coleg.",
    "bg-BG": "Моля, изчакайте малко, свързвам ви с наш колега.",
  },
  dialFailed: {
    "en-US": "Sorry, we could not reach a member of our team right now. Please call back later. Goodbye.",
    "vi-VN": "Dạ xin lỗi mình, hiện {self} chưa kết nối được với nhân viên. Mình vui lòng gọi lại sau ạ.",
    "th-TH": "ขออภัยค่ะ ขณะนี้ติดต่อเจ้าหน้าที่ไม่ได้ กรุณาโทรกลับภายหลังค่ะ สวัสดีค่ะ",
    "id-ID": "Maaf, kami belum bisa menghubungi tim kami. Silakan hubungi lagi nanti. Sampai jumpa.",
    "ja-JP": "申し訳ありません。現在担当者につながりません。後ほどおかけ直しください。失礼いたします。",
    "ko-KR": "죄송합니다. 지금은 담당자와 연결할 수 없습니다. 나중에 다시 전화해 주세요. 감사합니다.",
    "zh-CN": "抱歉，目前无法接通工作人员。请稍后再拨打。再见。",
    "hi-IN": "क्षमा करें, अभी हमारी टीम से संपर्क नहीं हो सका। कृपया बाद में फिर कॉल करें। धन्यवाद।",
    "es-ES": "Lo siento, no hemos podido contactar con nuestro equipo. Llame más tarde, por favor. Adiós.",
    "es-US": "Lo siento, no hemos podido contactar con nuestro equipo. Llame más tarde, por favor. Adiós.",
    "fr-FR": "Désolée, nous n'avons pas pu joindre notre équipe. Veuillez rappeler plus tard. Au revoir.",
    "fr-CA": "Désolée, nous n'avons pas pu joindre notre équipe. Veuillez rappeler plus tard. Au revoir.",
    "de-DE": "Entschuldigung, wir konnten gerade keinen Mitarbeiter erreichen. Bitte rufen Sie später erneut an. Auf Wiedersehen.",
    "it-IT": "Mi dispiace, non siamo riusciti a contattare un collega. Richiami più tardi, grazie. Arrivederci.",
    "pt-BR": "Desculpe, não conseguimos falar com nossa equipe agora. Ligue novamente mais tarde. Até logo.",
    "pt-PT": "Desculpe, não conseguimos falar com a nossa equipa agora. Ligue novamente mais tarde. Até logo.",
    "nl-NL": "Sorry, we konden nu geen collega bereiken. Bel later opnieuw, alstublieft. Tot ziens.",
    "pl-PL": "Przepraszam, nie udało się połączyć z naszym pracownikiem. Proszę zadzwonić później. Do widzenia.",
    "ru-RU": "Извините, сейчас не удалось связаться с нашим сотрудником. Пожалуйста, перезвоните позже. До свидания.",
    "uk-UA": "Вибачте, зараз не вдалося зв'язатися з нашим працівником. Будь ласка, зателефонуйте пізніше. До побачення.",
    "tr-TR": "Üzgünüm, şu anda ekibimize ulaşamadık. Lütfen daha sonra tekrar arayın. Hoşça kalın.",
    "sv-SE": "Tyvärr kunde vi inte nå en kollega just nu. Ring igen senare. Hej då.",
    "da-DK": "Undskyld, vi kunne ikke nå en kollega lige nu. Ring venligst igen senere. Farvel.",
    "fi-FI": "Pahoittelut, emme saaneet tiimiämme kiinni juuri nyt. Soita myöhemmin uudelleen. Näkemiin.",
    "cs-CZ": "Omlouvám se, právě se nám nepodařilo spojit s kolegou. Zavolejte prosím později. Nashledanou.",
    "hu-HU": "Sajnáljuk, most nem tudtuk elérni a kollégánkat. Kérjük, hívjon később újra. Viszontlátásra.",
    "ro-RO": "Ne pare rău, nu am putut lua legătura cu un coleg acum. Sunați mai târziu, vă rugăm. La revedere.",
    "bg-BG": "Съжаляваме, в момента не успяхме да се свържем с наш колега. Моля, обадете се по-късно. Довиждане.",
  },
  goodbye: {
    "en-US": "Thank you for calling. Goodbye.",
    "vi-VN": "Cảm ơn mình đã gọi ạ. Tạm biệt ạ.",
    "th-TH": "ขอบคุณที่โทรเข้ามาค่ะ สวัสดีค่ะ",
    "id-ID": "Terima kasih sudah menghubungi kami. Sampai jumpa.",
    "ja-JP": "お電話ありがとうございました。失礼いたします。",
    "ko-KR": "전화 주셔서 감사합니다. 안녕히 가세요.",
    "zh-CN": "感谢您的来电。再见。",
    "hi-IN": "कॉल करने के लिए धन्यवाद। अलविदा।",
    "es-ES": "Gracias por llamar. Adiós.",
    "es-US": "Gracias por llamar. Adiós.",
    "fr-FR": "Merci de votre appel. Au revoir.",
    "fr-CA": "Merci de votre appel. Au revoir.",
    "de-DE": "Vielen Dank für Ihren Anruf. Auf Wiedersehen.",
    "it-IT": "Grazie per la chiamata. Arrivederci.",
    "pt-BR": "Obrigada pela ligação. Até logo.",
    "pt-PT": "Obrigada pela chamada. Até logo.",
    "nl-NL": "Bedankt voor uw telefoontje. Tot ziens.",
    "pl-PL": "Dziękujemy za telefon. Do widzenia.",
    "ru-RU": "Спасибо за звонок. До свидания.",
    "uk-UA": "Дякуємо за дзвінок. До побачення.",
    "tr-TR": "Aradığınız için teşekkürler. Hoşça kalın.",
    "sv-SE": "Tack för att du ringde. Hej då.",
    "da-DK": "Tak for dit opkald. Farvel.",
    "fi-FI": "Kiitos soitostasi. Näkemiin.",
    "cs-CZ": "Děkujeme za zavolání. Nashledanou.",
    "hu-HU": "Köszönjük a hívást. Viszontlátásra.",
    "ro-RO": "Vă mulțumim pentru apel. La revedere.",
    "bg-BG": "Благодарим ви за обаждането. Довиждане.",
  },
  recordThanks: {
    "en-US": "Thank you, your message has been recorded. Goodbye.",
    "vi-VN": "Cảm ơn mình, {self} đã ghi lại lời nhắn ạ. Tạm biệt ạ.",
    "th-TH": "ขอบคุณค่ะ บันทึกข้อความของคุณแล้วค่ะ สวัสดีค่ะ",
    "id-ID": "Terima kasih, pesan Anda sudah direkam. Sampai jumpa.",
    "ja-JP": "ありがとうございます。メッセージを録音しました。失礼いたします。",
    "ko-KR": "감사합니다. 메시지가 녹음되었습니다. 안녕히 가세요.",
    "zh-CN": "谢谢，您的留言已记录。再见。",
    "hi-IN": "धन्यवाद, आपका संदेश रिकॉर्ड हो गया है। अलविदा।",
    "es-ES": "Gracias, su mensaje ha sido grabado. Adiós.",
    "es-US": "Gracias, su mensaje ha sido grabado. Adiós.",
    "fr-FR": "Merci, votre message a été enregistré. Au revoir.",
    "fr-CA": "Merci, votre message a été enregistré. Au revoir.",
    "de-DE": "Vielen Dank, Ihre Nachricht wurde aufgezeichnet. Auf Wiedersehen.",
    "it-IT": "Grazie, il suo messaggio è stato registrato. Arrivederci.",
    "pt-BR": "Obrigada, sua mensagem foi gravada. Até logo.",
    "pt-PT": "Obrigada, a sua mensagem foi gravada. Até logo.",
    "nl-NL": "Bedankt, uw bericht is opgenomen. Tot ziens.",
    "pl-PL": "Dziękujemy, wiadomość została nagrana. Do widzenia.",
    "ru-RU": "Спасибо, ваше сообщение записано. До свидания.",
    "uk-UA": "Дякуємо, ваше повідомлення записано. До побачення.",
    "tr-TR": "Teşekkürler, mesajınız kaydedildi. Hoşça kalın.",
    "sv-SE": "Tack, ditt meddelande har spelats in. Hej då.",
    "da-DK": "Tak, din besked er optaget. Farvel.",
    "fi-FI": "Kiitos, viestisi on tallennettu. Näkemiin.",
    "cs-CZ": "Děkujeme, vaše zpráva byla nahrána. Nashledanou.",
    "hu-HU": "Köszönjük, az üzenetét rögzítettük. Viszontlátásra.",
    "ro-RO": "Vă mulțumim, mesajul a fost înregistrat. La revedere.",
    "bg-BG": "Благодарим ви, съобщението ви е записано. Довиждане.",
  },
  voicemailPrompt: {
    "en-US": "Thanks for calling. We are outside business hours. Please leave a message after the tone.",
    "vi-VN": "Cảm ơn mình đã gọi. Hiện đang ngoài giờ làm việc, mình để lại lời nhắn sau tiếng bíp ạ.",
    "th-TH": "ขอบคุณที่โทรเข้ามาค่ะ ขณะนี้อยู่นอกเวลาทำการ กรุณาฝากข้อความหลังเสียงสัญญาณค่ะ",
    "id-ID": "Terima kasih sudah menghubungi kami. Kami di luar jam kerja. Silakan tinggalkan pesan setelah bunyi.",
    "ja-JP": "お電話ありがとうございます。営業時間外のため、発信音の後にメッセージをお願いいたします。",
    "ko-KR": "전화 주셔서 감사합니다. 업무 시간 외입니다. 신호음 후 메시지를 남겨 주세요.",
    "zh-CN": "感谢您的来电。现在是非工作时间，请在提示音后留言。",
    "hi-IN": "कॉल करने के लिए धन्यवाद। हम कार्य समय के बाहर हैं। कृपया टोन के बाद संदेश छोड़ें।",
    "es-ES": "Gracias por llamar. Estamos fuera del horario laboral. Deje un mensaje después de la señal.",
    "es-US": "Gracias por llamar. Estamos fuera del horario laboral. Deje un mensaje después de la señal.",
    "fr-FR": "Merci de votre appel. Nous sommes en dehors des heures d'ouverture. Laissez un message après le bip.",
    "fr-CA": "Merci de votre appel. Nous sommes en dehors des heures d'ouverture. Laissez un message après le bip.",
    "de-DE": "Vielen Dank für Ihren Anruf. Wir sind außerhalb der Geschäftszeiten. Bitte hinterlassen Sie eine Nachricht nach dem Signalton.",
    "it-IT": "Grazie per la chiamata. Siamo fuori orario. Lasci un messaggio dopo il segnale acustico.",
    "pt-BR": "Obrigada pela ligação. Estamos fora do horário comercial. Deixe uma mensagem após o sinal.",
    "pt-PT": "Obrigada pela chamada. Estamos fora do horário de expediente. Deixe uma mensagem após o sinal.",
    "nl-NL": "Bedankt voor uw telefoontje. We zijn buiten openingstijden. Laat een bericht achter na de toon.",
    "pl-PL": "Dziękujemy za telefon. Jesteśmy poza godzinami pracy. Zostaw wiadomość po sygnale.",
    "ru-RU": "Спасибо за звонок. Сейчас нерабочее время. Оставьте сообщение после сигнала.",
    "uk-UA": "Дякуємо за дзвінок. Зараз неробочий час. Залиште повідомлення після сигналу.",
    "tr-TR": "Aradığınız için teşekkürler. Çalışma saatleri dışındayız. Lütfen sinyalden sonra mesaj bırakın.",
    "sv-SE": "Tack för att du ringde. Vi har stängt just nu. Lämna ett meddelande efter tonen.",
    "da-DK": "Tak for dit opkald. Vi har lukket lige nu. Læg venligst en besked efter tonen.",
    "fi-FI": "Kiitos soitostasi. Olemme suljettuina. Jätä viesti äänimerkin jälkeen.",
    "cs-CZ": "Děkujeme za zavolání. Jsme mimo pracovní dobu. Zanechte zprávu po zaznění tónu.",
    "hu-HU": "Köszönjük a hívást. Munkaidőn kívül vagyunk. Kérjük, hagyjon üzenetet a sípszó után.",
    "ro-RO": "Vă mulțumim pentru apel. Suntem în afara programului. Lăsați un mesaj după semnal.",
    "bg-BG": "Благодарим ви за обаждането. Извън работно време сме. Моля, оставете съобщение след сигнала.",
  },
};

/** Shipped English defaults (phone-setup.ts) that get localized. */
const DEFAULT_CALL_TEXTS: Record<CallMessageKind, string> = {
  transfer: CALL_MESSAGES.transfer["en-US"],
  dialFailed: CALL_MESSAGES.dialFailed["en-US"],
  goodbye: CALL_MESSAGES.goodbye["en-US"],
  recordThanks: CALL_MESSAGES.recordThanks["en-US"],
  voicemailPrompt: CALL_MESSAGES.voicemailPrompt["en-US"],
};

export function validCallLanguage(raw: unknown): string | null {
  return typeof raw === "string" && /^[a-z]{2,3}-[A-Z]{2}$/.test(raw) ? raw : null;
}

/**
 * The sentence to speak for a call-flow step in `language`. A custom
 * configured text (different from the shipped English default) is
 * kept verbatim; the default is localized to the caller's language.
 */
export function localizedCallMessage(
  kind: CallMessageKind,
  language: string,
  configured?: string,
  voice = "",
): string {
  const custom = (configured ?? "").trim();
  if (custom && custom !== DEFAULT_CALL_TEXTS[kind]) return custom;
  const table = CALL_MESSAGES[kind];
  const text = table[language] ??
    table[language.split("-")[0] + "-US"] ?? table["en-US"];
  return text.replaceAll("{self}", vietnameseSelfPronoun(voice));
}

/**
 * Forward the caller to a human: the transfer announcement in the
 * caller's language, then <Dial> with a ring timeout. Dial's action
 * webhook reports busy/no-answer so we can end politely instead of
 * dropping the caller. The staff summary is NOT spoken here — this
 * leg is heard by the caller, and reading "The caller asked: …" to
 * the caller in English was part of the 20/12/2026 bug; the summary
 * stays in the dashboard transcript / handoff data.
 */
export function buildForwardTwiml(opts: {
  number: string;
  message: string;
  language?: string;
  dialActionUrl?: string;
  timeoutSeconds?: number;
  /** Caller ID shown to the human; must be a number the account owns. */
  callerId?: string;
  /**
   * Speak the transfer announcement with <Say> before dialing.
   * False when Conversation Relay already announced it in the
   * selected voice — <Say> does not support vi-VN (Twilio warning
   * 13512, 20/12/2026) and reads Vietnamese with an English voice.
   */
  announce?: boolean;
  /** Selected voice id; drives Vietnamese anh/em self-pronoun. */
  voice?: string;
}): string {
  const language = opts.language ?? "en-US";
  const lang = escapeXml(language);
  const message = localizedCallMessage("transfer", language, opts.message, opts.voice);
  const say = opts.announce === false || !saySupported(language)
    ? ""
    : `<Say language="${lang}">${escapeXml(message)}</Say>`;
  const action = opts.dialActionUrl
    ? ` action="${escapeXml(opts.dialActionUrl)}" method="POST"`
    : "";
  const callerId = opts.callerId
    ? ` callerId="${escapeXml(opts.callerId)}"`
    : "";
  const timeout = Math.min(60, Math.max(5, opts.timeoutSeconds ?? 25));
  // answerOnBridge: caller hears real ringback until the human
  // answers, instead of silence that feels like a dead transfer.
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>${say}<Dial timeout="${timeout}" answerOnBridge="true"${callerId}${action}>${escapeXml(opts.number)}</Dial></Response>`;
}

/** Outside-hours voicemail: spoken prompt + <Record> (Twilio stores it). */
export function buildVoicemailTwiml(opts: {
  message: string;
  language?: string;
  recordActionUrl?: string;
  voice?: string;
}): string {
  const language = opts.language ?? "en-US";
  const lang = escapeXml(language);
  const message = localizedCallMessage("voicemailPrompt", language, opts.message, opts.voice);
  const thanks = localizedCallMessage("goodbye", language);
  const action = opts.recordActionUrl
    ? ` action="${escapeXml(opts.recordActionUrl)}" method="POST"`
    : "";
  const say = (text: string) => saySupported(language)
    ? `<Say language="${lang}">${escapeXml(text)}</Say>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>${say(message)}<Record maxLength="120" playBeep="true" trim="trim-silence"${action}/>${say(thanks)}<Hangup/></Response>`;
}

/**
 * Caller-country language override: the dialing code of the calling
 * number picks the ConversationRelay STT/TTS language + greeting, so
 * a +84 caller hears Vietnamese, +81 Japanese, +33 French, and so
 * on, whatever language the agent profile is set to. Only locales
 * Twilio ConversationRelay supports (ElevenLabs + Deepgram) are
 * mapped; unknown/ambiguous codes return null and keep the profile
 * language. Longest dialing-code prefix wins.
 */
const CALLER_LANGUAGE_BY_DIAL_CODE: Record<string, string> = {
  "1": "en-US", "44": "en-GB", "353": "en-GB", "61": "en-AU",
  "64": "en-AU", "65": "en-US", "63": "en-US",
  "84": "vi-VN", "66": "th-TH", "62": "id-ID", "60": "id-ID",
  "81": "ja-JP", "82": "ko-KR", "86": "zh-CN", "852": "zh-CN",
  "886": "zh-CN", "91": "hi-IN",
  "34": "es-ES", "52": "es-US", "54": "es-US", "56": "es-US",
  "57": "es-US", "51": "es-US",
  "33": "fr-FR", "32": "fr-FR", "1-514": "fr-CA",
  "49": "de-DE", "43": "de-DE", "39": "it-IT",
  "55": "pt-BR", "351": "pt-PT", "31": "nl-NL", "48": "pl-PL",
  "7": "ru-RU", "380": "uk-UA", "90": "tr-TR", "46": "sv-SE",
  "45": "da-DK", "358": "fi-FI", "420": "cs-CZ", "36": "hu-HU",
  "40": "ro-RO", "359": "bg-BG",
};

export const CALLER_GREETINGS: Record<string, string> = {
  "en-US": "Hello, this is {name}. How can I help you today?",
  "en-GB": "Hello, this is {name}. How can I help you today?",
  "en-AU": "Hello, this is {name}. How can I help you today?",
  "vi-VN": "Xin chào, {self} là {name}. Mình cần {self} hỗ trợ thông tin gì ạ?",
  "th-TH": "สวัสดีค่ะ ดิฉัน {name} ค่ะ วันนี้ให้ช่วยอะไรดีคะ?",
  "id-ID": "Halo, saya {name}. Ada yang bisa saya bantu hari ini?",
  "ja-JP": "こんにちは、{name}です。本日はどのようなご用件でしょうか？",
  "ko-KR": "안녕하세요, {name}입니다. 무엇을 도와드릴까요?",
  "zh-CN": "您好，我是 {name}。请问有什么可以帮您？",
  "hi-IN": "नमस्ते, मैं {name} हूँ। मैं आपकी कैसे मदद कर सकती हूँ?",
  "es-ES": "Hola, soy {name}. ¿En qué puedo ayudarle hoy?",
  "es-US": "Hola, soy {name}. ¿En qué puedo ayudarle hoy?",
  "fr-FR": "Bonjour, je suis {name}. Comment puis-je vous aider aujourd'hui ?",
  "fr-CA": "Bonjour, je suis {name}. Comment puis-je vous aider aujourd'hui ?",
  "de-DE": "Hallo, hier ist {name}. Wie kann ich Ihnen heute helfen?",
  "it-IT": "Buongiorno, sono {name}. Come posso aiutarla oggi?",
  "pt-BR": "Olá, eu sou a {name}. Como posso ajudar hoje?",
  "pt-PT": "Olá, sou a {name}. Como posso ajudar hoje?",
  "nl-NL": "Hallo, u spreekt met {name}. Waarmee kan ik u vandaag helpen?",
  "pl-PL": "Dzień dobry, tu {name}. W czym mogę dziś pomóc?",
  "ru-RU": "Здравствуйте, это {name}. Чем могу помочь?",
  "uk-UA": "Добрий день, це {name}. Чим можу допомогти?",
  "tr-TR": "Merhaba, ben {name}. Size nasıl yardımcı olabilirim?",
  "sv-SE": "Hej, det här är {name}. Hur kan jag hjälpa dig idag?",
  "da-DK": "Hej, det er {name}. Hvordan kan jeg hjælpe dig i dag?",
  "fi-FI": "Hei, tässä on {name}. Miten voin auttaa tänään?",
  "cs-CZ": "Dobrý den, tady {name}. Jak vám mohu dnes pomoci?",
  "hu-HU": "Üdvözlöm, {name} vagyok. Miben segíthetek ma?",
  "ro-RO": "Bună ziua, sunt {name}. Cu ce vă pot ajuta astăzi?",
  "bg-BG": "Здравейте, аз съм {name}. С какво мога да помогна днес?",
};

export function callerLanguageOverride(from: string): string | null {
  let digits = from.replace(/[^\d+]/g, "");
  if (digits.startsWith("00")) digits = "+" + digits.slice(2);
  if (!digits.startsWith("+")) return null;
  const num = digits.slice(1);
  // North America: Quebec area codes speak French.
  if (/^1(514|438|418|581|450|579|819|873)/.test(num)) return "fr-CA";
  for (const len of [3, 2, 1]) {
    const lang = CALLER_LANGUAGE_BY_DIAL_CODE[num.slice(0, len)];
    if (lang) return lang;
  }
  return null;
}

export const VIETNAMESE_GREETING = CALLER_GREETINGS["vi-VN"];
/** Fill the agent's own name (each user sets theirs; "Romy" is only
 *  RoamReady's own agent on roamready.cv). */
export function callerGreeting(
  lang: string,
  agentName: string,
  voice = "",
): string {
  const tpl = CALLER_GREETINGS[lang] ?? CALLER_GREETINGS["en-US"];
  return tpl
    .replace("{name}", agentName.trim() || "Romy")
    .replaceAll("{self}", vietnameseSelfPronoun(voice));
}

/** Jessica (ElevenLabs v4, multilingual) is only the fallback when
 *  no voice was selected in the dashboard. A selected voice — male
 *  or female — is never overridden (Lee, 20/12/2026: a male voice
 *  was chosen, yet a +84 caller to the Canada number still heard
 *  the default female voice because the Worker pinned Jessica). */
export const FEMALE_MULTILINGUAL_VOICE = "cgSgspJ2msm6clMCkdW9-v4";
export const MALE_VIETNAMESE_VOICE = "foH7s9fX31wFFH2yqrFa-v4";

/**
 * Resolve language + voice + greeting for one inbound call.
 * - Language follows the caller: a +84 caller hears Vietnamese
 *   whatever country the called number is in, with a localized
 *   greeting; unknown codes keep the profile language/greeting.
 * - Voice follows the dashboard selection, male or female, in
 *   every language (ElevenLabs v4 voices are multilingual). Only
 *   an empty selection falls back to Jessica.
 */
export function resolveCallVoice(opts: {
  selectedVoice: string;
  profileLanguage: string;
  profileGreeting: string;
  agentName: string;
  callerFrom: string;
}): { language: string; voice: string; greeting: string } {
  const callerLang = callerLanguageOverride(opts.callerFrom);
  const language = callerLang ?? opts.profileLanguage;
  const voice = opts.selectedVoice.trim() || FEMALE_MULTILINGUAL_VOICE;
  let greeting = callerLang && callerLang !== opts.profileLanguage
    ? callerGreeting(callerLang, opts.agentName, voice)
    : opts.profileGreeting;
  if (language === "vi-VN") {
    // A stored greeting where the agent calls itself "anh" gets
    // swapped to the always-"em" self-reference.
    const self = vietnameseSelfPronoun(voice);
    const other = "anh";
    greeting = greeting
      .replace(/anh\/chị/gi, "mình")
      .replace(/\banh chị(?=[\s,.!?])/gi, "mình")
      .replace(/^mình/, "Mình")
      .replace(/\. mình/g, ". Mình")
      .replace(new RegExp(`\\b${other} là(?=\\s)`, "g"), `${self} là`)
      .replace(new RegExp(`cần ${other} hỗ trợ`, "g"), `cần ${self} hỗ trợ`);
  }
  return { language, voice, greeting };
}
