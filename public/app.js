"use strict";
/* RoamReady dashboard client (multi-user): the registry room streams
   a session snapshot, session-list updates, and per-call events tagged
   by CallSid over /dashboard-ws. Each caller's transcript is kept in
   its own bucket; the list picks which session is shown. Caller
   numbers arrive masked from the server. The Knowledge tab edits the
   per-user and system agent knowledge (profile, documents, summary).
   All rendering uses textContent/createElement (no HTML sinks). */

/* Storage can throw when site data is blocked (Brave Shields /
   private mode). The HttpOnly session cookie is the primary login
   state; storage is only a secondary copy and must never crash
   the dashboard before bootstrap runs. */
function storageGet(store, key) {
  try { return window[store].getItem(key); } catch { return null; }
}
function storageSet(store, key, value) {
  try { window[store].setItem(key, value); return true; } catch { return false; }
}
function storageRemove(store, key) {
  try { window[store].removeItem(key); } catch { /* cookie session remains */ }
}
function hasSessionMarker() {
  return document.cookie.split(";").some((part) =>
    part.trim().startsWith("roamready_signed_in="));
}

const statusEl = document.getElementById("status");
const sessionsEl = document.getElementById("sessions");
const transcriptEl = document.getElementById("transcript");

/** callSid -> { meta, bubbles: [{speaker,text,partial}] } */
const sessions = new Map();
let selectedCallSid = null;
let followLatest = true;

function setStatus(text, live) {
  statusEl.textContent = text;
  statusEl.classList.toggle("live", Boolean(live));
}


/* ---- UI language: English / Tiếng Việt (dictionary, no external API) ---- */
const I18N = {
  "en": {
    "tabbarLabel": "Dashboard sections",
    "menuLabel": "Menu",
    "menuLanguage": "Language",
    "homeLabel": "Home",
    "tabLive": "Live call",
    "tabPhone": "Phone setup",
    "tabBilling": "Billing",
    "billingTitle": "Credit balance",
    "billingIntro": "Top up credits for call minutes. Payment is processed by Polar; credits are granted automatically after payment.",
    "billingBalance": "Balance",
    "billingCredits": "credits",
    "billingHistory": "Recent activity",
    "billingBuy": "Top up",
    "billingSandbox": "Sandbox mode: test payments only, no real charge.",
    "autoTopUpTitle": "Auto top-up",
    "autoTopUpIntro": "Charge my saved card automatically when my balance falls to the threshold I choose. You can turn this off anytime.",
    "autoTopUpEnable": "Enable auto top-up",
    "autoTopUpThreshold": "When balance is at or below (credits)",
    "autoTopUpPack": "Top up with",
    "autoTopUpSave": "Save auto top-up",
    "autoTopUpSaved": "Auto top-up saved.",
    "autoTopUpNoCard": "Top up once by card first so Polar can save your card, then enable auto top-up.",
    "customTopUpLabel": "Or enter your own amount (USD, $5-$500)",
    "customTopUpBtn": "Top up custom amount",
    "billingPortalBtn": "Save / update card",
    "billingOverview": "Overview",
    "billingTopUp": "Top up",
    "billingAutoOn": "Auto top-up is on: charge {pack} at or below {threshold} credits.",
    "billingAutoOff": "Auto top-up is off.",
    "markupLabel": "Number markup for users (%)",
    "markupSave": "Save markup",
    "markupSaved": "Markup saved.",
    "billingCallRate": "Calls: {rate} credits/minute · your balance covers about {minutes} minutes.",
    "billingNotConfigured": "Polar billing is not configured yet.",
    "billingSignIn": "Sign in with Google to top up credits.",
    "tabUsers": "Users",
    "tabSetting": "Setting",
    "tabChat": "Chat",
    "tabEmail": "Email",
    "emailLeads": "Chat email leads",
    "emailLeadsNote": "Visitors get 3 free messages in the homepage popup chat, then leave their email to keep chatting. Collected emails appear here.",
    "emailLeadsSearch": "Search email or question…",
    "emailLeadsEmpty": "No email leads yet. They appear here after a visitor leaves an email in the homepage chat.",
    "emailLeadsLoading": "Loading email leads…",
    "emailLeadsTotal": "{n} email lead(s)",
    "emailCopyAll": "Copy all emails",
    "emailExportCsv": "Export CSV",
    "emailCopied": "Copied.",
    "emailDelete": "Delete",
    "emailCopy": "Copy",
    "emailSubmissions": "{n} submission(s)",
    "chatSetup": "Homepage chat setup",
    "chatSetupNote": "Teach the homepage popup chat about RoamReady: profile, rules and .md documents. The chat answers visitors from this knowledge only.",
    "chatName": "Chat name",
    "chatRules": "Chat rules",
    "chatRulesPlaceholder": "Rules the chat must follow…",
    "chatSummarize": "Summarize documents into rules",
    "saveChatRules": "Save rules",
    "chatDocNote": ".md and text files (.txt, .csv, .json, .html), max 512 KB each. PDF not supported yet.",
    "chatDocName": "Document name",
    "chatDocTextPlaceholder": "…or paste Markdown / document text here",
    "chatDocAdd": "Add document",
    "chatTry": "Try the homepage chat",
    "chatTestPlaceholder": "What does RoamReady do?",
    "chatPasteFirst": "Paste document text first.",
    "settingMenu": "Setting menu",
    "usersSearch": "Search name or email…",
    "usersEmpty": "No users found.",
    "usersLoading": "Loading users…",
    "transferTitle": "Top up user credits (from admin balance)",
    "transferEmail": "User email",
    "transferAmount": "Credits",
    "transferBtn": "Transfer credits",
    "transferConfirm": "Transfer {amount} credits from your admin balance to {email}?",
    "transferDone": "Transferred {amount} credits to {email}. Admin balance: {admin}. User balance: {user}.",
    "transferInvalid": "Enter a registered user email and a whole credit amount (1–100,000).",
    "topUpUserBtn": "Top up credits",
    "topUpUserTitle": "Top up credits",
    "topUpUserBalances": "User balance: {user} credits · Admin balance: {admin} credits",
    "topUpUserInvalid": "Enter a whole credit amount (1–100,000).",
    "topUpUserExceeds": "Admin balance is {admin} credits — not enough for {amount}.",
    "topUpAdminTitle": "Top up admin credits",
    "topUpAdminBalances": "Admin balance: {admin} credits",
    "topUpAdminPreview": "Admin balance: {from} → {to} credits",
    "topUpAdminDone": "Topped up {amount} credits to admin {email}. Admin balance: {admin}.",
    "topUpDeductPreview": "Deducted from admin balance: {from} → {to} credits",
    "topUpSendCode": "Send verification code",
    "topUpCodeLabel": "Verification code",
    "topUpCodeHint": "We emailed a 6-digit code to {email}. Enter it to confirm this top-up. The code expires in 10 minutes.",
    "topUpCodeResend": "Resend code",
    "topUpCodeResendIn": "Resend code ({seconds}s)",
    "topUpCodeConfirm": "Confirm top-up",
    "topUpCodeInvalid": "Enter the 6-digit code from your email.",
    "topUpCodeSent": "Verification code sent to {email}.",
    "topUpResendNotConfigured": "Email verification is not configured yet (RESEND_API_KEY missing) — top-up is paused.",
    "resetCreditsBtn": "Reset credits",
    "resetCreditsTitle": "Reset credits to 0",
    "resetCreditsBody": "Reset {email} from {balance} credits to 0? The credits are removed and are NOT returned to the admin balance.",
    "resetCreditsConfirm": "Reset to 0",
    "resetCreditsDone": "Reset {email} from {previous} credits to 0. Admin balance unchanged: {admin}.",
    "roleAdmin": "Admin",
    "roleUser": "User",
    "statusActive": "Active",
    "statusDisabled": "Disabled",
    "lastLogin": "Last login",
    "loginCount": "{n} logins",
    "disableUser": "Disable",
    "enableUser": "Enable",
    "tabKnowledge": "Knowledge",
    "knowledgeMenu": "Knowledge menu",
    "websiteCrawl": "Website crawl",
    "yourKnowledge": "Your knowledge",
    "systemKnowledge": "System knowledge — real phone calls",
    "aiAgent": "AI agent",
    "agentName": "Agent name",
    "companyName": "Company name",
    "address": "Address",
    "website": "Website",
    "contactPhone": "Contact phone",
    "greetingLabel": "Greeting",
    "tone": "Reply tone",
    "toneFriendly": "Friendly",
    "toneProfessional": "Professional",
    "toneConcise": "Concise",
    "toneWarm": "Warm and patient",
    "toneFormal": "Formal",
    "toneCustom": "Custom",
    "toneCustomPlaceholder": "Or type a custom tone…",
    "replyLanguage": "Main reply language",
    "saveProfile": "Save profile",
    "saved": "Saved.",
    "added": "Added.",
    "pagesAdded": "Added {n} important pages.",
    "crawlNote": "Site root: crawls homepage + important pages only (about, services, pricing, contact, terms…). A specific page URL crawls just that page.",
    "museReview": "Muse review",
    "inboxEmpty": "No website submitted yet. Add a URL above — Muse checks it and reports back here.",
    "inboxScanning": "Scanning…",
    "inboxPending": "Waiting for Muse to check",
    "inboxReviewed": "Muse checked",
    "inboxFailed": "Scan failed",
    "inboxPages": "{n} pages · {chars} characters",
    "exportKnowledge": "Export for review",
    "exportIncludeText": "Include document text",
    "exportNote": "Downloads the agent profile, company summary and source list — send the file to Muse/Ella for review. No tokens or other users' data.",
    "deleted": "Deleted.",
    "documents": "Documents",
    "uploadDoc": "Upload",
    "pdfNote": "Text files (.txt, .md, .csv, .json, .html), max 512 KB. PDF not supported yet.",
    "docUrl": "Document URL",
    "addUrl": "Add URL",
    "noDocs": "No documents yet.",
    "deleteDoc": "Delete",
    "recrawl": "Re-crawl",
    "chars": "characters",
    "sourceFile": "File",
    "sourceUrl": "URL",
    "summarize": "Summarize",
    "summary": "Summary",
    "saveSummary": "Save summary",
    "summaryPlaceholder": "Summary the agent uses to answer…",
    "summaryUpdated": "Summary updated",
    "noSummary": "No summary yet.",
    "tryAgent": "Try the agent",
    "chooseFile": "Choose a file first.",
    "fileTooLarge": "File is larger than 512 KB.",
    "calls": "Calls",
    "noCalls": "No calls yet.",
    "transcript": "Live transcript",
    "callSummaryTitle": "Call summary",
    "callSummaryBtn": "Summarize with AI",
    "callSummaryLoading": "Summarizing…",
    "callSummaryEmpty": "Summary appears here after the call, or tap Summarize.",
    "noTranscript": "No transcript yet.",
    "askAgent": "Ask agent",
    "testPlaceholder": "What are your opening hours?",
    "phoneSetup": "Phone number setup",
    "phoneMenu": "Phone setup menu",
    "phoneMenuClose": "Close menu",
    "phoneOverview": "Phone overview",
    "phoneHours": "Business hours & timezone",
    "phoneLimitsBudget": "Limits & minute budget",
    "phoneSpam": "Spam blocking",
    "phoneTestCheck": "Test call & system check",
    "buyTrialBlocked": "Insufficient balance",
    "buyInsufficientBlocked": "Insufficient balance",
    "buyingNumber": "Checking balance and buying…",
    "confirmBuyAction": "Confirm buy",
    "cancelBuy": "Cancel",
    "buyFailed": "Buy failed. Please try again.",
    "numberUnavailable": "Numbers are temporarily unavailable. Please try again later.",
    "renewalWarn": "Renewal: {credits} credits will be charged on {date}. Make sure your balance covers it.",
    "autoRenewOn": "Auto-renew: On",
    "autoRenewOff": "Auto-renew: Off (number released on {date})",
    "renewalGrace": "Renewal unpaid: {credits} credits needed now, or this number will be released after the grace period.",
    "numberCap": "You already have {max} numbers. Contact support to add more.",
    "notEnoughCredits": "Not enough credits: this number costs {credits} credits, your balance is {balance}. Top up in Billing first.",
    "ownedNumbers": "Purchased numbers",
    "refreshOwned": "Refresh",
    "noOwnedNumbers": "No purchased numbers yet. Go to Find & buy a number first.",
    "receivingCalls": "Receiving customer calls",
    "selectInbound": "Receive calls on this number",
    "goFindNumber": "Find & buy a number",
    "smsTitle": "SMS",
    "smsRateNote": "SMS: 2 credits/segment received (all countries) · sent: US/CA 3 credits/segment, other countries by destination (e.g. UK 12, Germany 23, Vietnam 58 credits/segment). The counter shows the exact credits before sending. 1 segment = 160 GSM characters or 70 with accents/emoji.",
    "smsA2pNote": "US local numbers need A2P 10DLC registration before sending to US customers.",
    "smsFrom": "From",
    "smsTo": "To",
    "smsMessage": "Message",
    "smsSend": "Send SMS",
    "smsSending": "Sending…",
    "smsSent": "SMS sent · {segments} segment(s) · {credits} credits. Balance {balance} credits.",
    "smsCounter": "{chars}/{limit} characters · {segments} segment(s) · {credits} credits",
    "smsNoNumber": "Buy an SMS-capable number first to send SMS.",
    "smsInboxEmpty": "No SMS yet. Received and sent messages will appear here.",
    "smsIn": "Received",
    "smsOut": "Sent",
    "smsMeta": "{segments} segment(s) · {credits} credits",
    "tabMessages": "Messages",
    "allMessages": "All messages",
    "inboxTab": "Inbox",
    "filterAll": "All",
    "allMessagesEmpty": "No messages yet. Incoming SMS and WhatsApp messages will appear here.",
    "smsDelete": "Delete SMS",
    "smsDeleteConfirm": "Delete all SMS messages in your inbox? WhatsApp messages are kept.",
    "smsDeleting": "Deleting…",
    "smsDeleted": "Deleted {count} SMS message(s). Credits unchanged.",
    "messagesMovedNote": "SMS and WhatsApp messages live in the Messages section.",
    "smsCodeBadge": "Verification code",
    "smsCodeCopy": "Copy code",
    "smsCodeCopied": "Copied",
    "waRateNote": "WhatsApp sending is charged like SMS by destination country. Inbound WhatsApp messages appear below.",
    "waSend": "Send WhatsApp",
    "waSending": "Sending…",
    "waSent": "WhatsApp sent · {credits} credits. Balance {balance} credits.",
    "waInboxEmpty": "No WhatsApp messages yet. Messages to your WhatsApp number will appear here.",
    "waNoSender": "No WhatsApp sender is registered yet — register your number as a WhatsApp sender in Twilio to send. Inbound messages still appear below.",
    "waSenderIs": "WhatsApp sender: {number}",
    "billingSmsRate": "SMS: {inbound} credits/segment received (all countries) · sent from {outbound} credits/segment (US/CA), other countries by destination.",
    "useThisNumber": "Use for RoamReady",
    "confirmUseNumber": "Use {number} as the RoamReady number and point its voice webhook to RoamReady?",
    "ownedLoading": "Loading purchased numbers…",
    "ownedPurchased": "Purchased",
    "ownedOwnedFor": "Owned for",
    "ownedDays": "{n} days",
    "ownedToday": "today",
    "ownedRenewal": "Next renewal (est.)",
    "ownedRent": "Rent",
    "ownedWebhook": "Voice webhook",
    "ownedNoWebhook": "not set",
    "ownedLastCall": "Last call",
    "ownedNoCalls": "No recorded calls yet",
    "ownedCalls": "{n} calls",
    "ownedMinutes": "{n} min total",
    "ownedUpdated": "Config updated",
    "findBuyNumber": "Find & buy a Twilio number",
    "creditsRequiredForSearch": "Top up credits before searching for a phone number. Your current balance is {balance} credits.",
    "creditsReadyForSearch": "Your balance is {balance} credits. You can search now; credits are deducted only when you buy a number.",
    "topUpCredits": "Top up credits",
    "waPopupNote": "Show the Romy WhatsApp popup button at the bottom-right of the dashboard for signed-in users.",
    "waPopupToggle": "WhatsApp chat popup",
    "waPopupOn": "Popup is on — signed-in users see the logo button.",
    "waPopupOff": "Popup is off — the logo button is hidden for everyone.",
    "aiSetupIntro": "Auto-fill your form from your website.",
    "aiSetupWebsite": "Company website (https://…)",
    "aiSetupProduct": "Your product/service in one line (optional)",
    "aiSetupDraftBtn": "Draft my setup",
    "aiSetupWorking": "Reading your website and drafting… this can take up to a minute.",
    "aiSetupReady": "Draft ready from {pages} page(s). Check, edit if needed, then apply.",
    "aiSetupReadyRendered": "Draft ready — I read your JavaScript website directly. Check, edit if needed, then apply.",
    "aiSetupApply": "Apply to my webapp",
    "aiSetupApplying": "Applying…",
    "aiSetupDone": "Done. Your Knowledge profile, summary and website document are saved. Open the Knowledge tab to review or test the agent.",
    "aiSetupBack": "Back",
    "romyWaiting": "Waiting for WhatsApp connection",
    "romyConnected": "WhatsApp connected",
    "romyJoinStep": "First time: send \"{join}\" first.",
    "romyScanQr": "Scan to connect WhatsApp.",
    "romyYourCode": "Your link code",
    "romyCodeNote": "Expires in 10 min",
    "romyOpenWa": "Open WhatsApp on this device",
    "romyNewCode": "Get a new QR code",
    "romyLoading": "Loading…",
    "romyError": "Could not load. Please try again.",
    "romyConnectedMsg": "Connected ({phone}).",
    "romyChipSetup": "Auto-fill form",
    "romyChipLive": "Check live calls",
    "romyChipCredits": "Top up credits",
    "romySetupReply": "Send me your company website on WhatsApp and I will draft your agent setup for you to approve here.",
    "romyLiveReply": "{n} call(s) live right now.",
    "romyLiveNone": "No calls are live right now. I will message you on WhatsApp when something needs attention.",
    "romyCreditsReply": "Your balance is {balance} credits. I opened Billing > Top up for you.",
    "romyUnlink": "Disconnect WhatsApp",
    "creditsSearchAdminNote": "Users must top up credits before searching for a phone number. Your admin account is exempt so you can manage the system number. Your balance is {balance} credits.",
    "country": "Country",
    "areaCode": "Calling code / area prefix",
    "numberCapability": "Capability",
    "capabilityBoth": "Voice + SMS",
    "capabilityVoice": "Voice",
    "capabilitySms": "SMS",
    "prettyNumber": "Pretty",
    "overlaySuggestion": "No available numbers in that area code. Try overlay area code {codes}, or clear the prefix to see toll-free and pretty numbers.",
    "searchNumbers": "Search numbers",
    "prevPage": "‹ Prev",
    "nextPage": "Next ›",
    "pageOf": "Page {page}/{pages} · {total} numbers",
    "prefixHint": "Type +1, 84, +1 415, +84 24…",
    "checkBalance": "Check balance",
    "callForwarding": "Call forwarding",
    "forwardingEnabled": "Enable call forwarding",
    "forwardingNumber": "Forward to number (+…)",
    "forwardOnZero": "Caller presses 0",
    "forwardOnHuman": "Caller asks for a human / agent cannot answer",
    "forwardAfterHours": "Outside business hours",
    "alwaysOn24x7": "AI agent active 24/7",
    "alwaysOn24x7Hint": "Romy answers calls at any hour — business hours and outside-hours action are ignored.",
    "businessStart": "Business start",
    "businessEnd": "Business end",
    "timezone": "Timezone",
    "timezoneSearch": "Search city / timezone…",
    "timezoneNow": "Now there: {time}",
    "outsideHoursAction": "Outside-hours action",
    "actionForward": "Forward to human",
    "actionVoicemail": "Voicemail (record)",
    "actionMessage": "Message then hang up",
    "forwardingMessage": "Message before forwarding",
    "voicemailMessage": "Outside-hours / voicemail message",
    "callLimits": "Call limits & cost guard",
    "maxDuration": "Max call seconds (60–600)",
    "maxConcurrent": "Max concurrent calls (1–20)",
    "ratePerHour": "Calls/hour per caller (1–20)",
    "dailyMinuteCap": "Daily minute cap (0 = off)",
    "blocklist": "Blocked numbers (one per line)",
    "priorityList": "Priority numbers (one per line)",
    "browserTestCall": "Browser test call",
    "browserCall": "Call from browser",
    "browserCallWaiting": "Waiting for Twilio number / promo.",
    "callForwarded": "Call forwarded to a human",
    "buyNumber": "Buy",
    "perMonth": "/month",
    "priceUnknown": "price unknown", "priceEstimated": " (estimated)",
    "confirmBuyUnknown": "Buy {number}? Monthly price unknown — search again to see the credit price.",
    "confirmBuy": "Buy {number} for {credits} credits/month (base ${price} + {markup}% markup)? Credits are deducted from your balance.",
    "confirmBuyUser": "Buy {number} for {credits} credits/month? Credits are deducted from your balance.",
    "confirmBuyAdmin": "Buy {number}? Admin: no credits deducted — Twilio balance only (${price}/month).",
    "twilioKeysWaiting": "Waiting for Twilio keys + promo: add TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_AUTH_TOKEN to the Vercel project roamready-llm-proxy environment variables to unlock search/buy.",
    "twilioKeysReady": "Twilio keys attached. Search and buy deduct the Twilio balance only — no card is entered here.",
    "usedToday": "Used today: {used} min",
    "forwardingOn": "Forwarding on to ",
    "searching": "Searching…",
    "noNumbersFound": "No numbers found.",
    "balanceIs": "Balance: ",
    "voiceWebhook": "Voice webhook",
    "voiceConnection": "Voice connection",
    "copy": "Copy",
    "copied": "Copied",
    "copyFailed": "Copy failed",
    "phoneNumber": "Phone number (+1…)",
    "voice": "Voice",
    "previewVoice": "▶ Preview voice",
    "language": "Language",
    "greeting": "Welcome greeting",
    "greetingPlaceholder": "Hi, I'm Romy from RoamReady…",
    "savePhone": "Save phone setup",
    "twilioSetup": "Twilio setup",
    "guide1": "Upgrade Twilio with the promo code.",
    "guide2": "Buy a US number with promo balance.",
    "guide3": "Accept AI/ML addendum; set usage alerts.",
    "guide4": "Number → Voice → “A call comes in”: paste webhook URL above, HTTP POST, Save.",
    "guide5": "Tick the number in Purchased numbers to receive calls; test call.",
    "checkStatus": "Check system status",
    "waiting": "Waiting for a call…",
    "disconnected": "Dashboard disconnected — reconnecting…",
    "callOne": " call in progress",
    "callMany": " calls in progress",
    "call": "Call ",
    "live": "live",
    "ended": "ended",
    "caller": "Caller",
    "callerSpeaking": "Caller (speaking…)",
    "agent": "RoamReady agent",
    "callStarted": "Call started.",
    "interrupted": "Caller interrupted the agent.",
    "callEnded": "Call ended.",
    "loginToEdit": "Login to edit.",
    "signedIn": "Signed in.",
    "admin": "Admin.",
    "adminOnly": "Admin only.",
    "signingIn": "Signing in…",
    "loginGateText": "Sign in with Google to open the dashboard.",
    "thinking": "Agent is thinking…",
    "testFailed": "Test failed.",
    "saveFailed": "Save failed.",
    "checking": "Checking…",
    "noNumber": "No number yet.",
    "phoneUnavailable": "Phone setup status unavailable.",
    "configuredNumber": "Configured number: ",
    "number": "Number: ",
    "systemOk": "System OK",
    "agentMode": "agent mode",
    "storage": "storage",
    "maxCalls": "max concurrent calls",
    "systemFailed": "System check failed.",
    "users": "Users",
    "version": "version",
    "your": "Your",
    "system": "System"
  },
  "vi": {
    "tabbarLabel": "Các mục của bảng điều khiển",
    "menuLabel": "Menu",
    "menuLanguage": "Ngôn ngữ",
    "homeLabel": "Trang chủ",
    "tabLive": "Cuộc gọi",
    "tabPhone": "Cài đặt điện thoại",
    "tabBilling": "Thanh toán",
    "billingTitle": "Số dư credit",
    "billingIntro": "Nạp credit cho phút gọi. Thanh toán qua Polar; credit được cộng tự động sau khi thanh toán.",
    "billingBalance": "Số dư",
    "billingCredits": "credit",
    "billingHistory": "Hoạt động gần đây",
    "billingBuy": "Nạp",
    "billingSandbox": "Chế độ sandbox: chỉ thanh toán thử, không trừ tiền thật.",
    "autoTopUpTitle": "Tự động nạp",
    "autoTopUpIntro": "Tự trừ thẻ đã lưu khi số dư xuống ngưỡng bạn chọn. Tắt bất cứ lúc nào.",
    "autoTopUpEnable": "Bật tự động nạp",
    "autoTopUpThreshold": "Khi số dư bằng hoặc dưới (credits)",
    "autoTopUpPack": "Nạp gói",
    "autoTopUpSave": "Lưu tự động nạp",
    "autoTopUpSaved": "Đã lưu tự động nạp.",
    "autoTopUpNoCard": "Hãy nạp tay bằng thẻ một lần để Polar lưu thẻ, rồi mới bật tự động nạp.",
    "customTopUpLabel": "Hoặc nhập số tiền tùy chọn (USD, $5-$500)",
    "customTopUpBtn": "Nạp số tiền tùy chọn",
    "billingPortalBtn": "Lưu / cập nhật thẻ",
    "billingOverview": "Tổng quan",
    "billingTopUp": "Nạp credit",
    "billingAutoOn": "Tự động nạp đang bật: trừ gói {pack} khi số dư bằng hoặc dưới {threshold} credits.",
    "billingAutoOff": "Tự động nạp đang tắt.",
    "markupLabel": "Markup giá số cho user (%)",
    "markupSave": "Lưu markup",
    "markupSaved": "Đã lưu markup.",
    "billingCallRate": "Cuộc gọi: {rate} credits/phút · số dư đủ khoảng {minutes} phút.",
    "billingNotConfigured": "Thanh toán Polar chưa được cấu hình.",
    "billingSignIn": "Đăng nhập Google để nạp credit.",
    "tabUsers": "Người dùng",
    "tabSetting": "Cài đặt",
    "tabChat": "Chat",
    "tabEmail": "Email",
    "emailLeads": "Email khách chat",
    "emailLeadsNote": "Khách được nhắn 3 tin miễn phí trong chat popup trang chủ, sau đó để lại email để chat tiếp. Email thu được hiển thị tại đây.",
    "emailLeadsSearch": "Tìm theo email hoặc câu hỏi…",
    "emailLeadsEmpty": "Chưa có email nào. Email sẽ hiện ở đây khi khách để lại email trong chat trang chủ.",
    "emailLeadsLoading": "Đang tải danh sách email…",
    "emailLeadsTotal": "{n} email khách",
    "emailCopyAll": "Sao chép tất cả email",
    "emailExportCsv": "Xuất CSV",
    "emailCopied": "Đã sao chép.",
    "emailDelete": "Xóa",
    "emailCopy": "Sao chép",
    "emailSubmissions": "{n} lần gửi",
    "chatSetup": "Cài đặt chat trang chủ",
    "chatSetupNote": "Dạy chat popup trang chủ hiểu RoamReady: hồ sơ, quy tắc và tài liệu .md. Chat chỉ trả lời khách từ kiến thức này.",
    "chatName": "Tên chat",
    "chatRules": "Quy tắc chat",
    "chatRulesPlaceholder": "Quy tắc chat phải tuân theo…",
    "chatSummarize": "Tóm tắt tài liệu thành quy tắc",
    "saveChatRules": "Lưu quy tắc",
    "chatDocNote": "File .md và text (.txt, .csv, .json, .html), tối đa 512 KB mỗi file. Chưa hỗ trợ PDF.",
    "chatDocName": "Tên tài liệu",
    "chatDocTextPlaceholder": "…hoặc dán nội dung Markdown / tài liệu vào đây",
    "chatDocAdd": "Thêm tài liệu",
    "chatTry": "Thử chat trang chủ",
    "chatTestPlaceholder": "RoamReady làm gì?",
    "chatPasteFirst": "Hãy dán nội dung tài liệu trước.",
    "settingMenu": "Menu cài đặt",
    "usersSearch": "Tìm theo tên hoặc email…",
    "usersEmpty": "Không tìm thấy người dùng.",
    "usersLoading": "Đang tải người dùng…",
    "transferTitle": "Nạp credits cho user (từ số dư admin)",
    "transferEmail": "Email user",
    "transferAmount": "Số credits",
    "transferBtn": "Chuyển credits",
    "transferConfirm": "Chuyển {amount} credits từ số dư admin của anh cho {email}?",
    "transferDone": "Đã chuyển {amount} credits cho {email}. Số dư admin: {admin}. Số dư user: {user}.",
    "transferInvalid": "Nhập email user đã đăng ký và số credits nguyên (1–100.000).",
    "topUpUserBtn": "Nạp credit",
    "topUpUserTitle": "Nạp credit cho user",
    "topUpUserBalances": "Số dư user: {user} credits · Số dư admin: {admin} credits",
    "topUpUserInvalid": "Nhập số credits nguyên (1–100.000).",
    "topUpUserExceeds": "Số dư admin là {admin} credits — không đủ nạp {amount}.",
    "topUpAdminTitle": "Nạp credit cho admin",
    "topUpAdminBalances": "Số dư admin: {admin} credits",
    "topUpAdminPreview": "Số dư admin: {from} → {to} credits",
    "topUpAdminDone": "Đã nạp {amount} credits cho admin {email}. Số dư admin: {admin}.",
    "topUpDeductPreview": "Trừ từ số dư admin: {from} → {to} credits",
    "topUpSendCode": "Gửi mã xác minh",
    "topUpCodeLabel": "Mã xác minh",
    "topUpCodeHint": "Đã gửi mã 6 số về {email}. Nhập mã để xác nhận nạp credit. Mã hết hạn sau 10 phút.",
    "topUpCodeResend": "Gửi lại mã",
    "topUpCodeResendIn": "Gửi lại mã ({seconds}s)",
    "topUpCodeConfirm": "Xác nhận nạp",
    "topUpCodeInvalid": "Nhập mã 6 số trong email của anh.",
    "topUpCodeSent": "Đã gửi mã xác minh về {email}.",
    "topUpResendNotConfigured": "Xác minh email chưa được cấu hình (thiếu RESEND_API_KEY) — tạm dừng nạp credit.",
    "resetCreditsBtn": "Reset credit về 0",
    "resetCreditsTitle": "Reset credit về 0",
    "resetCreditsBody": "Reset {email} từ {balance} credits về 0? Credits bị xóa và KHÔNG được trả lại số dư admin.",
    "resetCreditsConfirm": "Reset về 0",
    "resetCreditsDone": "Đã reset {email} từ {previous} credits về 0. Số dư admin không đổi: {admin}.",
    "roleAdmin": "Admin",
    "roleUser": "Người dùng",
    "statusActive": "Hoạt động",
    "statusDisabled": "Đã khóa",
    "lastLogin": "Đăng nhập gần nhất",
    "loginCount": "{n} lần đăng nhập",
    "disableUser": "Khóa",
    "enableUser": "Mở khóa",
    "tabKnowledge": "Kiến thức",
    "knowledgeMenu": "Menu kiến thức",
    "websiteCrawl": "Quét website",
    "yourKnowledge": "Kiến thức của bạn",
    "systemKnowledge": "Kiến thức hệ thống — cuộc gọi thật",
    "aiAgent": "AI agent",
    "agentName": "Tên agent",
    "companyName": "Tên công ty",
    "address": "Địa chỉ",
    "website": "Website",
    "contactPhone": "Số điện thoại liên hệ",
    "greetingLabel": "Lời chào",
    "tone": "Giọng điệu trả lời",
    "toneFriendly": "Thân thiện",
    "toneProfessional": "Chuyên nghiệp",
    "toneConcise": "Ngắn gọn",
    "toneWarm": "Ấm áp, kiên nhẫn",
    "toneFormal": "Trang trọng",
    "toneCustom": "Tùy chỉnh",
    "toneCustomPlaceholder": "Hoặc nhập giọng điệu tùy chỉnh…",
    "replyLanguage": "Ngôn ngữ trả lời chính",
    "saveProfile": "Lưu hồ sơ",
    "saved": "Đã lưu.",
    "added": "Đã thêm.",
    "pagesAdded": "Đã thêm {n} trang quan trọng.",
    "crawlNote": "URL gốc: chỉ quét trang chủ + các trang quan trọng (giới thiệu, dịch vụ, giá, liên hệ, điều khoản…). URL một trang cụ thể thì quét đúng trang đó.",
    "museReview": "Muse kiểm tra",
    "inboxEmpty": "Chưa gửi website nào. Thêm URL ở trên — Muse kiểm tra và báo lại tại đây.",
    "inboxScanning": "Đang quét…",
    "inboxPending": "Chờ Muse kiểm tra",
    "inboxReviewed": "Muse đã kiểm tra",
    "inboxFailed": "Quét thất bại",
    "inboxPages": "{n} trang · {chars} ký tự",
    "exportKnowledge": "Xuất để kiểm tra",
    "exportIncludeText": "Kèm nội dung tài liệu",
    "exportNote": "Tải hồ sơ agent, bản tổng hợp công ty và danh sách nguồn — gửi file cho Muse/Ella kiểm tra. Không có token hay dữ liệu user khác.",
    "deleted": "Đã xóa.",
    "documents": "Tài liệu",
    "uploadDoc": "Tải lên",
    "pdfNote": "File văn bản (.txt, .md, .csv, .json, .html), tối đa 512 KB. Chưa hỗ trợ PDF.",
    "docUrl": "URL tài liệu",
    "addUrl": "Thêm URL",
    "noDocs": "Chưa có tài liệu nào.",
    "deleteDoc": "Xóa",
    "recrawl": "Quét lại",
    "chars": "ký tự",
    "sourceFile": "File",
    "sourceUrl": "URL",
    "summarize": "Tóm tắt",
    "summary": "Bản tóm tắt",
    "saveSummary": "Lưu tóm tắt",
    "summaryPlaceholder": "Bản tóm tắt agent dùng để trả lời…",
    "summaryUpdated": "Tóm tắt cập nhật",
    "noSummary": "Chưa có tóm tắt.",
    "tryAgent": "Thử agent",
    "chooseFile": "Hãy chọn file trước.",
    "fileTooLarge": "File lớn hơn 512 KB.",
    "calls": "Cuộc gọi",
    "noCalls": "Chưa có cuộc gọi nào.",
    "transcript": "Nội dung cuộc gọi trực tiếp",
    "callSummaryTitle": "Tóm tắt cuộc gọi",
    "callSummaryBtn": "Tóm tắt bằng AI",
    "callSummaryLoading": "Đang tóm tắt…",
    "callSummaryEmpty": "Tóm tắt hiện ở đây sau cuộc gọi, hoặc bấm Tóm tắt.",
    "noTranscript": "Chưa có nội dung cuộc gọi.",
    "askAgent": "Hỏi agent",
    "testPlaceholder": "Giờ mở cửa của công ty là mấy giờ?",
    "phoneSetup": "Cài đặt số điện thoại",
    "phoneMenu": "Menu cài đặt số điện thoại",
    "phoneMenuClose": "Đóng menu",
    "phoneOverview": "Tổng quan số điện thoại",
    "phoneHours": "Giờ hoạt động và múi giờ",
    "phoneLimitsBudget": "Giới hạn và ngân sách phút",
    "phoneSpam": "Chặn spam",
    "phoneTestCheck": "Gọi thử và kiểm tra hệ thống",
    "buyTrialBlocked": "Số dư không đủ",
    "buyInsufficientBlocked": "Số dư không đủ",
    "buyingNumber": "Đang kiểm tra số dư và mua số…",
    "confirmBuyAction": "Xác nhận mua",
    "cancelBuy": "Hủy",
    "buyFailed": "Mua số thất bại. Anh thử lại giúp em.",
    "numberUnavailable": "Số tạm thời chưa khả dụng. Vui lòng thử lại sau.",
    "renewalWarn": "Gia hạn: {credits} credit sẽ bị trừ vào {date}. Hãy đảm bảo số dư đủ.",
    "autoRenewOn": "Tự gia hạn: Bật",
    "autoRenewOff": "Tự gia hạn: Tắt (số sẽ bị nhả vào {date})",
    "renewalGrace": "Gia hạn chưa thanh toán: cần {credits} credit ngay, nếu không số này sẽ bị nhả sau thời gian ân hạn.",
    "numberCap": "Bạn đã có {max} số. Liên hệ hỗ trợ để thêm số.",
    "notEnoughCredits": "Không đủ credit: số này giá {credits} credit, số dư của bạn là {balance}. Hãy nạp thêm trong Billing.",
    "ownedNumbers": "Số đã mua",
    "refreshOwned": "Làm mới",
    "noOwnedNumbers": "Chưa mua số nào. Sang mục Tìm và mua số trước.",
    "receivingCalls": "Đang nhận cuộc gọi của khách",
    "selectInbound": "Nhận cuộc gọi đến số này",
    "goFindNumber": "Tìm và mua số",
    "smsTitle": "SMS",
    "smsRateNote": "SMS: nhận 2 credits/segment (mọi quốc gia) · gửi: Mỹ/Canada 3 credits/segment, nước khác theo quốc gia đích (vd Anh 12, Đức 23, Việt Nam 58 credits/segment). Bộ đếm hiện đúng số credits trước khi gửi. 1 segment = 160 ký tự GSM hoặc 70 ký tự có dấu/emoji.",
    "smsA2pNote": "Số local Mỹ cần đăng ký A2P 10DLC trước khi gửi cho khách ở Mỹ.",
    "smsFrom": "Từ số",
    "smsTo": "Đến số",
    "smsMessage": "Nội dung",
    "smsSend": "Gửi SMS",
    "smsSending": "Đang gửi…",
    "smsSent": "Đã gửi SMS · {segments} segment · {credits} credits. Số dư {balance} credits.",
    "smsCounter": "{chars}/{limit} ký tự · {segments} segment · {credits} credits",
    "smsNoNumber": "Hãy mua số có SMS trước để gửi tin nhắn.",
    "smsInboxEmpty": "Chưa có SMS nào. Tin nhận và tin đã gửi sẽ hiện tại đây.",
    "smsIn": "Đã nhận",
    "smsOut": "Đã gửi",
    "smsMeta": "{segments} segment · {credits} credits",
    "tabMessages": "Tin nhắn",
    "allMessages": "Tất cả tin nhắn",
    "inboxTab": "Nhận tin nhắn",
    "filterAll": "Tất cả",
    "allMessagesEmpty": "Chưa có tin nhắn nào. Tin SMS và WhatsApp đến sẽ hiện tại đây.",
    "smsDelete": "Xóa SMS",
    "smsDeleteConfirm": "Xóa tất cả tin SMS trong hộp thư đến? Tin WhatsApp vẫn được giữ.",
    "smsDeleting": "Đang xóa…",
    "smsDeleted": "Đã xóa {count} tin SMS. Credits không thay đổi.",
    "messagesMovedNote": "Tin SMS và WhatsApp nằm ở mục Tin nhắn.",
    "smsCodeBadge": "Mã xác thực",
    "smsCodeCopy": "Sao chép mã",
    "smsCodeCopied": "Đã chép",
    "waRateNote": "Gửi WhatsApp tính credits như SMS theo quốc gia đích. Tin WhatsApp đến hiện ở dưới.",
    "waSend": "Gửi WhatsApp",
    "waSending": "Đang gửi…",
    "waSent": "Đã gửi WhatsApp · {credits} credits. Số dư {balance} credits.",
    "waInboxEmpty": "Chưa có tin WhatsApp nào. Tin gửi tới số WhatsApp của anh sẽ hiện tại đây.",
    "waNoSender": "Chưa đăng ký WhatsApp sender — đăng ký số trong Twilio mới gửi được. Tin đến vẫn hiện ở dưới.",
    "waSenderIs": "Số WhatsApp gửi: {number}",
    "billingSmsRate": "SMS: nhận {inbound} credits/segment (mọi quốc gia) · gửi từ {outbound} credits/segment (Mỹ/Canada), nước khác theo quốc gia đích.",
    "useThisNumber": "Dùng cho RoamReady",
    "confirmUseNumber": "Dùng {number} làm số RoamReady và gắn webhook thoại về RoamReady?",
    "ownedLoading": "Đang tải số đã mua…",
    "ownedPurchased": "Ngày mua",
    "ownedOwnedFor": "Đã sở hữu",
    "ownedDays": "{n} ngày",
    "ownedToday": "hôm nay",
    "ownedRenewal": "Gia hạn tiếp theo (ước tính)",
    "ownedRent": "Giá thuê",
    "ownedWebhook": "Webhook thoại",
    "ownedNoWebhook": "chưa gắn",
    "ownedLastCall": "Cuộc gọi gần nhất",
    "ownedNoCalls": "Chưa có cuộc gọi ghi nhận",
    "ownedCalls": "{n} cuộc gọi",
    "ownedMinutes": "tổng {n} phút",
    "ownedUpdated": "Cập nhật cấu hình",
    "findBuyNumber": "Tìm & mua số Twilio",
    "creditsRequiredForSearch": "Bạn cần nạp credits trước khi tìm kiếm số điện thoại. Số dư hiện tại của bạn là {balance} credits.",
    "creditsReadyForSearch": "Số dư của bạn là {balance} credits. Bạn có thể tìm số ngay; credits chỉ bị trừ khi bạn mua số.",
    "topUpCredits": "Nạp credits",
    "waPopupNote": "Hiển thị nút popup chat WhatsApp của Romy ở góc phải dưới dashboard cho user đã đăng nhập.",
    "waPopupToggle": "Popup chat WhatsApp",
    "waPopupOn": "Popup đang bật — user đăng nhập sẽ thấy nút logo.",
    "waPopupOff": "Popup đang tắt — nút logo bị ẩn với mọi người.",
    "aiSetupIntro": "Tự động điền form từ website của bạn.",
    "aiSetupWebsite": "Website công ty (https://…)",
    "aiSetupProduct": "Sản phẩm/dịch vụ trong một dòng (không bắt buộc)",
    "aiSetupDraftBtn": "Soạn setup cho tôi",
    "aiSetupWorking": "Đang đọc website và soạn bản nháp… có thể mất tới một phút.",
    "aiSetupReadyRendered": "Bản nháp xong — em đã đọc trực tiếp website JavaScript của anh. Kiểm tra, sửa nếu cần, rồi áp dụng.",
    "aiSetupReady": "Bản nháp xong từ {pages} trang. Kiểm tra, sửa nếu cần, rồi áp dụng.",
    "aiSetupApply": "Áp dụng vào webapp",
    "aiSetupApplying": "Đang áp dụng…",
    "aiSetupDone": "Xong. Hồ sơ Knowledge, bản tóm tắt và tài liệu website đã lưu. Mở tab Knowledge để xem lại hoặc test agent.",
    "aiSetupBack": "Quay lại",
    "romyWaiting": "Đang chờ kết nối WhatsApp",
    "romyConnected": "WhatsApp đã kết nối",
    "romyJoinStep": "Lần đầu: gửi \"{join}\" trước.",
    "romyScanQr": "Quét mã để kết nối WhatsApp.",
    "romyYourCode": "Mã liên kết của bạn",
    "romyCodeNote": "Hết hạn sau 10 phút",
    "romyOpenWa": "Mở WhatsApp trên máy này",
    "romyNewCode": "Lấy mã QR mới",
    "romyLoading": "Đang tải…",
    "romyError": "Không tải được. Vui lòng thử lại.",
    "romyConnectedMsg": "Đã kết nối ({phone}).",
    "romyChipSetup": "Tự động điền form",
    "romyChipLive": "Kiểm tra cuộc gọi live",
    "romyChipCredits": "Nạp credits",
    "romySetupReply": "Anh gửi website công ty qua WhatsApp, em sẽ soạn nháp setup để anh duyệt tại đây.",
    "romyLiveReply": "Hiện có {n} cuộc gọi đang live.",
    "romyLiveNone": "Hiện không có cuộc gọi nào đang live. Có việc cần chú ý, em sẽ nhắn qua WhatsApp.",
    "romyCreditsReply": "Số dư của anh là {balance} credits. Em đã mở Billing > Top up cho anh.",
    "romyUnlink": "Ngắt kết nối WhatsApp",
    "creditsSearchAdminNote": "User cần nạp credits trước khi tìm kiếm số điện thoại. Tài khoản admin của bạn được miễn để quản lý số hệ thống. Số dư của bạn là {balance} credits.",
    "country": "Quốc gia",
    "areaCode": "Đầu số quốc gia / mã vùng",
    "numberCapability": "Tính năng số",
    "capabilityBoth": "Voice + SMS",
    "capabilityVoice": "Voice (thoại)",
    "capabilitySms": "SMS (tin nhắn)",
    "prettyNumber": "Số đẹp",
    "overlaySuggestion": "Mã vùng này đã hết số. Thử mã vùng phủ {codes}, hoặc xóa đầu số để xem số toll-free và số đẹp.",
    "searchNumbers": "Tìm số",
    "prevPage": "‹ Trước",
    "nextPage": "Sau ›",
    "pageOf": "Trang {page}/{pages} · {total} số",
    "prefixHint": "Gõ +1, 84, +1 415, +84 24…",
    "checkBalance": "Kiểm tra số dư",
    "callForwarding": "Chuyển hướng cuộc gọi",
    "forwardingEnabled": "Bật chuyển hướng cuộc gọi",
    "forwardingNumber": "Số nhận chuyển hướng (+…)",
    "forwardOnZero": "Khách bấm phím 0",
    "forwardOnHuman": "Khách yêu cầu gặp người thật / agent không trả lời được",
    "forwardAfterHours": "Ngoài giờ làm việc",
    "alwaysOn24x7": "AI agent hoạt động 24/24",
    "alwaysOn24x7Hint": "Romy nghe máy mọi giờ — bỏ qua giờ làm việc và hành vi ngoài giờ.",
    "businessStart": "Giờ bắt đầu",
    "businessEnd": "Giờ kết thúc",
    "timezone": "Múi giờ",
    "timezoneSearch": "Tìm thành phố / múi giờ…",
    "timezoneNow": "Giờ hiện tại ở đó: {time}",
    "outsideHoursAction": "Hành vi ngoài giờ",
    "actionForward": "Chuyển tới người thật",
    "actionVoicemail": "Hộp thư thoại (ghi âm)",
    "actionMessage": "Lời nhắn rồi kết thúc",
    "forwardingMessage": "Lời nhắn trước khi chuyển",
    "voicemailMessage": "Lời nhắn ngoài giờ / hộp thư thoại",
    "callLimits": "Giới hạn cuộc gọi & bảo vệ chi phí",
    "maxDuration": "Thời lượng tối đa mỗi cuộc, giây (60–600)",
    "maxConcurrent": "Số cuộc đồng thời tối đa (1–20)",
    "ratePerHour": "Cuộc/giờ theo người gọi (1–20)",
    "dailyMinuteCap": "Ngưỡng phút gọi/ngày (0 = tắt)",
    "blocklist": "Số bị chặn (mỗi dòng một số)",
    "priorityList": "Số ưu tiên (mỗi dòng một số)",
    "browserTestCall": "Gọi thử từ trình duyệt",
    "browserCall": "Gọi từ trình duyệt",
    "browserCallWaiting": "Chờ số Twilio / mã promo.",
    "callForwarded": "Đã chuyển cuộc gọi tới người thật",
    "buyNumber": "Mua",
    "perMonth": "/tháng",
    "priceUnknown": "giá chưa rõ", "priceEstimated": " (ước tính)",
    "confirmBuyUnknown": "Mua {number}? Giá chưa rõ — tìm lại để xem giá credit.",
    "confirmBuy": "Mua {number} với {credits} credits/tháng (giá gốc ${price} + markup {markup}%)? Credit sẽ trừ vào số dư của anh.",
    "confirmBuyUser": "Mua {number} với {credits} credits/tháng? Credit sẽ trừ vào số dư của anh.",
    "confirmBuyAdmin": "Mua {number}? Admin: không trừ credits — chỉ trừ số dư Twilio (${price}/tháng).",
    "twilioKeysWaiting": "Chờ gắn khóa Twilio + promo: thêm TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET và TWILIO_AUTH_TOKEN vào biến môi trường của dự án Vercel roamready-llm-proxy để mở tìm/mua số.",
    "twilioKeysReady": "Đã gắn khóa Twilio. Tìm/mua số chỉ trừ số dư Twilio — không nhập thẻ ở đây.",
    "usedToday": "Đã dùng hôm nay: {used} phút",
    "forwardingOn": "Đang chuyển hướng tới ",
    "searching": "Đang tìm…",
    "noNumbersFound": "Không tìm thấy số.",
    "balanceIs": "Số dư: ",
    "voiceWebhook": "Webhook cuộc gọi",
    "voiceConnection": "Kết nối giọng nói",
    "copy": "Sao chép",
    "copied": "Đã sao chép",
    "copyFailed": "Sao chép thất bại",
    "phoneNumber": "Số điện thoại (+1…)",
    "voice": "Giọng đọc",
    "previewVoice": "▶ Nghe thử giọng",
    "language": "Ngôn ngữ",
    "greeting": "Lời chào mở đầu",
    "greetingPlaceholder": "Xin chào, đây là RoamReady…",
    "savePhone": "Lưu cài đặt điện thoại",
    "twilioSetup": "Cài đặt Twilio",
    "guide1": "Nâng cấp Twilio bằng mã promo.",
    "guide2": "Mua số Mỹ bằng tiền promo.",
    "guide3": "Chấp nhận điều khoản AI/ML; đặt cảnh báo chi tiêu.",
    "guide4": "Số điện thoại → Voice → “A call comes in”: dán webhook ở trên, HTTP POST, Lưu.",
    "guide5": "Tích chọn số trong Số đã mua để nhận cuộc gọi; gọi thử.",
    "checkStatus": "Kiểm tra trạng thái hệ thống",
    "waiting": "Đang chờ cuộc gọi…",
    "disconnected": "Bảng điều khiển mất kết nối — đang nối lại…",
    "callOne": " cuộc gọi đang diễn ra",
    "callMany": " cuộc gọi đang diễn ra",
    "call": "Cuộc gọi ",
    "live": "đang gọi",
    "ended": "đã kết thúc",
    "caller": "Người gọi",
    "callerSpeaking": "Người gọi (đang nói…)",
    "agent": "Agent RoamReady",
    "callStarted": "Cuộc gọi bắt đầu.",
    "interrupted": "Người gọi đã ngắt lời agent.",
    "callEnded": "Cuộc gọi kết thúc.",
    "loginToEdit": "Đăng nhập để chỉnh sửa.",
    "signedIn": "Đã đăng nhập.",
    "admin": "Quản trị viên.",
    "adminOnly": "Chỉ quản trị viên.",
    "signingIn": "Đang đăng nhập…",
    "loginGateText": "Đăng nhập bằng Google để mở bảng điều khiển.",
    "thinking": "Agent đang suy nghĩ…",
    "testFailed": "Thử thất bại.",
    "saveFailed": "Lưu thất bại.",
    "checking": "Đang kiểm tra…",
    "noNumber": "Chưa có số.",
    "phoneUnavailable": "Không lấy được trạng thái cài đặt điện thoại.",
    "configuredNumber": "Số đã cấu hình: ",
    "number": "Số: ",
    "systemOk": "Hệ thống tốt",
    "agentMode": "chế độ agent",
    "storage": "lưu trữ",
    "maxCalls": "số cuộc gọi cùng lúc tối đa",
    "systemFailed": "Kiểm tra hệ thống thất bại.",
    "users": "Người dùng",
    "version": "phiên bản",
    "your": "Của bạn",
    "system": "Hệ thống"
  },
  "ja": {
    "tabbarLabel": "ダッシュボードのセクション",
    "tabLive": "ライブ通話",
    "tabPhone": "電話設定",
    "tabKnowledge": "ナレッジ",
    "yourKnowledge": "あなたのナレッジ",
    "systemKnowledge": "システムナレッジ — 実際の電話",
    "aiAgent": "AIエージェント",
    "agentName": "エージェント名",
    "companyName": "会社名",
    "address": "住所",
    "website": "ウェブサイト",
    "contactPhone": "連絡先電話番号",
    "greetingLabel": "挨拶",
    "tone": "返答のトーン",
    "toneFriendly": "フレンドリー",
    "toneProfessional": "プロフェッショナル",
    "toneConcise": "簡潔",
    "toneWarm": "温かく丁寧",
    "toneFormal": "フォーマル",
    "toneCustom": "カスタム",
    "toneCustomPlaceholder": "またはカスタムトーンを入力…",
    "replyLanguage": "主な返答言語",
    "saveProfile": "プロフィールを保存",
    "saved": "保存しました。",
    "added": "追加しました。",
    "pagesAdded": "重要なページを{n}件追加しました。",
    "crawlNote": "サイトのルートURLでは、ホームページと重要なページ（会社概要、サービス、料金、連絡先、規約など）のみを取得します。特定ページのURLではそのページのみ取得します。",
    "exportKnowledge": "レビュー用エクスポート",
    "exportIncludeText": "ドキュメント本文を含める",
    "exportNote": "エージェント情報、会社サマリー、ソース一覧をダウンロードします。ファイルをClaude/Ellaに送って確認できます。トークンや他ユーザーのデータは含まれません。",
    "deleted": "削除しました。",
    "documents": "ドキュメント",
    "uploadDoc": "アップロード",
    "pdfNote": "テキストファイル（.txt, .md, .csv, .json, .html）、最大512 KB。PDFは未対応です。",
    "docUrl": "ドキュメントURL",
    "addUrl": "URLを追加",
    "noDocs": "ドキュメントはまだありません。",
    "deleteDoc": "削除",
    "recrawl": "再クロール",
    "chars": "文字",
    "sourceFile": "ファイル",
    "sourceUrl": "URL",
    "summarize": "要約する",
    "summary": "要約",
    "saveSummary": "要約を保存",
    "summaryPlaceholder": "エージェントが回答に使う要約…",
    "summaryUpdated": "要約の更新",
    "noSummary": "要約はまだありません。",
    "tryAgent": "エージェントを試す",
    "chooseFile": "まずファイルを選んでください。",
    "fileTooLarge": "ファイルが512 KBを超えています。",
    "calls": "通話",
    "noCalls": "通話はまだありません。",
    "transcript": "ライブ文字起こし",
    "noTranscript": "文字起こしはまだありません。",
    "askAgent": "エージェントに聞く",
    "testPlaceholder": "営業時間を教えてください",
    "phoneSetup": "電話番号設定",
    "findBuyNumber": "Find & buy a Twilio number",
    "country": "Country",
    "areaCode": "Calling code / area prefix",
    "searchNumbers": "Search numbers",
    "checkBalance": "Check balance",
    "callForwarding": "Call forwarding",
    "forwardingEnabled": "Enable call forwarding",
    "forwardingNumber": "Forward to number (+…)",
    "forwardOnZero": "Caller presses 0",
    "forwardOnHuman": "Caller asks for a human / agent cannot answer",
    "forwardAfterHours": "Outside business hours",
    "businessStart": "Business start",
    "businessEnd": "Business end",
    "timezone": "Timezone",
    "outsideHoursAction": "Outside-hours action",
    "actionForward": "Forward to human",
    "actionVoicemail": "Voicemail (record)",
    "actionMessage": "Message then hang up",
    "forwardingMessage": "Message before forwarding",
    "voicemailMessage": "Outside-hours / voicemail message",
    "callLimits": "Call limits & cost guard",
    "maxDuration": "Max call seconds (60–600)",
    "maxConcurrent": "Max concurrent calls (1–20)",
    "ratePerHour": "Calls/hour per caller (1–20)",
    "dailyMinuteCap": "Daily minute cap (0 = off)",
    "blocklist": "Blocked numbers (one per line)",
    "priorityList": "Priority numbers (one per line)",
    "browserTestCall": "Browser test call",
    "browserCall": "Call from browser",
    "browserCallWaiting": "Waiting for Twilio number / promo.",
    "callForwarded": "Call forwarded to a human",
    "buyNumber": "Buy",
    "perMonth": "/month",
    "confirmBuy": "Buy {number} for {credits} credits/month (base ${price} + {markup}% markup)? Credits are deducted from your balance.",
    "confirmBuyUser": "Buy {number} for {credits} credits/month? Credits are deducted from your balance.",
    "twilioKeysWaiting": "Waiting for Twilio keys + promo: add TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_AUTH_TOKEN to the Vercel project roamready-llm-proxy environment variables to unlock search/buy.",
    "twilioKeysReady": "Twilio keys attached. Search and buy deduct the Twilio balance only — no card is entered here.",
    "usedToday": "Used today: {used} min",
    "forwardingOn": "Forwarding on to ",
    "searching": "Searching…",
    "noNumbersFound": "No numbers found.",
    "balanceIs": "Balance: ",
    "voiceWebhook": "音声Webhook",
    "voiceConnection": "音声接続",
    "copy": "コピー",
    "copied": "コピーしました",
    "copyFailed": "コピー失敗",
    "phoneNumber": "電話番号（+1…）",
    "voice": "音声",
    "previewVoice": "▶ 音声を試聴",
    "language": "言語",
    "greeting": "ウェルカム挨拶",
    "greetingPlaceholder": "こんにちは、RoamReadyです…",
    "savePhone": "電話設定を保存",
    "twilioSetup": "Twilio設定",
    "guide1": "プロモコードでTwilioをアップグレード。",
    "guide2": "プロモ残高で米国番号を購入。",
    "guide3": "AI/ML規約に同意し、使用量アラートを設定。",
    "guide4": "番号 → Voice →「A call comes in」：上のWebhook URLを貼り、HTTP POSTで保存。",
    "guide5": "上の番号を保存してテスト通話。",
    "checkStatus": "システム状態を確認",
    "waiting": "通話を待っています…",
    "disconnected": "ダッシュボード切断 — 再接続中…",
    "callOne": " 件の通話中",
    "callMany": " 件の通話中",
    "call": "通話 ",
    "live": "通話中",
    "ended": "終了",
    "caller": "発信者",
    "callerSpeaking": "発信者（話し中…）",
    "agent": "RoamReadyエージェント",
    "callStarted": "通話開始。",
    "interrupted": "発信者がエージェントを遮りました。",
    "callEnded": "通話終了。",
    "loginToEdit": "編集するにはログイン。",
    "signedIn": "ログイン済み。",
    "admin": "管理者。",
    "adminOnly": "管理者のみ。",
    "signingIn": "ログイン中…",
    "loginGateText": "ダッシュボードを開くにはGoogleでログインしてください。",
    "thinking": "エージェントが考え中…",
    "testFailed": "テスト失敗。",
    "saveFailed": "保存失敗。",
    "checking": "確認中…",
    "noNumber": "番号はまだありません。",
    "phoneUnavailable": "電話設定の状態を取得できません。",
    "configuredNumber": "設定済み番号： ",
    "number": "番号： ",
    "systemOk": "システム正常",
    "agentMode": "エージェントモード",
    "storage": "ストレージ",
    "maxCalls": "最大同時通話数",
    "systemFailed": "システム確認失敗。",
    "tabSetting": "設定",
    "settingMenu": "設定メニュー",
    "users": "ユーザー",
    "version": "バージョン",
    "your": "あなた",
    "system": "システム"
  },
  "ko": {
    "tabbarLabel": "대시보드 섹션",
    "tabLive": "실시간 통화",
    "tabPhone": "전화 설정",
    "tabKnowledge": "지식",
    "yourKnowledge": "내 지식",
    "systemKnowledge": "시스템 지식 — 실제 전화",
    "aiAgent": "AI 에이전트",
    "agentName": "에이전트 이름",
    "companyName": "회사 이름",
    "address": "주소",
    "website": "웹사이트",
    "contactPhone": "연락 전화번호",
    "greetingLabel": "인사말",
    "tone": "답변 톤",
    "toneFriendly": "친근하게",
    "toneProfessional": "전문적으로",
    "toneConcise": "간결하게",
    "toneWarm": "따뜻하고 인내심 있게",
    "toneFormal": "격식 있게",
    "toneCustom": "사용자 지정",
    "toneCustomPlaceholder": "또는 원하는 톤을 입력…",
    "replyLanguage": "주 답변 언어",
    "saveProfile": "프로필 저장",
    "saved": "저장됨.",
    "added": "추가됨.",
    "pagesAdded": "중요 페이지 {n}개를 추가했습니다.",
    "crawlNote": "사이트 루트 URL은 홈페이지와 중요 페이지(소개, 서비스, 가격, 연락처, 약관 등)만 가져옵니다. 특정 페이지 URL은 해당 페이지만 가져옵니다.",
    "exportKnowledge": "검토용 내보내기",
    "exportIncludeText": "문서 본문 포함",
    "exportNote": "에이전트 프로필, 회사 요약, 소스 목록을 다운로드합니다. 파일을 Claude/Ella에게 보내 검토하세요. 토큰이나 다른 사용자 데이터는 없습니다.",
    "deleted": "삭제됨.",
    "documents": "문서",
    "uploadDoc": "업로드",
    "pdfNote": "텍스트 파일(.txt, .md, .csv, .json, .html), 최대 512 KB. PDF는 아직 지원되지 않습니다.",
    "docUrl": "문서 URL",
    "addUrl": "URL 추가",
    "noDocs": "아직 문서가 없습니다.",
    "deleteDoc": "삭제",
    "recrawl": "다시 크롤링",
    "chars": "자",
    "sourceFile": "파일",
    "sourceUrl": "URL",
    "summarize": "요약하기",
    "summary": "요약",
    "saveSummary": "요약 저장",
    "summaryPlaceholder": "에이전트가 답변에 사용하는 요약…",
    "summaryUpdated": "요약 업데이트",
    "noSummary": "아직 요약이 없습니다.",
    "tryAgent": "에이전트 테스트",
    "chooseFile": "먼저 파일을 선택하세요.",
    "fileTooLarge": "파일이 512 KB보다 큽니다.",
    "calls": "통화",
    "noCalls": "아직 통화가 없습니다.",
    "transcript": "실시간 대화 기록",
    "noTranscript": "아직 대화 기록이 없습니다.",
    "askAgent": "에이전트에게 묻기",
    "testPlaceholder": "영업 시간이 어떻게 되나요?",
    "phoneSetup": "전화번호 설정",
    "findBuyNumber": "Find & buy a Twilio number",
    "country": "Country",
    "areaCode": "Calling code / area prefix",
    "searchNumbers": "Search numbers",
    "checkBalance": "Check balance",
    "callForwarding": "Call forwarding",
    "forwardingEnabled": "Enable call forwarding",
    "forwardingNumber": "Forward to number (+…)",
    "forwardOnZero": "Caller presses 0",
    "forwardOnHuman": "Caller asks for a human / agent cannot answer",
    "forwardAfterHours": "Outside business hours",
    "businessStart": "Business start",
    "businessEnd": "Business end",
    "timezone": "Timezone",
    "outsideHoursAction": "Outside-hours action",
    "actionForward": "Forward to human",
    "actionVoicemail": "Voicemail (record)",
    "actionMessage": "Message then hang up",
    "forwardingMessage": "Message before forwarding",
    "voicemailMessage": "Outside-hours / voicemail message",
    "callLimits": "Call limits & cost guard",
    "maxDuration": "Max call seconds (60–600)",
    "maxConcurrent": "Max concurrent calls (1–20)",
    "ratePerHour": "Calls/hour per caller (1–20)",
    "dailyMinuteCap": "Daily minute cap (0 = off)",
    "blocklist": "Blocked numbers (one per line)",
    "priorityList": "Priority numbers (one per line)",
    "browserTestCall": "Browser test call",
    "browserCall": "Call from browser",
    "browserCallWaiting": "Waiting for Twilio number / promo.",
    "callForwarded": "Call forwarded to a human",
    "buyNumber": "Buy",
    "perMonth": "/month",
    "confirmBuy": "Buy {number} for {credits} credits/month (base ${price} + {markup}% markup)? Credits are deducted from your balance.",
    "confirmBuyUser": "Buy {number} for {credits} credits/month? Credits are deducted from your balance.",
    "twilioKeysWaiting": "Waiting for Twilio keys + promo: add TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_AUTH_TOKEN to the Vercel project roamready-llm-proxy environment variables to unlock search/buy.",
    "twilioKeysReady": "Twilio keys attached. Search and buy deduct the Twilio balance only — no card is entered here.",
    "usedToday": "Used today: {used} min",
    "forwardingOn": "Forwarding on to ",
    "searching": "Searching…",
    "noNumbersFound": "No numbers found.",
    "balanceIs": "Balance: ",
    "voiceWebhook": "음성 웹훅",
    "voiceConnection": "음성 연결",
    "copy": "복사",
    "copied": "복사됨",
    "copyFailed": "복사 실패",
    "phoneNumber": "전화번호(+1…)",
    "voice": "음성",
    "previewVoice": "▶ 음성 미리듣기",
    "language": "언어",
    "greeting": "환영 인사말",
    "greetingPlaceholder": "안녕하세요, RoamReady입니다…",
    "savePhone": "전화 설정 저장",
    "twilioSetup": "Twilio 설정",
    "guide1": "프로모 코드로 Twilio 업그레이드.",
    "guide2": "프로모 잔액으로 미국 번호 구매.",
    "guide3": "AI/ML 약관 동의, 사용량 알림 설정.",
    "guide4": "번호 → Voice → “A call comes in”: 위 웹훅 URL 붙여넣기, HTTP POST, 저장.",
    "guide5": "위 번호를 저장하고 테스트 통화.",
    "checkStatus": "시스템 상태 확인",
    "waiting": "통화를 기다리는 중…",
    "disconnected": "대시보드 연결 끊김 — 재연결 중…",
    "callOne": "개 통화 진행 중",
    "callMany": "개 통화 진행 중",
    "call": "통화 ",
    "live": "통화 중",
    "ended": "종료됨",
    "caller": "발신자",
    "callerSpeaking": "발신자(말하는 중…)",
    "agent": "RoamReady 에이전트",
    "callStarted": "통화 시작.",
    "interrupted": "발신자가 에이전트 말을 끊었습니다.",
    "callEnded": "통화 종료.",
    "loginToEdit": "편집하려면 로그인하세요.",
    "signedIn": "로그인됨.",
    "admin": "관리자.",
    "adminOnly": "관리자 전용.",
    "signingIn": "로그인 중…",
    "loginGateText": "대시보드를 열려면 Google로 로그인하세요.",
    "thinking": "에이전트가 생각 중…",
    "testFailed": "테스트 실패.",
    "saveFailed": "저장 실패.",
    "checking": "확인 중…",
    "noNumber": "아직 번호가 없습니다.",
    "phoneUnavailable": "전화 설정 상태를 불러올 수 없습니다.",
    "configuredNumber": "설정된 번호: ",
    "number": "번호: ",
    "systemOk": "시스템 정상",
    "agentMode": "에이전트 모드",
    "storage": "스토리지",
    "maxCalls": "최대 동시 통화",
    "systemFailed": "시스템 확인 실패.",
    "tabSetting": "설정",
    "settingMenu": "설정 메뉴",
    "users": "사용자",
    "version": "버전",
    "your": "내",
    "system": "시스템"
  },
  "zh": {
    "tabbarLabel": "仪表板栏目",
    "tabLive": "实时通话",
    "tabPhone": "电话设置",
    "tabKnowledge": "知识库",
    "yourKnowledge": "您的知识库",
    "systemKnowledge": "系统知识库 — 真实电话",
    "aiAgent": "AI 智能体",
    "agentName": "智能体名称",
    "companyName": "公司名称",
    "address": "地址",
    "website": "网站",
    "contactPhone": "联系电话",
    "greetingLabel": "问候语",
    "tone": "回复语气",
    "toneFriendly": "友好",
    "toneProfessional": "专业",
    "toneConcise": "简洁",
    "toneWarm": "温暖耐心",
    "toneFormal": "正式",
    "toneCustom": "自定义",
    "toneCustomPlaceholder": "或输入自定义语气…",
    "replyLanguage": "主要回复语言",
    "saveProfile": "保存资料",
    "saved": "已保存。",
    "added": "已添加。",
    "pagesAdded": "已添加 {n} 个重要页面。",
    "crawlNote": "网站根 URL 只抓取首页和重要页面（关于、服务、价格、联系、条款等）；具体页面 URL 只抓取该页。",
    "exportKnowledge": "导出以供检查",
    "exportIncludeText": "包含文档正文",
    "exportNote": "下载 agent 档案、公司摘要和来源列表——把文件发给 Muse/Ella 检查。不含 token 或其他用户数据。",
    "deleted": "已删除。",
    "documents": "文档",
    "uploadDoc": "上传",
    "pdfNote": "文本文件（.txt、.md、.csv、.json、.html），最大 512 KB。暂不支持 PDF。",
    "docUrl": "文档 URL",
    "addUrl": "添加 URL",
    "noDocs": "暂无文档。",
    "deleteDoc": "删除",
    "recrawl": "重新抓取",
    "chars": "字符",
    "sourceFile": "文件",
    "sourceUrl": "URL",
    "summarize": "生成摘要",
    "summary": "摘要",
    "saveSummary": "保存摘要",
    "summaryPlaceholder": "智能体用于回答的摘要…",
    "summaryUpdated": "摘要更新于",
    "noSummary": "暂无摘要。",
    "tryAgent": "试用智能体",
    "chooseFile": "请先选择文件。",
    "fileTooLarge": "文件大于 512 KB。",
    "calls": "通话",
    "noCalls": "暂无通话。",
    "transcript": "实时通话记录",
    "noTranscript": "暂无通话记录。",
    "askAgent": "询问智能体",
    "testPlaceholder": "你们的营业时间是几点？",
    "phoneSetup": "电话号码设置",
    "findBuyNumber": "Find & buy a Twilio number",
    "country": "Country",
    "areaCode": "Calling code / area prefix",
    "searchNumbers": "Search numbers",
    "checkBalance": "Check balance",
    "callForwarding": "Call forwarding",
    "forwardingEnabled": "Enable call forwarding",
    "forwardingNumber": "Forward to number (+…)",
    "forwardOnZero": "Caller presses 0",
    "forwardOnHuman": "Caller asks for a human / agent cannot answer",
    "forwardAfterHours": "Outside business hours",
    "businessStart": "Business start",
    "businessEnd": "Business end",
    "timezone": "Timezone",
    "outsideHoursAction": "Outside-hours action",
    "actionForward": "Forward to human",
    "actionVoicemail": "Voicemail (record)",
    "actionMessage": "Message then hang up",
    "forwardingMessage": "Message before forwarding",
    "voicemailMessage": "Outside-hours / voicemail message",
    "callLimits": "Call limits & cost guard",
    "maxDuration": "Max call seconds (60–600)",
    "maxConcurrent": "Max concurrent calls (1–20)",
    "ratePerHour": "Calls/hour per caller (1–20)",
    "dailyMinuteCap": "Daily minute cap (0 = off)",
    "blocklist": "Blocked numbers (one per line)",
    "priorityList": "Priority numbers (one per line)",
    "browserTestCall": "Browser test call",
    "browserCall": "Call from browser",
    "browserCallWaiting": "Waiting for Twilio number / promo.",
    "callForwarded": "Call forwarded to a human",
    "buyNumber": "Buy",
    "perMonth": "/month",
    "confirmBuy": "Buy {number} for {credits} credits/month (base ${price} + {markup}% markup)? Credits are deducted from your balance.",
    "confirmBuyUser": "Buy {number} for {credits} credits/month? Credits are deducted from your balance.",
    "twilioKeysWaiting": "Waiting for Twilio keys + promo: add TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_AUTH_TOKEN to the Vercel project roamready-llm-proxy environment variables to unlock search/buy.",
    "twilioKeysReady": "Twilio keys attached. Search and buy deduct the Twilio balance only — no card is entered here.",
    "usedToday": "Used today: {used} min",
    "forwardingOn": "Forwarding on to ",
    "searching": "Searching…",
    "noNumbersFound": "No numbers found.",
    "balanceIs": "Balance: ",
    "voiceWebhook": "语音 Webhook",
    "voiceConnection": "语音连接",
    "copy": "复制",
    "copied": "已复制",
    "copyFailed": "复制失败",
    "phoneNumber": "电话号码（+1…）",
    "voice": "语音",
    "previewVoice": "▶ 试听语音",
    "language": "语言",
    "greeting": "欢迎问候语",
    "greetingPlaceholder": "您好，这里是 RoamReady…",
    "savePhone": "保存电话设置",
    "twilioSetup": "Twilio 设置",
    "guide1": "用促销码升级 Twilio。",
    "guide2": "用促销余额购买美国号码。",
    "guide3": "接受 AI/ML 附加条款；设置用量提醒。",
    "guide4": "号码 → Voice → “A call comes in”：粘贴上方 Webhook URL，HTTP POST，保存。",
    "guide5": "保存上方号码；测试通话。",
    "checkStatus": "检查系统状态",
    "waiting": "正在等待通话…",
    "disconnected": "仪表板已断开 — 正在重连…",
    "callOne": " 通通话进行中",
    "callMany": " 通通话进行中",
    "call": "通话 ",
    "live": "通话中",
    "ended": "已结束",
    "caller": "来电者",
    "callerSpeaking": "来电者（正在说话…）",
    "agent": "RoamReady 智能体",
    "callStarted": "通话开始。",
    "interrupted": "来电者打断了智能体。",
    "callEnded": "通话结束。",
    "loginToEdit": "登录后编辑。",
    "signedIn": "已登录。",
    "admin": "管理员。",
    "adminOnly": "仅限管理员。",
    "signingIn": "正在登录…",
    "loginGateText": "使用 Google 登录以打开控制台。",
    "thinking": "智能体正在思考…",
    "testFailed": "测试失败。",
    "saveFailed": "保存失败。",
    "checking": "正在检查…",
    "noNumber": "暂无号码。",
    "phoneUnavailable": "无法获取电话设置状态。",
    "configuredNumber": "已配置号码：",
    "number": "号码：",
    "systemOk": "系统正常",
    "agentMode": "智能体模式",
    "storage": "存储",
    "maxCalls": "最大并发通话",
    "systemFailed": "系统检查失败。",
    "tabSetting": "设置",
    "settingMenu": "设置菜单",
    "users": "用户",
    "version": "版本",
    "your": "您的",
    "system": "系统"
  },
  "es": {
    "tabbarLabel": "Secciones del panel",
    "tabLive": "Llamada en vivo",
    "tabPhone": "Configuración telefónica",
    "tabKnowledge": "Conocimiento",
    "yourKnowledge": "Tu conocimiento",
    "systemKnowledge": "Conocimiento del sistema — llamadas reales",
    "aiAgent": "Agente IA",
    "agentName": "Nombre del agente",
    "companyName": "Nombre de la empresa",
    "address": "Dirección",
    "website": "Sitio web",
    "contactPhone": "Teléfono de contacto",
    "greetingLabel": "Saludo",
    "tone": "Tono de respuesta",
    "toneFriendly": "Amable",
    "toneProfessional": "Profesional",
    "toneConcise": "Conciso",
    "toneWarm": "Cálido y paciente",
    "toneFormal": "Formal",
    "toneCustom": "Personalizado",
    "toneCustomPlaceholder": "O escribe un tono personalizado…",
    "replyLanguage": "Idioma principal de respuesta",
    "saveProfile": "Guardar perfil",
    "saved": "Guardado.",
    "added": "Añadido.",
    "pagesAdded": "Se añadieron {n} páginas importantes.",
    "crawlNote": "L'URL racine ne parcourt que la page d'accueil et les pages importantes (à propos, services, tarifs, contact, conditions…). L'URL d'une page précise ne parcourt que cette page.",
    "exportKnowledge": "Exportar para revisión",
    "exportIncludeText": "Incluir texto de documentos",
    "exportNote": "Descarga el perfil del agente, el resumen de la empresa y la lista de fuentes; envía el archivo a Muse/Ella para revisarlo. Sin tokens ni datos de otros usuarios.",
    "deleted": "Eliminado.",
    "documents": "Documentos",
    "uploadDoc": "Subir",
    "pdfNote": "Archivos de texto (.txt, .md, .csv, .json, .html), máx. 512 KB. PDF aún no compatible.",
    "docUrl": "URL del documento",
    "addUrl": "Añadir URL",
    "noDocs": "Aún no hay documentos.",
    "deleteDoc": "Eliminar",
    "recrawl": "Volver a rastrear",
    "chars": "caracteres",
    "sourceFile": "Archivo",
    "sourceUrl": "URL",
    "summarize": "Resumir",
    "summary": "Resumen",
    "saveSummary": "Guardar resumen",
    "summaryPlaceholder": "Resumen que usa el agente para responder…",
    "summaryUpdated": "Resumen actualizado",
    "noSummary": "Aún no hay resumen.",
    "tryAgent": "Probar el agente",
    "chooseFile": "Elige un archivo primero.",
    "fileTooLarge": "El archivo supera 512 KB.",
    "calls": "Llamadas",
    "noCalls": "Aún no hay llamadas.",
    "transcript": "Transcripción en vivo",
    "noTranscript": "Aún no hay transcripción.",
    "askAgent": "Preguntar al agente",
    "testPlaceholder": "¿Cuál es su horario de atención?",
    "phoneSetup": "Configuración del número",
    "findBuyNumber": "Find & buy a Twilio number",
    "country": "Country",
    "areaCode": "Calling code / area prefix",
    "searchNumbers": "Search numbers",
    "checkBalance": "Check balance",
    "callForwarding": "Call forwarding",
    "forwardingEnabled": "Enable call forwarding",
    "forwardingNumber": "Forward to number (+…)",
    "forwardOnZero": "Caller presses 0",
    "forwardOnHuman": "Caller asks for a human / agent cannot answer",
    "forwardAfterHours": "Outside business hours",
    "businessStart": "Business start",
    "businessEnd": "Business end",
    "timezone": "Timezone",
    "outsideHoursAction": "Outside-hours action",
    "actionForward": "Forward to human",
    "actionVoicemail": "Voicemail (record)",
    "actionMessage": "Message then hang up",
    "forwardingMessage": "Message before forwarding",
    "voicemailMessage": "Outside-hours / voicemail message",
    "callLimits": "Call limits & cost guard",
    "maxDuration": "Max call seconds (60–600)",
    "maxConcurrent": "Max concurrent calls (1–20)",
    "ratePerHour": "Calls/hour per caller (1–20)",
    "dailyMinuteCap": "Daily minute cap (0 = off)",
    "blocklist": "Blocked numbers (one per line)",
    "priorityList": "Priority numbers (one per line)",
    "browserTestCall": "Browser test call",
    "browserCall": "Call from browser",
    "browserCallWaiting": "Waiting for Twilio number / promo.",
    "callForwarded": "Call forwarded to a human",
    "buyNumber": "Buy",
    "perMonth": "/month",
    "confirmBuy": "Buy {number} for {credits} credits/month (base ${price} + {markup}% markup)? Credits are deducted from your balance.",
    "confirmBuyUser": "Buy {number} for {credits} credits/month? Credits are deducted from your balance.",
    "twilioKeysWaiting": "Waiting for Twilio keys + promo: add TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_AUTH_TOKEN to the Vercel project roamready-llm-proxy environment variables to unlock search/buy.",
    "twilioKeysReady": "Twilio keys attached. Search and buy deduct the Twilio balance only — no card is entered here.",
    "usedToday": "Used today: {used} min",
    "forwardingOn": "Forwarding on to ",
    "searching": "Searching…",
    "noNumbersFound": "No numbers found.",
    "balanceIs": "Balance: ",
    "voiceWebhook": "Webhook de voz",
    "voiceConnection": "Conexión de voz",
    "copy": "Copiar",
    "copied": "Copiado",
    "copyFailed": "Error al copiar",
    "phoneNumber": "Número de teléfono (+1…)",
    "voice": "Voz",
    "previewVoice": "▶ Ouvir voz",
    "previewVoice": "▶ Escuchar voz",
    "language": "Idioma",
    "greeting": "Saludo de bienvenida",
    "greetingPlaceholder": "Hola, soy RoamReady…",
    "savePhone": "Guardar configuración",
    "twilioSetup": "Configuración de Twilio",
    "guide1": "Actualiza Twilio con el código promocional.",
    "guide2": "Compra un número de EE. UU. con el saldo promocional.",
    "guide3": "Acepta el anexo AI/ML; crea alertas de uso.",
    "guide4": "Número → Voice → «A call comes in»: pega el webhook, HTTP POST, Guardar.",
    "guide5": "Guarda el número y haz una llamada de prueba.",
    "checkStatus": "Comprobar estado del sistema",
    "waiting": "Esperando una llamada…",
    "disconnected": "Panel desconectado — reconectando…",
    "callOne": " llamada en curso",
    "callMany": " llamadas en curso",
    "call": "Llamada ",
    "live": "en vivo",
    "ended": "finalizada",
    "caller": "Persona que llama",
    "callerSpeaking": "Persona que llama (hablando…)",
    "agent": "Agente RoamReady",
    "callStarted": "Llamada iniciada.",
    "interrupted": "La persona interrumpió al agente.",
    "callEnded": "Llamada finalizada.",
    "loginToEdit": "Inicia sesión para editar.",
    "signedIn": "Sesión iniciada.",
    "admin": "Administrador.",
    "adminOnly": "Solo administradores.",
    "signingIn": "Iniciando sesión…",
    "loginGateText": "Inicia sesión con Google para abrir el panel.",
    "thinking": "El agente está pensando…",
    "testFailed": "Prueba fallida.",
    "saveFailed": "Error al guardar.",
    "checking": "Comprobando…",
    "noNumber": "Aún no hay número.",
    "phoneUnavailable": "Estado telefónico no disponible.",
    "configuredNumber": "Número configurado: ",
    "number": "Número: ",
    "systemOk": "Sistema correcto",
    "agentMode": "modo del agente",
    "storage": "almacenamiento",
    "maxCalls": "llamadas simultáneas máx.",
    "systemFailed": "Comprobación fallida.",
    "tabSetting": "Ajustes",
    "settingMenu": "Menú de ajustes",
    "users": "Usuarios",
    "version": "versión",
    "your": "Tu",
    "system": "Sistema"
  },
  "fr": {
    "tabbarLabel": "Sections du tableau de bord",
    "tabLive": "Appel en direct",
    "tabPhone": "Configuration téléphonique",
    "tabKnowledge": "Connaissances",
    "yourKnowledge": "Vos connaissances",
    "systemKnowledge": "Connaissances système — appels réels",
    "aiAgent": "Agent IA",
    "agentName": "Nom de l'agent",
    "companyName": "Nom de l'entreprise",
    "address": "Adresse",
    "website": "Site web",
    "contactPhone": "Téléphone de contact",
    "greetingLabel": "Message d'accueil",
    "tone": "Ton des réponses",
    "toneFriendly": "Amical",
    "toneProfessional": "Professionnel",
    "toneConcise": "Concis",
    "toneWarm": "Chaleureux et patient",
    "toneFormal": "Formel",
    "toneCustom": "Personnalisé",
    "toneCustomPlaceholder": "Ou saisissez un ton personnalisé…",
    "replyLanguage": "Langue principale des réponses",
    "saveProfile": "Enregistrer le profil",
    "saved": "Enregistré.",
    "added": "Ajouté.",
    "pagesAdded": "{n} pages importantes ajoutées.",
    "crawlNote": "L'URL racine ne parcourt que la page d'accueil et les pages importantes (à propos, services, tarifs, contact, conditions…). L'URL d'une page précise ne parcourt que cette page.",
    "exportKnowledge": "Exporter pour relecture",
    "exportIncludeText": "Inclure le texte des documents",
    "exportNote": "Télécharge le profil de l'agent, le résumé de l'entreprise et la liste des sources — envoyez le fichier à Muse/Ella pour relecture. Aucun jeton ni donnée d'autres utilisateurs.",
    "deleted": "Supprimé.",
    "documents": "Documents",
    "uploadDoc": "Téléverser",
    "pdfNote": "Fichiers texte (.txt, .md, .csv, .json, .html), max 512 Ko. PDF pas encore pris en charge.",
    "docUrl": "URL du document",
    "addUrl": "Ajouter l'URL",
    "noDocs": "Aucun document pour le moment.",
    "deleteDoc": "Supprimer",
    "recrawl": "Recrawler",
    "chars": "caractères",
    "sourceFile": "Fichier",
    "sourceUrl": "URL",
    "summarize": "Résumer",
    "summary": "Résumé",
    "saveSummary": "Enregistrer le résumé",
    "summaryPlaceholder": "Résumé utilisé par l'agent pour répondre…",
    "summaryUpdated": "Résumé mis à jour",
    "noSummary": "Pas encore de résumé.",
    "tryAgent": "Essayer l'agent",
    "chooseFile": "Choisissez d'abord un fichier.",
    "fileTooLarge": "Le fichier dépasse 512 Ko.",
    "calls": "Appels",
    "noCalls": "Aucun appel pour le moment.",
    "transcript": "Transcription en direct",
    "noTranscript": "Pas encore de transcription.",
    "askAgent": "Demander à l'agent",
    "testPlaceholder": "Quels sont vos horaires d'ouverture ?",
    "phoneSetup": "Configuration du numéro",
    "findBuyNumber": "Find & buy a Twilio number",
    "country": "Country",
    "areaCode": "Calling code / area prefix",
    "searchNumbers": "Search numbers",
    "checkBalance": "Check balance",
    "callForwarding": "Call forwarding",
    "forwardingEnabled": "Enable call forwarding",
    "forwardingNumber": "Forward to number (+…)",
    "forwardOnZero": "Caller presses 0",
    "forwardOnHuman": "Caller asks for a human / agent cannot answer",
    "forwardAfterHours": "Outside business hours",
    "businessStart": "Business start",
    "businessEnd": "Business end",
    "timezone": "Timezone",
    "outsideHoursAction": "Outside-hours action",
    "actionForward": "Forward to human",
    "actionVoicemail": "Voicemail (record)",
    "actionMessage": "Message then hang up",
    "forwardingMessage": "Message before forwarding",
    "voicemailMessage": "Outside-hours / voicemail message",
    "callLimits": "Call limits & cost guard",
    "maxDuration": "Max call seconds (60–600)",
    "maxConcurrent": "Max concurrent calls (1–20)",
    "ratePerHour": "Calls/hour per caller (1–20)",
    "dailyMinuteCap": "Daily minute cap (0 = off)",
    "blocklist": "Blocked numbers (one per line)",
    "priorityList": "Priority numbers (one per line)",
    "browserTestCall": "Browser test call",
    "browserCall": "Call from browser",
    "browserCallWaiting": "Waiting for Twilio number / promo.",
    "callForwarded": "Call forwarded to a human",
    "buyNumber": "Buy",
    "perMonth": "/month",
    "confirmBuy": "Buy {number} for {credits} credits/month (base ${price} + {markup}% markup)? Credits are deducted from your balance.",
    "confirmBuyUser": "Buy {number} for {credits} credits/month? Credits are deducted from your balance.",
    "twilioKeysWaiting": "Waiting for Twilio keys + promo: add TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_AUTH_TOKEN to the Vercel project roamready-llm-proxy environment variables to unlock search/buy.",
    "twilioKeysReady": "Twilio keys attached. Search and buy deduct the Twilio balance only — no card is entered here.",
    "usedToday": "Used today: {used} min",
    "forwardingOn": "Forwarding on to ",
    "searching": "Searching…",
    "noNumbersFound": "No numbers found.",
    "balanceIs": "Balance: ",
    "voiceWebhook": "Webhook vocal",
    "voiceConnection": "Connexion vocale",
    "copy": "Copier",
    "copied": "Copié",
    "copyFailed": "Échec de la copie",
    "phoneNumber": "Numéro de téléphone (+1…)",
    "voice": "Voix",
    "previewVoice": "▶ Écouter la voix",
    "language": "Langue",
    "greeting": "Message d'accueil",
    "greetingPlaceholder": "Bonjour, ici RoamReady…",
    "savePhone": "Enregistrer la configuration",
    "twilioSetup": "Configuration Twilio",
    "guide1": "Mettez Twilio à niveau avec le code promo.",
    "guide2": "Achetez un numéro américain avec le solde promo.",
    "guide3": "Acceptez l'avenant AI/ML ; créez des alertes d'usage.",
    "guide4": "Numéro → Voice → « A call comes in » : collez le webhook, HTTP POST, Enregistrer.",
    "guide5": "Enregistrez le numéro ; appel de test.",
    "checkStatus": "Vérifier l'état du système",
    "waiting": "En attente d'un appel…",
    "disconnected": "Tableau déconnecté — reconnexion…",
    "callOne": " appel en cours",
    "callMany": " appels en cours",
    "call": "Appel ",
    "live": "en direct",
    "ended": "terminé",
    "caller": "Appelant",
    "callerSpeaking": "Appelant (parle…)",
    "agent": "Agent RoamReady",
    "callStarted": "Appel commencé.",
    "interrupted": "L'appelant a interrompu l'agent.",
    "callEnded": "Appel terminé.",
    "loginToEdit": "Connectez-vous pour modifier.",
    "signedIn": "Connecté.",
    "admin": "Administrateur.",
    "adminOnly": "Administrateurs uniquement.",
    "signingIn": "Connexion…",
    "loginGateText": "Connectez-vous avec Google pour ouvrir le tableau de bord.",
    "thinking": "L'agent réfléchit…",
    "testFailed": "Échec du test.",
    "saveFailed": "Échec de l'enregistrement.",
    "checking": "Vérification…",
    "noNumber": "Pas encore de numéro.",
    "phoneUnavailable": "État téléphonique indisponible.",
    "configuredNumber": "Numéro configuré : ",
    "number": "Numéro : ",
    "systemOk": "Système OK",
    "agentMode": "mode agent",
    "storage": "stockage",
    "maxCalls": "appels simultanés max",
    "systemFailed": "Vérification système échouée.",
    "tabSetting": "Réglages",
    "settingMenu": "Menu des réglages",
    "users": "Utilisateurs",
    "version": "version",
    "your": "Votre",
    "system": "Système"
  },
  "de": {
    "tabbarLabel": "Dashboard-Bereiche",
    "tabLive": "Live-Anruf",
    "tabPhone": "Telefoneinrichtung",
    "tabKnowledge": "Wissen",
    "yourKnowledge": "Ihr Wissen",
    "systemKnowledge": "Systemwissen — echte Anrufe",
    "aiAgent": "KI-Agent",
    "agentName": "Agentenname",
    "companyName": "Firmenname",
    "address": "Adresse",
    "website": "Website",
    "contactPhone": "Kontakttelefon",
    "greetingLabel": "Begrüßung",
    "tone": "Antwortton",
    "toneFriendly": "Freundlich",
    "toneProfessional": "Professionell",
    "toneConcise": "Knapp",
    "toneWarm": "Warm und geduldig",
    "toneFormal": "Formell",
    "toneCustom": "Benutzerdefiniert",
    "toneCustomPlaceholder": "Oder eigenen Ton eingeben…",
    "replyLanguage": "Hauptsprache der Antworten",
    "saveProfile": "Profil speichern",
    "saved": "Gespeichert.",
    "added": "Hinzugefügt.",
    "pagesAdded": "{n} wichtige Seiten hinzugefügt.",
    "crawlNote": "Die Root-URL durchsucht nur die Startseite und wichtige Seiten (Über uns, Leistungen, Preise, Kontakt, AGB …). Eine konkrete Seiten-URL durchsucht nur diese Seite.",
    "exportKnowledge": "Export zur Prüfung",
    "exportIncludeText": "Dokumenttext einschließen",
    "exportNote": "Lädt Agentenprofil, Unternehmenszusammenfassung und Quellenliste herunter — Datei an Muse/Ella zur Prüfung senden. Keine Tokens oder Daten anderer Nutzer.",
    "deleted": "Gelöscht.",
    "documents": "Dokumente",
    "uploadDoc": "Hochladen",
    "pdfNote": "Textdateien (.txt, .md, .csv, .json, .html), max. 512 KB. PDF wird noch nicht unterstützt.",
    "docUrl": "Dokument-URL",
    "addUrl": "URL hinzufügen",
    "noDocs": "Noch keine Dokumente.",
    "deleteDoc": "Löschen",
    "recrawl": "Erneut crawlen",
    "chars": "Zeichen",
    "sourceFile": "Datei",
    "sourceUrl": "URL",
    "summarize": "Zusammenfassen",
    "summary": "Zusammenfassung",
    "saveSummary": "Zusammenfassung speichern",
    "summaryPlaceholder": "Zusammenfassung, mit der der Agent antwortet…",
    "summaryUpdated": "Zusammenfassung aktualisiert",
    "noSummary": "Noch keine Zusammenfassung.",
    "tryAgent": "Agent testen",
    "chooseFile": "Bitte zuerst eine Datei wählen.",
    "fileTooLarge": "Datei ist größer als 512 KB.",
    "calls": "Anrufe",
    "noCalls": "Noch keine Anrufe.",
    "transcript": "Live-Transkript",
    "noTranscript": "Noch kein Transkript.",
    "askAgent": "Agent fragen",
    "testPlaceholder": "Wie sind Ihre Öffnungszeiten?",
    "phoneSetup": "Telefonnummer einrichten",
    "findBuyNumber": "Find & buy a Twilio number",
    "country": "Country",
    "areaCode": "Calling code / area prefix",
    "searchNumbers": "Search numbers",
    "checkBalance": "Check balance",
    "callForwarding": "Call forwarding",
    "forwardingEnabled": "Enable call forwarding",
    "forwardingNumber": "Forward to number (+…)",
    "forwardOnZero": "Caller presses 0",
    "forwardOnHuman": "Caller asks for a human / agent cannot answer",
    "forwardAfterHours": "Outside business hours",
    "businessStart": "Business start",
    "businessEnd": "Business end",
    "timezone": "Timezone",
    "outsideHoursAction": "Outside-hours action",
    "actionForward": "Forward to human",
    "actionVoicemail": "Voicemail (record)",
    "actionMessage": "Message then hang up",
    "forwardingMessage": "Message before forwarding",
    "voicemailMessage": "Outside-hours / voicemail message",
    "callLimits": "Call limits & cost guard",
    "maxDuration": "Max call seconds (60–600)",
    "maxConcurrent": "Max concurrent calls (1–20)",
    "ratePerHour": "Calls/hour per caller (1–20)",
    "dailyMinuteCap": "Daily minute cap (0 = off)",
    "blocklist": "Blocked numbers (one per line)",
    "priorityList": "Priority numbers (one per line)",
    "browserTestCall": "Browser test call",
    "browserCall": "Call from browser",
    "browserCallWaiting": "Waiting for Twilio number / promo.",
    "callForwarded": "Call forwarded to a human",
    "buyNumber": "Buy",
    "perMonth": "/month",
    "confirmBuy": "Buy {number} for {credits} credits/month (base ${price} + {markup}% markup)? Credits are deducted from your balance.",
    "confirmBuyUser": "Buy {number} for {credits} credits/month? Credits are deducted from your balance.",
    "twilioKeysWaiting": "Waiting for Twilio keys + promo: add TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_AUTH_TOKEN to the Vercel project roamready-llm-proxy environment variables to unlock search/buy.",
    "twilioKeysReady": "Twilio keys attached. Search and buy deduct the Twilio balance only — no card is entered here.",
    "usedToday": "Used today: {used} min",
    "forwardingOn": "Forwarding on to ",
    "searching": "Searching…",
    "noNumbersFound": "No numbers found.",
    "balanceIs": "Balance: ",
    "voiceWebhook": "Voice-Webhook",
    "voiceConnection": "Voice-Verbindung",
    "copy": "Kopieren",
    "copied": "Kopiert",
    "copyFailed": "Kopieren fehlgeschlagen",
    "phoneNumber": "Telefonnummer (+1…)",
    "voice": "Stimme",
    "previewVoice": "▶ Stimme anhören",
    "language": "Sprache",
    "greeting": "Begrüßung",
    "greetingPlaceholder": "Hallo, hier ist RoamReady…",
    "savePhone": "Telefoneinrichtung speichern",
    "twilioSetup": "Twilio-Einrichtung",
    "guide1": "Twilio mit Promo-Code upgraden.",
    "guide2": "US-Nummer mit Promo-Guthaben kaufen.",
    "guide3": "AI/ML-Zusatz akzeptieren; Nutzungsalarme setzen.",
    "guide4": "Nummer → Voice → „A call comes in“: Webhook einfügen, HTTP POST, Speichern.",
    "guide5": "Nummer speichern; Testanruf.",
    "checkStatus": "Systemstatus prüfen",
    "waiting": "Warten auf einen Anruf…",
    "disconnected": "Dashboard getrennt — Verbindung wird wiederhergestellt…",
    "callOne": " Anruf läuft",
    "callMany": " Anrufe laufen",
    "call": "Anruf ",
    "live": "live",
    "ended": "beendet",
    "caller": "Anrufer",
    "callerSpeaking": "Anrufer (spricht…)",
    "agent": "RoamReady-Agent",
    "callStarted": "Anruf gestartet.",
    "interrupted": "Anrufer hat den Agenten unterbrochen.",
    "callEnded": "Anruf beendet.",
    "loginToEdit": "Zum Bearbeiten anmelden.",
    "signedIn": "Angemeldet.",
    "admin": "Administrator.",
    "adminOnly": "Nur Administratoren.",
    "signingIn": "Anmeldung…",
    "loginGateText": "Melden Sie sich mit Google an, um das Dashboard zu öffnen.",
    "thinking": "Agent denkt nach…",
    "testFailed": "Test fehlgeschlagen.",
    "saveFailed": "Speichern fehlgeschlagen.",
    "checking": "Prüfung…",
    "noNumber": "Noch keine Nummer.",
    "phoneUnavailable": "Telefonstatus nicht verfügbar.",
    "configuredNumber": "Konfigurierte Nummer: ",
    "number": "Nummer: ",
    "systemOk": "System OK",
    "agentMode": "Agent-Modus",
    "storage": "Speicher",
    "maxCalls": "max. gleichzeitige Anrufe",
    "systemFailed": "Systemprüfung fehlgeschlagen.",
    "tabSetting": "Einstellungen",
    "settingMenu": "Einstellungsmenü",
    "users": "Benutzer",
    "version": "Version",
    "your": "Ihr",
    "system": "System"
  },
  "pt": {
    "tabbarLabel": "Seções do painel",
    "tabLive": "Chamada ao vivo",
    "tabPhone": "Configuração do telefone",
    "tabKnowledge": "Conhecimento",
    "yourKnowledge": "Seu conhecimento",
    "systemKnowledge": "Conhecimento do sistema — chamadas reais",
    "aiAgent": "Agente de IA",
    "agentName": "Nome do agente",
    "companyName": "Nome da empresa",
    "address": "Endereço",
    "website": "Site",
    "contactPhone": "Telefone de contato",
    "greetingLabel": "Saudação",
    "tone": "Tom das respostas",
    "toneFriendly": "Amigável",
    "toneProfessional": "Profissional",
    "toneConcise": "Conciso",
    "toneWarm": "Acolhedor e paciente",
    "toneFormal": "Formal",
    "toneCustom": "Personalizado",
    "toneCustomPlaceholder": "Ou digite um tom personalizado…",
    "replyLanguage": "Idioma principal das respostas",
    "saveProfile": "Salvar perfil",
    "saved": "Salvo.",
    "added": "Adicionado.",
    "pagesAdded": "{n} páginas importantes adicionadas.",
    "crawlNote": "A URL raiz rastreia apenas a página inicial e as páginas importantes (sobre, serviços, preços, contato, termos…). Uma URL de página específica rastreia só essa página.",
    "exportKnowledge": "Exportar para revisão",
    "exportIncludeText": "Incluir texto dos documentos",
    "exportNote": "Baixa o perfil do agente, o resumo da empresa e a lista de fontes — envie o arquivo para Muse/Ella revisar. Sem tokens ou dados de outros usuários.",
    "deleted": "Excluído.",
    "documents": "Documentos",
    "uploadDoc": "Enviar",
    "pdfNote": "Arquivos de texto (.txt, .md, .csv, .json, .html), máx. 512 KB. PDF ainda não é suportado.",
    "docUrl": "URL do documento",
    "addUrl": "Adicionar URL",
    "noDocs": "Ainda sem documentos.",
    "deleteDoc": "Excluir",
    "recrawl": "Rastrear novamente",
    "chars": "caracteres",
    "sourceFile": "Arquivo",
    "sourceUrl": "URL",
    "summarize": "Resumir",
    "summary": "Resumo",
    "saveSummary": "Salvar resumo",
    "summaryPlaceholder": "Resumo que o agente usa para responder…",
    "summaryUpdated": "Resumo atualizado",
    "noSummary": "Ainda sem resumo.",
    "tryAgent": "Testar o agente",
    "chooseFile": "Escolha um arquivo primeiro.",
    "fileTooLarge": "O arquivo tem mais de 512 KB.",
    "calls": "Chamadas",
    "noCalls": "Ainda sem chamadas.",
    "transcript": "Transcrição ao vivo",
    "noTranscript": "Ainda sem transcrição.",
    "askAgent": "Perguntar ao agente",
    "testPlaceholder": "Qual é o horário de funcionamento?",
    "phoneSetup": "Configuração do número",
    "findBuyNumber": "Find & buy a Twilio number",
    "country": "Country",
    "areaCode": "Calling code / area prefix",
    "searchNumbers": "Search numbers",
    "checkBalance": "Check balance",
    "callForwarding": "Call forwarding",
    "forwardingEnabled": "Enable call forwarding",
    "forwardingNumber": "Forward to number (+…)",
    "forwardOnZero": "Caller presses 0",
    "forwardOnHuman": "Caller asks for a human / agent cannot answer",
    "forwardAfterHours": "Outside business hours",
    "businessStart": "Business start",
    "businessEnd": "Business end",
    "timezone": "Timezone",
    "outsideHoursAction": "Outside-hours action",
    "actionForward": "Forward to human",
    "actionVoicemail": "Voicemail (record)",
    "actionMessage": "Message then hang up",
    "forwardingMessage": "Message before forwarding",
    "voicemailMessage": "Outside-hours / voicemail message",
    "callLimits": "Call limits & cost guard",
    "maxDuration": "Max call seconds (60–600)",
    "maxConcurrent": "Max concurrent calls (1–20)",
    "ratePerHour": "Calls/hour per caller (1–20)",
    "dailyMinuteCap": "Daily minute cap (0 = off)",
    "blocklist": "Blocked numbers (one per line)",
    "priorityList": "Priority numbers (one per line)",
    "browserTestCall": "Browser test call",
    "browserCall": "Call from browser",
    "browserCallWaiting": "Waiting for Twilio number / promo.",
    "callForwarded": "Call forwarded to a human",
    "buyNumber": "Buy",
    "perMonth": "/month",
    "confirmBuy": "Buy {number} for {credits} credits/month (base ${price} + {markup}% markup)? Credits are deducted from your balance.",
    "confirmBuyUser": "Buy {number} for {credits} credits/month? Credits are deducted from your balance.",
    "twilioKeysWaiting": "Waiting for Twilio keys + promo: add TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_AUTH_TOKEN to the Vercel project roamready-llm-proxy environment variables to unlock search/buy.",
    "twilioKeysReady": "Twilio keys attached. Search and buy deduct the Twilio balance only — no card is entered here.",
    "usedToday": "Used today: {used} min",
    "forwardingOn": "Forwarding on to ",
    "searching": "Searching…",
    "noNumbersFound": "No numbers found.",
    "balanceIs": "Balance: ",
    "voiceWebhook": "Webhook de voz",
    "voiceConnection": "Conexão de voz",
    "copy": "Copiar",
    "copied": "Copiado",
    "copyFailed": "Falha ao copiar",
    "phoneNumber": "Número de telefone (+1…)",
    "voice": "Voz",
    "language": "Idioma",
    "greeting": "Saudação de boas-vindas",
    "greetingPlaceholder": "Olá, aqui é a RoamReady…",
    "savePhone": "Salvar configuração",
    "twilioSetup": "Configuração do Twilio",
    "guide1": "Atualize o Twilio com o código promocional.",
    "guide2": "Compre um número dos EUA com o saldo promocional.",
    "guide3": "Aceite o adendo AI/ML; crie alertas de uso.",
    "guide4": "Número → Voice → “A call comes in”: cole o webhook, HTTP POST, Salvar.",
    "guide5": "Salve o número; chamada de teste.",
    "checkStatus": "Verificar status do sistema",
    "waiting": "Aguardando uma chamada…",
    "disconnected": "Painel desconectado — reconectando…",
    "callOne": " chamada em andamento",
    "callMany": " chamadas em andamento",
    "call": "Chamada ",
    "live": "ao vivo",
    "ended": "encerrada",
    "caller": "Quem liga",
    "callerSpeaking": "Quem liga (falando…)",
    "agent": "Agente RoamReady",
    "callStarted": "Chamada iniciada.",
    "interrupted": "A pessoa interrompeu o agente.",
    "callEnded": "Chamada encerrada.",
    "loginToEdit": "Faça login para editar.",
    "signedIn": "Conectado.",
    "admin": "Administrador.",
    "adminOnly": "Somente administradores.",
    "signingIn": "Entrando…",
    "loginGateText": "Entre com o Google para abrir o painel.",
    "thinking": "O agente está pensando…",
    "testFailed": "Teste falhou.",
    "saveFailed": "Falha ao salvar.",
    "checking": "Verificando…",
    "noNumber": "Ainda sem número.",
    "phoneUnavailable": "Status do telefone indisponível.",
    "configuredNumber": "Número configurado: ",
    "number": "Número: ",
    "systemOk": "Sistema OK",
    "agentMode": "modo do agente",
    "storage": "armazenamento",
    "maxCalls": "máx. chamadas simultâneas",
    "systemFailed": "Verificação do sistema falhou.",
    "tabSetting": "Configurações",
    "settingMenu": "Menu de configurações",
    "users": "Usuários",
    "version": "versão",
    "your": "Seu",
    "system": "Sistema"
  },
  "hi": {
    "tabbarLabel": "डैशबोर्ड अनुभाग",
    "tabLive": "लाइव कॉल",
    "tabPhone": "फ़ोन सेटअप",
    "tabKnowledge": "ज्ञान",
    "yourKnowledge": "आपका ज्ञान",
    "systemKnowledge": "सिस्टम ज्ञान — असली कॉल",
    "aiAgent": "AI एजेंट",
    "agentName": "एजेंट का नाम",
    "companyName": "कंपनी का नाम",
    "address": "पता",
    "website": "वेबसाइट",
    "contactPhone": "संपर्क फ़ोन",
    "greetingLabel": "अभिवादन",
    "tone": "जवाब का लहजा",
    "toneFriendly": "मित्रवत",
    "toneProfessional": "पेशेवर",
    "toneConcise": "संक्षिप्त",
    "toneWarm": "गर्मजोशी और धैर्य",
    "toneFormal": "औपचारिक",
    "toneCustom": "कस्टम",
    "toneCustomPlaceholder": "या अपना लहजा लिखें…",
    "replyLanguage": "मुख्य जवाब भाषा",
    "saveProfile": "प्रोफ़ाइल सहेजें",
    "saved": "सहेजा गया।",
    "added": "जोड़ा गया।",
    "pagesAdded": "{n} महत्वपूर्ण पृष्ठ जोड़े गए।",
    "crawlNote": "साइट रूट URL केवल होमपेज और महत्वपूर्ण पृष्ठ (परिचय, सेवाएँ, मूल्य, संपर्क, शर्तें…) लेता है। किसी विशिष्ट पृष्ठ का URL केवल वही पृष्ठ लेता है।",
    "exportKnowledge": "समीक्षा के लिए निर्यात",
    "exportIncludeText": "दस्तावेज़ पाठ शामिल करें",
    "exportNote": "एजेंट प्रोफ़ाइल, कंपनी सारांश और स्रोत सूची डाउनलोड करता है — फ़ाइल Muse/Ella को समीक्षा के लिए भेजें। कोई टोकन या अन्य उपयोगकर्ताओं का डेटा नहीं।",
    "deleted": "हटाया गया।",
    "documents": "दस्तावेज़",
    "uploadDoc": "अपलोड करें",
    "pdfNote": "टेक्स्ट फ़ाइलें (.txt, .md, .csv, .json, .html), अधिकतम 512 KB। PDF अभी समर्थित नहीं है।",
    "docUrl": "दस्तावेज़ URL",
    "addUrl": "URL जोड़ें",
    "noDocs": "अभी कोई दस्तावेज़ नहीं।",
    "deleteDoc": "हटाएँ",
    "recrawl": "फिर से क्रॉल करें",
    "chars": "अक्षर",
    "sourceFile": "फ़ाइल",
    "sourceUrl": "URL",
    "summarize": "सारांश बनाएँ",
    "summary": "सारांश",
    "saveSummary": "सारांश सहेजें",
    "summaryPlaceholder": "वह सारांश जिससे एजेंट जवाब देता है…",
    "summaryUpdated": "सारांश अपडेट",
    "noSummary": "अभी कोई सारांश नहीं।",
    "tryAgent": "एजेंट आज़माएँ",
    "chooseFile": "पहले फ़ाइल चुनें।",
    "fileTooLarge": "फ़ाइल 512 KB से बड़ी है।",
    "calls": "कॉल",
    "noCalls": "अभी कोई कॉल नहीं।",
    "transcript": "लाइव ट्रांसक्रिप्ट",
    "noTranscript": "अभी कोई ट्रांसक्रिप्ट नहीं।",
    "askAgent": "एजेंट से पूछें",
    "testPlaceholder": "आपके खुलने का समय क्या है?",
    "phoneSetup": "फ़ोन नंबर सेटअप",
    "findBuyNumber": "Find & buy a Twilio number",
    "country": "Country",
    "areaCode": "Calling code / area prefix",
    "searchNumbers": "Search numbers",
    "checkBalance": "Check balance",
    "callForwarding": "Call forwarding",
    "forwardingEnabled": "Enable call forwarding",
    "forwardingNumber": "Forward to number (+…)",
    "forwardOnZero": "Caller presses 0",
    "forwardOnHuman": "Caller asks for a human / agent cannot answer",
    "forwardAfterHours": "Outside business hours",
    "businessStart": "Business start",
    "businessEnd": "Business end",
    "timezone": "Timezone",
    "outsideHoursAction": "Outside-hours action",
    "actionForward": "Forward to human",
    "actionVoicemail": "Voicemail (record)",
    "actionMessage": "Message then hang up",
    "forwardingMessage": "Message before forwarding",
    "voicemailMessage": "Outside-hours / voicemail message",
    "callLimits": "Call limits & cost guard",
    "maxDuration": "Max call seconds (60–600)",
    "maxConcurrent": "Max concurrent calls (1–20)",
    "ratePerHour": "Calls/hour per caller (1–20)",
    "dailyMinuteCap": "Daily minute cap (0 = off)",
    "blocklist": "Blocked numbers (one per line)",
    "priorityList": "Priority numbers (one per line)",
    "browserTestCall": "Browser test call",
    "browserCall": "Call from browser",
    "browserCallWaiting": "Waiting for Twilio number / promo.",
    "callForwarded": "Call forwarded to a human",
    "buyNumber": "Buy",
    "perMonth": "/month",
    "confirmBuy": "Buy {number} for {credits} credits/month (base ${price} + {markup}% markup)? Credits are deducted from your balance.",
    "confirmBuyUser": "Buy {number} for {credits} credits/month? Credits are deducted from your balance.",
    "twilioKeysWaiting": "Waiting for Twilio keys + promo: add TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_AUTH_TOKEN to the Vercel project roamready-llm-proxy environment variables to unlock search/buy.",
    "twilioKeysReady": "Twilio keys attached. Search and buy deduct the Twilio balance only — no card is entered here.",
    "usedToday": "Used today: {used} min",
    "forwardingOn": "Forwarding on to ",
    "searching": "Searching…",
    "noNumbersFound": "No numbers found.",
    "balanceIs": "Balance: ",
    "voiceWebhook": "वॉइस वेबहुक",
    "voiceConnection": "वॉइस कनेक्शन",
    "copy": "कॉपी करें",
    "copied": "कॉपी हो गया",
    "copyFailed": "कॉपी विफल",
    "phoneNumber": "फ़ोन नंबर (+1…)",
    "voice": "आवाज़",
    "previewVoice": "▶ आवाज़ सुनें",
    "language": "भाषा",
    "greeting": "स्वागत संदेश",
    "greetingPlaceholder": "नमस्ते, मैं RoamReady हूँ…",
    "savePhone": "फ़ोन सेटअप सहेजें",
    "twilioSetup": "Twilio सेटअप",
    "guide1": "प्रोमो कोड से Twilio अपग्रेड करें।",
    "guide2": "प्रोमो बैलेंस से US नंबर खरीदें।",
    "guide3": "AI/ML अनुबंध स्वीकार करें; उपयोग अलर्ट सेट करें।",
    "guide4": "नंबर → Voice → “A call comes in”: वेबहुक चिपकाएँ, HTTP POST, सहेजें।",
    "guide5": "नंबर सहेजें; टेस्ट कॉल करें।",
    "checkStatus": "सिस्टम स्थिति जाँचें",
    "waiting": "कॉल की प्रतीक्षा…",
    "disconnected": "डैशबोर्ड डिस्कनेक्ट — फिर जुड़ रहा है…",
    "callOne": " कॉल चल रही है",
    "callMany": " कॉल चल रही हैं",
    "call": "कॉल ",
    "live": "लाइव",
    "ended": "समाप्त",
    "caller": "कॉल करने वाला",
    "callerSpeaking": "कॉल करने वाला (बोल रहा है…)",
    "agent": "RoamReady एजेंट",
    "callStarted": "कॉल शुरू हुई।",
    "interrupted": "कॉल करने वाले ने एजेंट को रोका।",
    "callEnded": "कॉल समाप्त।",
    "loginToEdit": "संपादन के लिए लॉगिन करें।",
    "signedIn": "लॉगिन हो गया।",
    "admin": "प्रशासक।",
    "adminOnly": "केवल प्रशासक।",
    "signingIn": "लॉगिन हो रहा है…",
    "loginGateText": "डैशबोर्ड खोलने के लिए Google से साइन इन करें।",
    "thinking": "एजेंट सोच रहा है…",
    "testFailed": "टेस्ट विफल।",
    "saveFailed": "सहेजना विफल।",
    "checking": "जाँच हो रही है…",
    "noNumber": "अभी कोई नंबर नहीं।",
    "phoneUnavailable": "फ़ोन सेटअप स्थिति उपलब्ध नहीं।",
    "configuredNumber": "कॉन्फ़िगर नंबर: ",
    "number": "नंबर: ",
    "systemOk": "सिस्टम ठीक है",
    "agentMode": "एजेंट मोड",
    "storage": "स्टोरेज",
    "maxCalls": "अधिकतम एक साथ कॉल",
    "systemFailed": "सिस्टम जाँच विफल।",
    "tabSetting": "सेटिंग",
    "settingMenu": "सेटिंग मेनू",
    "users": "उपयोगकर्ता",
    "version": "संस्करण",
    "your": "आपका",
    "system": "सिस्टम"
  }
};
let uiLang = I18N[storageGet("localStorage", "roamreadyLang")] ? storageGet("localStorage", "roamreadyLang") : "en";
function t(key) { return (I18N[uiLang] && I18N[uiLang][key]) || I18N.en[key] || key; }
/* Server errors are English; show them in the UI language the user
   picked. Known codes map to i18n keys, anything else falls back. */
function localizedError(data, fallbackKey) {
  if (!data) return t(fallbackKey);
  if (uiLang === "en") return data.error || t(fallbackKey);
  const byCode = {
    number_unavailable: "numberUnavailable",
    insufficient: "buyInsufficientBlocked",
    trial: "buyTrialBlocked",
    maintenance: "numberUnavailable",
  };
  if (data.code === "credits_required_for_search") {
    return t("creditsRequiredForSearch")
      .replace("{balance}", Number(data.balance ?? 0).toLocaleString());
  }
  if (data.code === "number_cap") return t("numberCap").replace("{max}", "5");
  if (data.code === "insufficient_credits") {
    return t("notEnoughCredits")
      .replace("{credits}", Number(data.creditsPrice ?? 0).toLocaleString())
      .replace("{balance}", Number(data.balance ?? 0).toLocaleString());
  }
  if (byCode[data.code]) return t(byCode[data.code]);
  return t(fallbackKey);
}
let statusState = { kind: "waiting", live: 0 };
function renderStatus() {
  const live = statusState.kind === "live" ? statusState.live : 0;
  setStatus(live + " call live", live > 0);
}
function applyLanguage() {
  document.documentElement.lang = uiLang;
  for (const el of document.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of document.querySelectorAll("[data-i18n-aria]")) {
    el.setAttribute("aria-label", t(el.dataset.i18nAria));
  }
  for (const el of document.querySelectorAll("[data-i18n-placeholder]")) {
    el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
  }
  document.getElementById("lang-label").textContent = uiLang.toUpperCase();
  for (const item of document.querySelectorAll(".lang-item")) {
    item.setAttribute("aria-checked", String(item.dataset.lang === uiLang));
  }
  renderStatus();
  renderNumberCreditNotice();
  if (typeof renderSmsInbox === "function") renderSmsInbox();
  if (typeof updateSmsCounter === "function") updateSmsCounter();
  renderAll();
  renderKnowledgeAccess();
  renderKnowledgeDynamic("user");
  renderKnowledgeDynamic("system");
  if (typeof renderChatDocList === "function") renderChatDocList();
  if (typeof syncMobileMenu === "function") syncMobileMenu();
  if (name === "billing" && typeof loadBilling === "function") loadBilling();
}

function bucket(callSid) {
  let b = sessions.get(callSid);
  if (!b) {
    b = { meta: null, bubbles: [] };
    sessions.set(callSid, b);
  }
  return b;
}

function fmtTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function renderSessionList() {
  sessionsEl.replaceChildren();
  const metas = [...sessions.values()]
    .map((b) => b.meta)
    .filter(Boolean)
    .sort((a, b) => b.startedAt - a.startedAt);
  if (metas.length === 0) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = t("noCalls");
    sessionsEl.appendChild(p);
    return;
  }
  for (const meta of metas) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "session-btn" +
      (meta.status === "live" ? " live" : "") +
      (meta.callSid === selectedCallSid ? " selected" : "");
    const dot = document.createElement("span");
    dot.className = "dot";
    const main = document.createElement("span");
    const title = document.createElement("span");
    title.textContent = t("call") + String(meta.code || "").slice(0, 12);
    const sub = document.createElement("span");
    sub.className = "meta";
    sub.textContent =
      " · " +
      String(meta.maskedFrom || "•••").slice(0, 20) +
      " · " +
      (meta.status === "live" ? t("live") : t("ended")) +
      " · " +
      fmtTime(meta.startedAt);
    main.append(title, sub);
    btn.append(dot, main);
    btn.addEventListener("click", () => {
      selectedCallSid = meta.callSid;
      followLatest = false;
      renderAll();
    });
    sessionsEl.appendChild(btn);
  }
  const live = metas.filter((m) => m.status === "live").length;
  statusState = live > 0 ? { kind: "live", live } : { kind: "waiting", live: 0 };
  renderStatus();
}

function renderTranscript() {
  transcriptEl.replaceChildren();
  const b = selectedCallSid ? sessions.get(selectedCallSid) : null;
  if (!b || b.bubbles.length === 0) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = t("noTranscript");
    transcriptEl.appendChild(p);
    return;
  }
  for (const bubble of b.bubbles) {
    const el = document.createElement("div");
    el.className =
      "bubble " +
      (["caller", "agent", "system"].includes(bubble.speaker) ? bubble.speaker : "system") +
      (bubble.partial ? " partial" : "");
    if (bubble.speaker !== "system") {
      const who = document.createElement("span");
      who.className = "who";
      who.textContent =
        bubble.speaker === "caller"
          ? bubble.partial
            ? t("callerSpeaking")
            : t("caller")
          : t("agent");
      el.appendChild(who);
    }
    el.appendChild(document.createTextNode(bubble.text));
    transcriptEl.appendChild(el);
  }
  const last = transcriptEl.lastElementChild;
  if (last) last.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

const callSummaries = new Map();
async function summarizeCall(callSid) {
  const b = sessions.get(callSid);
  if (!b) return;
  const turns = b.bubbles
    .filter((x) => (x.speaker === "caller" || x.speaker === "agent") && !x.partial)
    .map((x) => ({ speaker: x.speaker, text: x.text }));
  if (turns.length === 0) return;
  callSummaries.set(callSid, { loading: true });
  renderCallSummary();
  try {
    const res = await fetch("/api/call-summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ turns }),
    });
    const data = await res.json().catch(() => null);
    callSummaries.set(callSid, data && data.ok
      ? { text: data.summary, provider: data.provider }
      : { error: (data && data.error) || "Summary failed. Try again." });
  } catch {
    callSummaries.set(callSid, { error: "Summary failed. Try again." });
  }
  renderCallSummary();
}
function renderCallSummary() {
  const box = document.getElementById("call-summary-box");
  const text = document.getElementById("call-summary-text");
  if (!box || !text) return;
  const b = selectedCallSid ? sessions.get(selectedCallSid) : null;
  const hasTurns = b && b.bubbles.some(
    (x) => x.speaker === "caller" || x.speaker === "agent");
  box.hidden = !hasTurns;
  if (!hasTurns) return;
  const sum = callSummaries.get(selectedCallSid);
  text.textContent = !sum ? t("callSummaryEmpty")
    : sum.loading ? t("callSummaryLoading")
    : sum.error ? sum.error
    : sum.text + (sum.provider ? "\n(" + sum.provider + ")" : "");
}
document.getElementById("call-summary-btn")?.addEventListener("click", () => {
  if (selectedCallSid) summarizeCall(selectedCallSid);
});

function renderAll() {
  renderSessionList();
  renderTranscript();
  renderCallSummary();
}

function applyEvent(event) {
  if (!event || typeof event.kind !== "string" || typeof event.callSid !== "string") return;
  const b = bucket(event.callSid);
  switch (event.kind) {
    case "call_started":
      b.bubbles.push({ speaker: "system", text: t("callStarted") });
      if (followLatest) selectedCallSid = event.callSid;
      break;
    case "transcript": {
      if (typeof event.text !== "string") return;
      const text = event.text.slice(0, 4000);
      const lastBubble = b.bubbles[b.bubbles.length - 1];
      if (event.partial === true) {
        if (lastBubble && lastBubble.partial) lastBubble.text = text;
        else b.bubbles.push({ speaker: "caller", text, partial: true });
      } else {
        if (lastBubble && lastBubble.partial) b.bubbles.pop();
        b.bubbles.push({ speaker: event.speaker, text });
      }
      break;
    }
    case "interrupt":
      b.bubbles.push({ speaker: "system", text: t("interrupted") });
      break;
    case "call_forwarded":
      b.bubbles.push({ speaker: "system", text: t("callForwarded") });
      break;
    case "call_ended":
      b.bubbles.push({ speaker: "system", text: t("callEnded") });
      if (!callSummaries.has(event.callSid)) {
        setTimeout(() => summarizeCall(event.callSid), 300);
      }
      break;
  }
  if (b.bubbles.length > 300) b.bubbles.splice(0, b.bubbles.length - 300);
}

function applyMeta(meta) {
  if (!meta || typeof meta.callSid !== "string") return;
  bucket(meta.callSid).meta = meta;
}

function handleMessage(msg) {
  if (!msg || typeof msg.kind !== "string") return;
  if (msg.kind === "snapshot" && Array.isArray(msg.sessions)) {
    sessions.clear();
    for (const record of msg.sessions.slice(0, 20)) {
      applyMeta(record);
      if (Array.isArray(record.events)) {
        for (const event of record.events) applyEvent(event);
      }
    }
    const newest = msg.sessions[0];
    if (newest && followLatest) selectedCallSid = newest.callSid;
    renderAll();
  } else if (msg.kind === "sessions" && Array.isArray(msg.sessions)) {
    for (const meta of msg.sessions.slice(0, 20)) applyMeta(meta);
    const newest = msg.sessions[0];
    if (newest && followLatest) selectedCallSid = newest.callSid;
    renderAll();
  } else if (msg.kind === "event") {
    applyEvent(msg.event);
    renderAll();
  }
}

let dashboardWs = null;
let wsRetryMs = 2000;
function connect() {
  const token = storageGet("sessionStorage", "roamreadyUserToken") || "";
  if (!token && !hasSessionMarker()) return; // dashboard requires sign-in
  if (dashboardWs && dashboardWs.readyState <= 1) return;
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(proto + "//" + location.host + "/dashboard-ws",
    token ? ["roamready-dashboard", token] : ["roamready-dashboard"]);
  dashboardWs = ws;
  ws.onopen = () => { wsRetryMs = 2000; };
  ws.onmessage = (msg) => {
    try {
      handleMessage(JSON.parse(msg.data));
    } catch {
      /* ignore malformed frames */
    }
  };
  ws.onclose = () => {
    if (dashboardWs === ws) dashboardWs = null;
    statusState = { kind: "disconnected", live: 0 }; renderStatus();
    if (storageGet("sessionStorage", "roamreadyUserToken") || hasSessionMarker()) {
      const wait = document.hidden ? 30000 : wsRetryMs;
      wsRetryMs = Math.min(30000, wsRetryMs * 2);
      setTimeout(connect, wait);
    }
  };
}

renderAll();
connect();
(function loadLanguages() {
  const apply = (languages) => {
    for (const id of ["user-language", "system-language"]) {
      const select = document.getElementById(id);
      if (!select) continue;
      const current = select.value;
      select.replaceChildren(...languages.map((lang) => {
        const opt = document.createElement("option");
        opt.value = lang.code;
        opt.textContent = lang.name;
        return opt;
      }));
      if (current) select.value = current;
    }
  };
  try {
    const cached = JSON.parse(storageGet("localStorage", "roamreadyLanguages") || "null");
    if (cached && Date.now() - cached.at < 86400000 && Array.isArray(cached.languages)) {
      apply(cached.languages);
      return;
    }
  } catch { /* refetch below */ }
  fetch("/api/languages").then((r) => r.json()).then((data) => {
    if (!data || !data.ok || !Array.isArray(data.languages)) return;
    storageSet("localStorage", "roamreadyLanguages",
      JSON.stringify({ at: Date.now(), languages: data.languages }));
    apply(data.languages);
  }).catch(() => {});
})();

/* ---- Account, knowledge (user + system), admin users ---- */
const $ = (id) => document.getElementById(id);
let userToken = storageGet("sessionStorage", "roamreadyUserToken") || "";
storageRemove("sessionStorage", "roamreadyAdminToken"); // legacy admin-password token

const apiInFlight = new Map();
async function api(path, options = {}) {
  const method = options.method || "GET";
  // Dedupe identical in-flight GETs (double tab clicks, parallel
  // loaders) into one Worker request.
  const dedupeKey = method === "GET" ? path + "|" + (options.token || "") : null;
  if (dedupeKey && apiInFlight.has(dedupeKey)) return apiInFlight.get(dedupeKey);
  const run = (async () => {
    const headers = { "Content-Type": "application/json" };
    if (options.token) headers.Authorization = "Bearer " + options.token;
    const controller = options.timeoutMs ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), options.timeoutMs) : null;
    try {
      const res = await fetch(path, {
        method,
        credentials: "same-origin",
        headers,
        signal: controller ? controller.signal : undefined,
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      return { status: res.status, data };
    } catch {
      return { status: 0, data: { ok: false, error: "Network error. Please try again." } };
    } finally {
      if (timer) clearTimeout(timer);
    }
  })();
  if (dedupeKey) {
    apiInFlight.set(dedupeKey, run);
    run.finally(() => apiInFlight.delete(dedupeKey));
  }
  return run;
}

/* Knowledge scopes: "user" = private knowledge of the signed-in user,
   "system" = admin knowledge used for real phone calls. Both share the
   same UI shape and endpoint suffixes under different base paths. */
const KNOWLEDGE_BASE = { user: "/api/knowledge", system: "/api/admin/knowledge" };
const KNOWLEDGE_STATE_PATH = { user: "/api/knowledge/state", system: "/api/admin/knowledge/state" };
const PROFILE_FIELDS = [
  ["agent-name", "agentName"], ["company-name", "companyName"], ["address", "address"],
  ["website", "website"], ["contact-phone", "contactPhone"], ["greeting", "greeting"],
  ["language", "language"], ["voice", "voice"],
];
const TONE_VALUES = ["Friendly", "Professional", "Concise", "Warm and patient", "Formal"];
const knowledgeData = { user: null, system: null };
const knowledgeInbox = { user: [], system: [] };
const knowledgeHistory = { user: [], system: [] };
const knowledgeAccess = { user: "loginToEdit", system: "adminOnly" };

/* Knowledge panels are role-exclusive: a regular Google user sees only
   "Your knowledge", an admin (ADMIN_EMAILS) sees only "System knowledge
   — real phone calls", and a guest sees a compact login note. Both
   panels start hidden in the HTML; while a saved session is being
   checked ("loading") everything stays hidden so the wrong panel
   never flashes. */
let knowledgeRole = "loading";
function applyKnowledgeRole(role) {
  knowledgeRole = role;
  $("knowledge-login-note").hidden = role !== "guest";
  $("user-knowledge-panel").hidden = role !== "user";
  $("system-knowledge-panel").hidden = role !== "admin";
}

const kel = (scope, suffix) => $(scope + "-" + suffix);
/* Voice preview: pre-generated demo clips stored as static files
   (/voices/*.mp3), played on select change or Preview click.
   Nothing is synthesized at runtime. */
const VOICE_PREVIEWS = {
  "": "/voices/default.mp3",
  "cgSgspJ2msm6clMCkdW9-v4": "/voices/jessica.mp3",
  "21m00Tcm4TlvDq8ikWAM-v4": "/voices/rachel.mp3",
  "EXAVITQu4vr4xnSDxMaL-v4": "/voices/bella.mp3",
  "ZF6FPAbjXT4488VcRRnw-v4": "/voices/amelia.mp3",
  "ErXwobaYiN019PkySvjV-v4": "/voices/antoni.mp3",
  "pNInz6obpgDQGcFmaJgB-v4": "/voices/adam.mp3",
  "TxGEqnHWrfWFTfGW9XjX-v4": "/voices/josh.mp3",
  "foH7s9fX31wFFH2yqrFa-v4": "/voices/vietnamese.mp3",
};
let voicePreviewAudio = null;
const PREVIEW_GREETINGS = {
  en: "Hi, I'm Romy from RoamReady. How can I help you today?",
  vi: "Xin chào, em là Romy từ RoamReady. Em có thể giúp gì cho anh chị hôm nay?",
  ru: "Здравствуйте, я Роми из RoamReady. Чем я могу вам помочь сегодня?",
  uk: "Доброго дня, я Ромі з RoamReady. Чим я можу вам допомогти сьогодні?",
  th: "สวัสดีค่ะ ดิฉันชื่อโรมี่จาก RoamReady วันนี้ให้ดิฉันช่วยอะไรดีคะ?",
  id: "Halo, saya Romy dari RoamReady. Ada yang bisa saya bantu hari ini?",
  ja: "こんにちは、RoamReadyのロミーです。本日はどのようなご用件でしょうか？",
  ko: "안녕하세요, RoamReady의 로미입니다. 오늘 무엇을 도와드릴까요?",
  zh: "您好，我是 RoamReady 的 Romy。今天有什么可以帮您的吗？",
  hi: "नमस्ते, मैं RoamReady से रोमी हूँ। आज मैं आपकी कैसे मदद कर सकती हूँ?",
  es: "Hola, soy Romy de RoamReady. ¿En qué puedo ayudarle hoy?",
  fr: "Bonjour, je suis Romy de RoamReady. Comment puis-je vous aider aujourd'hui ?",
  de: "Hallo, ich bin Romy von RoamReady. Wie kann ich Ihnen heute helfen?",
  it: "Ciao, sono Romy di RoamReady. Come posso aiutarla oggi?",
  pt: "Olá, sou a Romy da RoamReady. Como posso ajudar hoje?",
  nl: "Hallo, ik ben Romy van RoamReady. Hoe kan ik u vandaag helpen?",
  pl: "Dzień dobry, jestem Romy z RoamReady. W czym mogę dziś pomóc?",
  tr: "Merhaba, ben RoamReady'den Romy. Bugün size nasıl yardımcı olabilirim?",
  sv: "Hej, jag är Romy från RoamReady. Hur kan jag hjälpa dig idag?",
  da: "Hej, jeg er Romy fra RoamReady. Hvordan kan jeg hjælpe dig i dag?",
  fi: "Hei, olen Romy RoamReadysta. Kuinka voin auttaa sinua tänään?",
  cs: "Dobrý den, jsem Romy z RoamReady. Jak vám mohu dnes pomoci?",
  hu: "Üdvözlöm, Romy vagyok a RoamReadytől. Miben segíthetek ma?",
  ro: "Bună ziua, sunt Romy de la RoamReady. Cu ce vă pot ajuta astăzi?",
  bg: "Здравейте, аз съм Роми от RoamReady. С какво мога да ви помогна днес?",
  kn: "ನಮಸ್ಕಾರ, ನಾನು RoamReady ನಿಂದ ರೋಮಿ. ಇಂದು ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಹುದು?",
  ml: "നമസ്കാരം, ഞാൻ RoamReady-യിൽ നിന്നുള്ള റോമിയാണ്. ഇന്ന് ഞാൻ നിങ്ങളെ എങ്ങനെ സഹായിക്കാം?",
  mr: "नमस्कार, मी RoamReady मधून रोमी आहे. आज मी तुम्हाला कशी मदत करू शकते?",
  ta: "வணக்கம், நான் RoamReady-இல் இருந்து ரோமி. இன்று நான் உங்களுக்கு எப்படி உதவ முடியும்?",
  te: "నమస్కారం, నేను RoamReady నుండి రోమిని. ఈరోజు నేను మీకు ఎలా సహాయం చేయగలను?",
};
const MALE_VOICES = new Set([
  "ErXwobaYiN019PkySvjV-v4", "pNInz6obpgDQGcFmaJgB-v4",
  "TxGEqnHWrfWFTfGW9XjX-v4",
]);
function playVoicePreview(scope) {
  const select = kel(scope, "voice");
  const langSelect = kel(scope, "language");
  const lang = langSelect ? langSelect.value : "en-US";
  const base = lang.split("-")[0];
  if (voicePreviewAudio) { voicePreviewAudio.pause(); voicePreviewAudio.currentTime = 0; }
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  // Stored clips cover English/Vietnamese; other languages speak the
  // translated greeting in that language via the browser voice.
  if ((base === "en" || base === "vi") && select && VOICE_PREVIEWS[select.value]) {
    voicePreviewAudio = new Audio(VOICE_PREVIEWS[select.value]);
    voicePreviewAudio.play().catch(() => {});
    return;
  }
  if (!("speechSynthesis" in window)) return;
  if (speechSynthesis.getVoices().length === 0) {
    speechSynthesis.addEventListener("voiceschanged",
      () => playVoicePreview(scope), { once: true });
    return;
  }
  const utter = new SpeechSynthesisUtterance(
    PREVIEW_GREETINGS[base] || PREVIEW_GREETINGS.en);
  utter.lang = lang;
  const voices = speechSynthesis.getVoices();
  const male = select && MALE_VOICES.has(select.value);
  const match = voices.filter((v) => v.lang && v.lang.startsWith(base));
  // Browser voices rarely label gender; match known voice names and
  // never fall back to a known male voice for a female character.
  const MALE_NAMES = /pavel|dmitri|yuri|boris|david|daniel|george|james|microsoft (pavel|dmitry)|\bmale\b/i;
  const FEMALE_NAMES = /irina|svetlana|ekaterina|elena|olga|natasha|zira|samantha|female|milena|katya|anna|maria|lucia|paulina|helena/i;
  const pool = male
    ? match.filter((v) => MALE_NAMES.test(v.name))
    : match.filter((v) => !MALE_NAMES.test(v.name));
  utter.voice = pool.find((v) =>
    (male ? MALE_NAMES : FEMALE_NAMES).test(v.name)) || pool[0] || null;
  utter.pitch = male ? 0.9 : 1.1;
  speechSynthesis.speak(utter);
}
for (const scope of ["user", "system"]) {
  const select = kel(scope, "voice");
  if (select) select.addEventListener("change", () => playVoicePreview(scope));
  const langSelect = kel(scope, "language");
  if (langSelect) langSelect.addEventListener("change", () => playVoicePreview(scope));
  const btn = kel(scope, "voice-preview");
  if (btn) btn.addEventListener("click", () => playVoicePreview(scope));
}


function renderKnowledgeAccess() {
  for (const scope of ["user", "system"]) {
    const el = kel(scope, "knowledge-access");
    if (el) el.textContent = t(knowledgeAccess[scope]);
  }
}

function setActionStatus(scope, suffix, text, isError) {
  const el = kel(scope, suffix);
  if (!el) return;
  el.textContent = text || "";
  el.classList.toggle("error", Boolean(isError));
}

async function withBusy(btn, fn) {
  if (btn) btn.disabled = true;
  try { return await fn(); } finally { if (btn) btn.disabled = false; }
}

function summaryStatusText(scope) {
  const k = knowledgeData[scope];
  if (k && k.summaryUpdatedAt) {
    return t("summaryUpdated") + ": " + new Date(k.summaryUpdatedAt).toLocaleString() + ".";
  }
  return t("noSummary");
}

function renderDocList(scope) {
  const boxes = [kel(scope, "doc-list"), kel(scope, "crawl-doc-list")].filter(Boolean);
  if (!boxes.length) return;
  const docs = (knowledgeData[scope] && knowledgeData[scope].docs) || [];
  for (const box of boxes) {
  box.replaceChildren();
  if (docs.length === 0) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = t("noDocs");
    box.appendChild(p);
    continue;
  }
  for (const doc of docs) {
    const row = document.createElement("div");
    row.className = "doc-row";
    const main = document.createElement("span");
    main.className = "doc-main";
    const title = document.createElement("span");
    title.className = "doc-title";
    title.textContent = doc.title || doc.sourceUrl || doc.id || "";
    const meta = document.createElement("span");
    meta.className = "doc-meta";
    meta.textContent =
      (doc.sourceType === "url" ? t("sourceUrl") : t("sourceFile")) +
      (doc.sourceUrl ? " · " + doc.sourceUrl : "") +
      " · " + (Number(doc.chars) || 0).toLocaleString() + " " + t("chars") +
      (doc.updatedAt || doc.createdAt
        ? " · " + new Date(doc.updatedAt || doc.createdAt).toLocaleString() : "");
    main.append(title, meta);
    row.appendChild(main);
    if (doc.sourceType === "url" || doc.sourceUrl) {
      const recrawl = document.createElement("button");
      recrawl.type = "button";
      recrawl.className = "ghost-btn doc-btn";
      recrawl.textContent = t("recrawl");
      recrawl.addEventListener("click", (e) =>
        docAction(scope, "/docs/recrawl", { id: doc.id }, e.currentTarget, "saved"));
      row.appendChild(recrawl);
    }
    const del = document.createElement("button");
    del.type = "button";
    del.className = "ghost-btn doc-btn";
    del.textContent = t("deleteDoc");
    del.addEventListener("click", (e) =>
      docAction(scope, "/docs/delete", { id: doc.id }, e.currentTarget, "deleted"));
    row.appendChild(del);
    box.appendChild(row);
  }
  }
}

/* Muse review inbox: status of each website URL submitted from this
   panel (scanning -> waiting for Muse -> Muse checked + note). */
function renderInbox(scope) {
  const box = kel(scope, "inbox-list");
  if (!box) return;
  box.replaceChildren();
  const records = knowledgeInbox[scope] || [];
  if (records.length === 0) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = t("inboxEmpty");
    box.appendChild(p);
    return;
  }
  for (const record of records.slice(0, 5)) {
    const row = document.createElement("div");
    row.className = "doc-row inbox-row";
    const main = document.createElement("span");
    main.className = "doc-main";
    const title = document.createElement("span");
    title.className = "doc-title";
    title.textContent = record.sourceUrl || "";
    const meta = document.createElement("span");
    meta.className = "doc-meta";
    const statusKey =
      record.status === "reviewed" ? "inboxReviewed"
      : record.status === "failed" ? "inboxFailed"
      : "inboxPending";
    const pages = Array.isArray(record.pages) ? record.pages : [];
    meta.textContent =
      t(statusKey) +
      (pages.length
        ? " · " + t("inboxPages")
            .replace("{n}", String(pages.length))
            .replace("{chars}", (Number(record.totalChars) || 0).toLocaleString())
        : "") +
      (record.createdAt
        ? " · " + new Date(record.createdAt).toLocaleString() : "") +
      (record.status === "failed" && record.error ? " · " + record.error : "") +
      (record.reviewNote ? " — " + record.reviewNote : "");
    main.append(title, meta);
    row.appendChild(main);
    box.appendChild(row);
  }
}

function renderTestHistory(scope) {
  const box = kel(scope, "test-history");
  if (!box) return;
  box.replaceChildren();
  for (const entry of knowledgeHistory[scope].slice(0, 5)) {
    const div = document.createElement("div");
    div.className = "hist";
    div.textContent = "Q: " + entry.question + " — A: " + entry.reply;
    box.appendChild(div);
  }
}

/* Re-render the parts that follow the UI language / server state without
   clobbering unsaved profile or summary edits in the inputs. */
function renderKnowledgeDynamic(scope) {
  const k = knowledgeData[scope];
  const meta = kel(scope, "knowledge-meta");
  if (meta) {
    meta.textContent = k
      ? t(scope === "user" ? "your" : "system") + " · " + t("version") + " " + (k.version ?? "—")
      : "";
  }
  renderDocList(scope);
  renderInbox(scope);
  renderTestHistory(scope);
  if (k) setActionStatus(scope, "summary-status", summaryStatusText(scope), false);
}

function renderKnowledge(scope, knowledge) {
  knowledgeData[scope] = knowledge || null;
  const profile = (knowledge && knowledge.profile) || {};
  for (const [suffix, field] of PROFILE_FIELDS) {
    const input = kel(scope, suffix);
    if (input) input.value = profile[field] || "";
  }
  const tone = profile.tone || "";
  const toneSelect = kel(scope, "tone");
  const toneCustom = kel(scope, "tone-custom");
  if (TONE_VALUES.includes(tone)) {
    toneSelect.value = tone;
    toneCustom.value = "";
  } else {
    toneSelect.value = "";
    toneCustom.value = tone;
  }
  kel(scope, "summary").value = (knowledge && knowledge.summary) || "";
  renderKnowledgeDynamic(scope);
}

function clearKnowledge(scope) {
  knowledgeData[scope] = null;
  knowledgeInbox[scope] = [];
  knowledgeHistory[scope] = [];
  kel(scope, "knowledge-editor").hidden = true;
  for (const [suffix] of PROFILE_FIELDS) kel(scope, suffix).value = "";
  kel(scope, "tone").value = "Friendly";
  kel(scope, "tone-custom").value = "";
  kel(scope, "summary").value = "";
  kel(scope, "doc-file").value = "";
  kel(scope, "doc-url").value = "";
  kel(scope, "test-question").value = "";
  kel(scope, "test-reply").replaceChildren();
  for (const suffix of ["profile-status", "doc-status", "crawl-status", "summary-status", "export-status"]) {
    setActionStatus(scope, suffix, "", false);
  }
  renderKnowledgeDynamic(scope);
}

/* POST to a knowledge endpoint; on success re-render from the returned
   knowledge object, or reload state when the response omits it. */
async function knowledgePost(scope, suffix, body, statusSuffix, okKey) {
  let result;
  try {
    result = await api(KNOWLEDGE_BASE[scope] + suffix, { method: "POST", token: userToken, body });
  } catch {
    setActionStatus(scope, statusSuffix, t("saveFailed"), true);
    return null;
  }
  const { data } = result;
  if (!data.ok) {
    setActionStatus(scope, statusSuffix, localizedError(data, "saveFailed"), true);
    return null;
  }
  if (Array.isArray(data.inbox)) knowledgeInbox[scope] = data.inbox;
  if (data.knowledge) renderKnowledge(scope, data.knowledge);
  else await refreshKnowledge(scope);
  if (okKey) setActionStatus(scope, statusSuffix, t(okKey), false);
  return data;
}

function docAction(scope, suffix, body, btn, okKey) {
  return withBusy(btn, () => knowledgePost(scope, suffix, body, "doc-status", okKey));
}

async function refreshKnowledge(scope) {
  let result;
  try {
    result = await api(KNOWLEDGE_STATE_PATH[scope], { token: userToken });
  } catch {
    return { ok: false, data: {} };
  }
  const { status, data } = result;
  if (scope === "user") {
    if (status === 200 && data.ok && data.knowledge) {
      knowledgeAccess.user = "signedIn";
      kel("user", "knowledge-editor").hidden = false;
      knowledgeHistory.user = Array.isArray(data.testHistory) ? data.testHistory : [];
      knowledgeInbox.user = Array.isArray(data.inbox) ? data.inbox : [];
      renderKnowledge("user", data.knowledge);
      renderKnowledgeAccess();
      return { ok: true, data };
    }
    return { ok: false, data };
  }
  // system scope: knowledge is present only for admins
  if (data.ok && data.isAdmin && data.knowledge) {
    knowledgeInbox.system = Array.isArray(data.inbox) ? data.inbox : [];
    knowledgeAccess.system = "admin";
    kel("system", "knowledge-editor").hidden = false;
    renderKnowledge("system", data.knowledge);
    if (data.chatKnowledge) renderChatKnowledge(data.chatKnowledge);
  } else {
    knowledgeAccess.system = "adminOnly";
    clearKnowledge("system");
  }
  renderKnowledgeAccess();
  return { ok: Boolean(data.ok), data };
}

let bootstrapConfig = null;
let isAdminUser = false;
const loginJustCompleted =
  new URLSearchParams(location.search).get("login") === "ok";
if (loginJustCompleted) {
  history.replaceState(null, "", location.pathname + location.hash);
}
function setAuthGate(state) {
  document.body.classList.remove("auth-checking", "guest", "authed");
  document.body.classList.add(state);
}
function applySettingTabVisibility() {
  const show = isAdminUser;
  const tab = $("tab-setting"); if (tab) tab.hidden = !show;
  const m = $("mobile-tab-setting"); if (m) m.hidden = !show;
  if (!show && (location.hash === "#setting" || location.hash === "#users")) {
    activateTab("live", false);
  } else if (show && (location.hash === "#setting" || location.hash === "#users")) {
    activateTab("setting", false);
  }
}
async function loadBootstrap() {
 try {
  userToken = storageGet("sessionStorage", "roamreadyUserToken") || userToken || "";
  if (userToken || hasSessionMarker() || loginJustCompleted) {
    applyKnowledgeRole("loading");
    $("google-signin").hidden = true;
    $("user-box").hidden = false;
  }
  const { status, data } = await api("/api/bootstrap", {
    token: userToken, timeoutMs: 10000,
  });
  if (!data || !data.ok) {
    setAuthGate("guest");
    applyKnowledgeRole("guest");
    googleSignInError(status === 0
      ? "Could not reach the server to load your session. Please reload or click Login again."
      : "Could not load your session. Please click Login again.");
    return;
  }
  bootstrapConfig = data.config || bootstrapConfig;
  if (typeof data.billingBalance === "number") {
    currentBillingBalance = data.billingBalance;
    const el = document.getElementById("header-credit-text");
    if (el) el.textContent = Number(data.billingBalance).toLocaleString() + " credits";
    renderNumberCreditNotice();
  }
  if (data.sessionInvalid) {
    userToken = "";
    storageRemove("sessionStorage", "roamreadyUserToken");
  }
  isAdminUser = Boolean(data.signedIn && data.isAdmin);
  if (data.maintenance && data.maintenance.enabled && !isAdminUser) {
    if (new URLSearchParams(location.search).get("admin") === "1") {
      if (data.signedIn) {
        try {
          await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
        } catch { /* gate below still lets admin sign in */ }
        userToken = "";
        storageRemove("sessionStorage", "roamreadyUserToken");
        document.cookie = "roamready_signed_in=; Path=/; Max-Age=0; Secure; SameSite=Lax";
      }
      setAuthGate("guest");
      applyKnowledgeRole("guest");
      return;
    }
    if (data.signedIn) {
      try {
        await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      } catch { /* redirect below still applies */ }
      userToken = "";
      storageRemove("sessionStorage", "roamreadyUserToken");
      document.cookie = "roamready_signed_in=; Path=/; Max-Age=0; Secure; SameSite=Lax";
    }
    location.replace("/maintenance");
    return;
  }
  if (data.maintenance) {
    const box = document.getElementById("maintenance-enabled");
    const input = document.getElementById("maintenance-message");
    if (box) box.checked = Boolean(data.maintenance.enabled);
    if (input) input.value = data.maintenance.message || "";
  }
  document.body.classList.toggle("role-admin", isAdminUser);
  document.body.classList.toggle("role-user", Boolean(data.signedIn && !isAdminUser));
  applySettingTabVisibility();
  // Session restore must not bounce a Polar return (#billing-topup)
  // back to the saved tab / homepage.
  restoreBillingReturn(true);
  if (!data.signedIn) {
    setAuthGate("guest");
    $("user-box").hidden = true;
    $("google-signin").hidden = false;
    applyKnowledgeRole("guest");
    knowledgeAccess.user = "loginToEdit";
    knowledgeAccess.system = "adminOnly";
    clearKnowledge("user");
    clearKnowledge("system");
    renderKnowledgeAccess();
    if (loginJustCompleted) {
      googleSignInError(
        "Login succeeded, but the dashboard could not read the saved session. Please click Login again.");
    }
    return;
  }
  setAuthGate("authed");
  connect();
  $("user-box").hidden = false;
  $("google-signin").hidden = true;
  $("google-status").hidden = true;
  if (data.isAdmin) {
    applyKnowledgeRole("admin");
    clearKnowledge("user");
    knowledgeInbox.system = Array.isArray(data.inbox) ? data.inbox : [];
    knowledgeAccess.system = "admin";
    kel("system", "knowledge-editor").hidden = false;
    renderKnowledge("system", data.knowledge);
  } else {
    applyKnowledgeRole("user");
    clearKnowledge("system");
    knowledgeAccess.user = "signedIn";
    kel("user", "knowledge-editor").hidden = false;
    knowledgeHistory.user = Array.isArray(data.testHistory) ? data.testHistory : [];
    knowledgeInbox.user = Array.isArray(data.inbox) ? data.inbox : [];
    renderKnowledge("user", data.knowledge);
  }
  try { renderKnowledgeAccess(); } catch (err) { console.error(err); }
  try { if (data.phone) renderPhoneSetup(data.phone); } catch (err) { console.error(err); }
 } catch (err) {
  reportClientError("bootstrap: " + String(err && err.message || err).slice(0, 400));
  setAuthGate("guest");
  applyKnowledgeRole("guest");
  googleSignInError(
    "Dashboard could not load your session. Please reload or click Login again.");
 }
}
const loadUserState = loadBootstrap;

for (const scope of ["user", "system"]) {
  kel(scope, "profile-save").addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
    const profile = {};
    for (const [suffix, field] of PROFILE_FIELDS) profile[field] = kel(scope, suffix).value.trim();
    profile.tone = kel(scope, "tone-custom").value.trim() || kel(scope, "tone").value;
    await knowledgePost(scope, "/profile", { profile }, "profile-status", "saved");
  }));

  kel(scope, "doc-upload").addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
    const file = kel(scope, "doc-file").files[0];
    if (!file) { setActionStatus(scope, "doc-status", t("chooseFile"), true); return; }
    if (file.size > 512 * 1024) { setActionStatus(scope, "doc-status", t("fileTooLarge"), true); return; }
    let text;
    try { text = await file.text(); } catch {
      setActionStatus(scope, "doc-status", t("saveFailed"), true);
      return;
    }
    const data = await knowledgePost(scope, "/docs", { name: file.name, text }, "doc-status", "added");
    if (data) kel(scope, "doc-file").value = "";
  }));

  const addUrl = (btn) => withBusy(btn, async () => {
    const url = kel(scope, "doc-url").value.trim();
    if (!url) return;
    setActionStatus(scope, "crawl-status", t("inboxScanning"), false);
    const data = await knowledgePost(scope, "/docs/url", { url }, "crawl-status", null);
    if (!data) await refreshKnowledge(scope);
    if (data) {
      kel(scope, "doc-url").value = "";
      const n = typeof data.pagesAdded === "number" ? data.pagesAdded : 1;
      setActionStatus(scope, "crawl-status",
        n > 1 ? t("pagesAdded").replace("{n}", String(n)) : t("added"), false);
    }
  });
  kel(scope, "doc-add-url").addEventListener("click", (e) => addUrl(e.currentTarget));
  kel(scope, "doc-url").addEventListener("keydown", (e) => {
    if (e.key === "Enter") addUrl(kel(scope, "doc-add-url"));
  });

  kel(scope, "summarize").addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
    const data = await knowledgePost(scope, "/summarize", {}, "summary-status", null);
    if (data) {
      if (typeof data.summary === "string") kel(scope, "summary").value = data.summary;
      setActionStatus(scope, "summary-status", summaryStatusText(scope), false);
    }
  }));

  kel(scope, "summary-save").addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
    const data = await knowledgePost(
      scope, "/summary", { summary: kel(scope, "summary").value }, "summary-status", null);
    if (data) {
      setActionStatus(scope, "summary-status",
        t("saved") + " " + summaryStatusText(scope), false);
    }
  }));

  const exportKnowledge = (format) => (btn) => withBusy(btn, async () => {
    const data = await knowledgePost(scope, "/export", {
      format,
      includeContent: kel(scope, "export-content").checked,
    }, "export-status", null);
    if (!data || typeof data.content !== "string") return;
    const blob = new Blob([data.content], { type: data.contentType || "text/plain" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = data.filename || ("roamready-knowledge." + format);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    setActionStatus(scope, "export-status", t("saved"), false);
  });
  kel(scope, "export-md").addEventListener("click", (e) => exportKnowledge("md")(e.currentTarget));
  kel(scope, "export-json").addEventListener("click", (e) => exportKnowledge("json")(e.currentTarget));

  const askAgent = (btn) => withBusy(btn, async () => {
    const question = kel(scope, "test-question").value.trim();
    if (!question) return;
    const box = kel(scope, "test-reply");
    box.replaceChildren();
    const bubble = document.createElement("div");
    bubble.className = "bubble agent";
    bubble.textContent = t("thinking");
    box.appendChild(bubble);
    let data = {};
    try {
      ({ data } = await api(KNOWLEDGE_BASE[scope] + "/test", {
        method: "POST", token: userToken, body: { question },
      }));
    } catch { /* fall through to the error bubble */ }
    bubble.textContent = data.ok ? data.reply : localizedError(data, "testFailed");
    if (data.ok) {
      knowledgeHistory[scope].unshift(
        { question, reply: data.reply, at: Date.now(), version: data.version });
      renderTestHistory(scope);
    }
  });
  kel(scope, "test-run").addEventListener("click", (e) => askAgent(e.currentTarget));
  kel(scope, "test-question").addEventListener("keydown", (e) => {
    if (e.key === "Enter") askAgent(kel(scope, "test-run"));
  });
}

/* Google login is a plain OAuth redirect link (/auth/google/start).
   No GIS script and no popup, so Brave Shields blocking
   accounts.google.com/gsi/client can never leave Login disabled. */
function startGoogleSignIn() {
  location.href = "/auth/google/start";
}
function setGoogleBusy() {
  // Login links are always enabled; nothing waits on Google scripts.
  const btn = $("google-signin");
  if (btn) { btn.removeAttribute("disabled"); btn.setAttribute("aria-busy", "false"); }
  const gateBtn = $("gate-login");
  if (gateBtn) { gateBtn.removeAttribute("disabled"); gateBtn.setAttribute("aria-busy", "false"); }
}
function googleSignInError(message) {
  setGoogleBusy();
  $("google-status").hidden = false;
  $("google-status").textContent = message;
  const gateStatus = $("gate-status");
  if (gateStatus) { gateStatus.hidden = false; gateStatus.textContent = message; }
}
// Returning from a failed/cancelled redirect: show why, stay enabled.
if (new URLSearchParams(location.search).has("login_error")) {
  const code = new URLSearchParams(location.search).get("login_error");
  history.replaceState(null, "", location.pathname + location.hash);
  googleSignInError(code === "disabled"
    ? "This account has been disabled by the admin."
    : code === "session_not_saved"
      ? "Login succeeded, but the session was not saved. Please click Login again."
      : "Google sign-in did not complete. Please click Login to try again.");
}

$("sign-out").addEventListener("click", async () => {
  try {
    await fetch("/api/auth/logout", {
      method: "POST", credentials: "same-origin", keepalive: true,
    });
  } catch { /* local cleanup below still runs */ }
  document.cookie = "roamready_signed_in=; Path=/; Max-Age=0; Secure; SameSite=Lax";
  // End the local session before leaving so the homepage (and any later
  // dashboard visit) starts as a guest. Clear authenticated data from
  // memory and the DOM as well; replace() keeps the signed-in dashboard
  // out of the Back-button history.
  userToken = "";
  storageRemove("sessionStorage", "roamreadyUserToken");
  storageRemove("sessionStorage", "roamreadyAdminToken");
  apiInFlight.clear();
  isAdminUser = false;
  document.body.classList.remove("role-admin", "role-user");
  applySettingTabVisibility();
  $("user-box").hidden = true;
  $("google-signin").hidden = false;
  $("google-status").hidden = true;
  applyKnowledgeRole("guest");
  knowledgeAccess.user = "loginToEdit";
  knowledgeAccess.system = "adminOnly";
  clearKnowledge("user");
  clearKnowledge("system");
  renderKnowledgeAccess();
  for (const id of ["users-list", "users-pagination", "owned-results", "number-results", "chat-doc-list", "chat-test-reply"]) {
    const el = $(id);
    if (el) el.replaceChildren();
  }
  for (const el of document.querySelectorAll("input, textarea, select")) {
    if (el.type === "checkbox" || el.type === "radio") el.checked = false;
    else if (el.tagName === "SELECT") el.selectedIndex = 0;
    else el.value = "";
  }
  setGoogleBusy();
  if (typeof syncMobileMenu === "function") syncMobileMenu();
  location.replace("/");
});

// If the browser restores this dashboard from its back/forward cache
// after logout, do not show the old signed-in page again.
window.addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  // A bfcache-restored dashboard still shows its pre-login guest DOM
  // and never reruns app.js/bootstrap. Re-read the session marker and
  // bootstrap again instead of silently staying on Login.
  userToken = storageGet("sessionStorage", "roamreadyUserToken") || "";
  if (userToken || hasSessionMarker()) {
    loadBootstrap();
  } else if (document.body.classList.contains("authed")) {
    location.replace("/");
  }
});

/* --- Phone number setup card (admin edits the number, public status) --- */
function phoneUrls() {
  return {
    webhook: location.origin + "/twiml",
    relay: "wss://" + location.host + "/relay",
  };
}

async function copyText(text, btn) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
  }
  const old = btn.textContent;
  btn.textContent = ok ? t("copied") : t("copyFailed");
  setTimeout(() => { btn.textContent = t("copy"); }, 1600);
}

/* ---- Timezone picker: full US + Canada IANA zones, grouped ---- */
const TIMEZONE_GROUPS = [
  ["United States", [
    ["America/New_York", "Eastern — New York"],
    ["America/Detroit", "Eastern — Detroit"],
    ["America/Kentucky/Louisville", "Eastern — Louisville"],
    ["America/Kentucky/Monticello", "Eastern — Monticello, Kentucky"],
    ["America/Indiana/Indianapolis", "Eastern — Indianapolis"],
    ["America/Indiana/Vincennes", "Eastern — Vincennes, Indiana"],
    ["America/Indiana/Winamac", "Eastern — Winamac, Indiana"],
    ["America/Indiana/Marengo", "Eastern — Marengo, Indiana"],
    ["America/Indiana/Petersburg", "Eastern — Petersburg, Indiana"],
    ["America/Indiana/Vevay", "Eastern — Vevay, Indiana"],
    ["America/Chicago", "Central — Chicago"],
    ["America/Indiana/Tell_City", "Central — Tell City, Indiana"],
    ["America/Indiana/Knox", "Central — Knox, Indiana"],
    ["America/Menominee", "Central — Menominee, Michigan"],
    ["America/North_Dakota/Center", "Central — Center, North Dakota"],
    ["America/North_Dakota/New_Salem", "Central — New Salem, North Dakota"],
    ["America/North_Dakota/Beulah", "Central — Beulah, North Dakota"],
    ["America/Denver", "Mountain — Denver"],
    ["America/Boise", "Mountain — Boise"],
    ["America/Phoenix", "Mountain (no DST) — Phoenix, Arizona"],
    ["America/Los_Angeles", "Pacific — Los Angeles"],
    ["America/Anchorage", "Alaska — Anchorage"],
    ["America/Juneau", "Alaska — Juneau"],
    ["America/Sitka", "Alaska — Sitka"],
    ["America/Metlakatla", "Alaska — Metlakatla"],
    ["America/Yakutat", "Alaska — Yakutat"],
    ["America/Nome", "Alaska — Nome"],
    ["America/Adak", "Hawaii-Aleutian — Adak"],
    ["Pacific/Honolulu", "Hawaii (no DST) — Honolulu"],
  ]],
  ["Canada", [
    ["America/St_Johns", "Newfoundland — St. John's"],
    ["America/Halifax", "Atlantic — Halifax"],
    ["America/Glace_Bay", "Atlantic — Glace Bay"],
    ["America/Moncton", "Atlantic — Moncton"],
    ["America/Goose_Bay", "Atlantic — Goose Bay"],
    ["America/Blanc-Sablon", "Atlantic (no DST) — Blanc-Sablon"],
    ["America/Toronto", "Eastern — Toronto"],
    ["America/Montreal", "Eastern — Montreal"],
    ["America/Iqaluit", "Eastern — Iqaluit"],
    ["America/Atikokan", "Eastern (no DST) — Atikokan"],
    ["America/Winnipeg", "Central — Winnipeg"],
    ["America/Rainy_River", "Central — Rainy River"],
    ["America/Rankin_Inlet", "Central — Rankin Inlet"],
    ["America/Resolute", "Central — Resolute"],
    ["America/Regina", "Central (no DST) — Regina, Saskatchewan"],
    ["America/Swift_Current", "Central (no DST) — Swift Current, Saskatchewan"],
    ["America/Edmonton", "Mountain — Edmonton"],
    ["America/Cambridge_Bay", "Mountain — Cambridge Bay"],
    ["America/Inuvik", "Mountain — Inuvik"],
    ["America/Creston", "Mountain (no DST) — Creston"],
    ["America/Dawson_Creek", "Mountain (no DST) — Dawson Creek"],
    ["America/Fort_Nelson", "Mountain (no DST) — Fort Nelson"],
    ["America/Vancouver", "Pacific — Vancouver"],
    ["America/Whitehorse", "Pacific (no DST) — Whitehorse, Yukon"],
    ["America/Dawson", "Pacific (no DST) — Dawson, Yukon"],
  ]],
  ["International", [
    ["Asia/Ho_Chi_Minh", "Vietnam — Ho Chi Minh City"],
    ["Asia/Saigon", "Vietnam — Saigon (legacy name)"],
    ["Asia/Singapore", "Singapore"],
    ["Asia/Tokyo", "Japan — Tokyo"],
    ["Asia/Seoul", "South Korea — Seoul"],
    ["Asia/Shanghai", "China — Shanghai"],
    ["Asia/Kolkata", "India — Kolkata"],
    ["Asia/Dubai", "UAE — Dubai"],
    ["Europe/London", "United Kingdom — London"],
    ["Europe/Paris", "France — Paris"],
    ["Europe/Berlin", "Germany — Berlin"],
    ["Australia/Sydney", "Australia — Sydney"],
    ["Pacific/Auckland", "New Zealand — Auckland"],
    ["UTC", "UTC"],
  ]],
];

function tzOffsetLabel(zone, now) {
  try {
    const part = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, timeZoneName: "longOffset",
    }).formatToParts(now).find((p) => p.type === "timeZoneName");
    return part ? part.value.replace("GMT", "UTC") : "";
  } catch { return ""; }
}

let selectedTimezone = "Asia/Saigon";
function buildTimezoneOptions(filter) {
  const sel = $("biz-tz");
  if (!sel) return;
  const q = (filter || "").trim().toLowerCase();
  const now = new Date();
  sel.replaceChildren();
  const known = TIMEZONE_GROUPS.some(([, zones]) => zones.some(([z]) => z === selectedTimezone));
  const groups = known ? TIMEZONE_GROUPS
    : [["Current", [[selectedTimezone, selectedTimezone]]], ...TIMEZONE_GROUPS];
  for (const [group, zones] of groups) {
    const matches = zones.filter(([zone, label]) =>
      !q || zone.toLowerCase().includes(q) || label.toLowerCase().includes(q) ||
      group.toLowerCase().includes(q) || zone === selectedTimezone);
    if (!matches.length) continue;
    const og = document.createElement("optgroup");
    og.label = group;
    for (const [zone, label] of matches) {
      const opt = document.createElement("option");
      opt.value = zone;
      opt.textContent = label + " (" + tzOffsetLabel(zone, now) + ") · " + zone;
      og.appendChild(opt);
    }
    sel.appendChild(og);
  }
  sel.value = selectedTimezone;
  updateTimezoneNow();
}
function updateTimezoneNow() {
  const el = $("biz-tz-now");
  if (!el) return;
  try {
    const time = new Intl.DateTimeFormat(undefined, {
      timeZone: selectedTimezone, weekday: "short", hour: "2-digit",
      minute: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset",
    }).format(new Date());
    el.textContent = t("timezoneNow").replace("{time}", time + " · " + selectedTimezone);
  } catch { el.textContent = ""; }
}
function setTimezone(zone) {
  selectedTimezone = zone || "Asia/Saigon";
  buildTimezoneOptions($("biz-tz-search") ? $("biz-tz-search").value : "");
}
$("biz-tz-search").addEventListener("input", (e) => buildTimezoneOptions(e.target.value));
$("biz-tz").addEventListener("change", (e) => {
  selectedTimezone = e.target.value;
  updateTimezoneNow();
});
buildTimezoneOptions("");
setInterval(updateTimezoneNow, 30000);

/* AI agent 24/7: while on, business-hours fields are ignored by the
   server, so grey them out (values are kept and still saved). The
   timezone is only used for the business window, so it greys too. */
function applyAlwaysOnState() {
  const on = $("always-on-24x7") && $("always-on-24x7").checked;
  for (const id of ["biz-start", "biz-end", "biz-tz-search", "biz-tz",
    "outside-action", "voicemail-message"]) {
    const el = $(id);
    if (el) el.disabled = Boolean(on);
  }
}
$("always-on-24x7").addEventListener("change", applyAlwaysOnState);


/* --- Knowledge sidebar: left menu + right content, like Phone setup.
   One selected section is remembered; both role scopes share it, but
   only the signed-in role's panel is visible (applyKnowledgeRole). --- */
const SETTING_SECTIONS = ["users", "chat", "email", "logs", "whatsapp", "maintenance"];
let settingSection = SETTING_SECTIONS.includes(storageGet("localStorage", "roamreadySettingSection"))
  ? storageGet("localStorage", "roamreadySettingSection") : "users";
const KNOWLEDGE_SECTIONS = ["profile", "documents", "crawl", "summary", "test", "inbox", "export"];
let knowledgeSection = KNOWLEDGE_SECTIONS.includes(storageGet("localStorage", "roamreadyKnowledgeSection"))
  ? storageGet("localStorage", "roamreadyKnowledgeSection") : "profile";
function selectKnowledgeSection(name, focus, scope, sync = true) {
  if (!KNOWLEDGE_SECTIONS.includes(name)) name = "profile";
  if (!isAdminUser && (name === "inbox" || name === "export")) name = "profile";
  knowledgeSection = name;
  storageSet("localStorage", "roamreadyKnowledgeSection", name);
  for (const item of document.querySelectorAll("[data-knowledge-section]")) {
    const selected = item.dataset.knowledgeSection === name;
    item.setAttribute("aria-selected", String(selected));
    item.tabIndex = selected ? 0 : -1;
    if (selected && focus && (!scope || item.dataset.knowledgeScope === scope)) item.focus();
  }
  for (const panel of document.querySelectorAll("[data-knowledge-panel]")) {
    panel.hidden = panel.dataset.knowledgePanel !== name;
  }
  if (sync && typeof syncMobileMenu === "function") syncMobileMenu();
}
for (const item of document.querySelectorAll("[data-knowledge-section]")) {
  item.addEventListener("click", () =>
    selectKnowledgeSection(item.dataset.knowledgeSection, false, item.dataset.knowledgeScope));
  item.addEventListener("keydown", (e) => {
    const idx = KNOWLEDGE_SECTIONS.indexOf(item.dataset.knowledgeSection);
    let next = null;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = KNOWLEDGE_SECTIONS[(idx + 1) % KNOWLEDGE_SECTIONS.length];
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = KNOWLEDGE_SECTIONS[(idx - 1 + KNOWLEDGE_SECTIONS.length) % KNOWLEDGE_SECTIONS.length];
    else if (e.key === "Home") next = KNOWLEDGE_SECTIONS[0];
    else if (e.key === "End") next = KNOWLEDGE_SECTIONS[KNOWLEDGE_SECTIONS.length - 1];
    if (next) { e.preventDefault(); selectKnowledgeSection(next, true, item.dataset.knowledgeScope); }
  });
}
selectKnowledgeSection(knowledgeSection, false, null, false);

/* --- Phone setup sidebar: left menu + right content (mobile: top tabs) --- */
let messagesLoadedOnce = false;
/* Declared early: selectPhoneSection() runs at script init and may
   call loadOwnedNumbers() before its definition site is reached. */
let ownedLoadedAt = 0;
let ownedNumbersCache = [];
const PHONE_SECTIONS = ["overview", "owned", "find", "messages", "forwarding", "hours", "limits", "spam", "test"];
/* Only sections with settings to save show a Save button: the
   global row serves Call forwarding, Business hours and Call
   limits; Spam blocking has its own save (blocklist + priority
   list). Overview, Purchased numbers, Find & buy, Messages and
   Test call have nothing to save, so no Save button shows there. */
const PHONE_GLOBAL_SAVE_SECTIONS = ["forwarding", "hours", "limits"];
let twilioKeysReady = false;
let currentBillingBalance = null;
function renderNumberCreditNotice() {
  const notice = document.getElementById("number-credit-notice");
  const text = document.getElementById("number-credit-notice-text");
  const topUp = document.getElementById("number-credit-topup");
  const search = document.getElementById("number-search");
  if (!notice || !text || !topUp || !search) return;
  if (currentBillingBalance === null) {
    notice.hidden = true;
    return;
  }
  const balance = Number(currentBillingBalance) || 0;
  // Admin manages the system number and is exempt from the user
  // credit gate, but still sees the notice so the rule is visible.
  const ready = isAdminUser || balance > 0;
  notice.hidden = false;
  notice.classList.toggle("ready", ready);
  text.textContent = t(isAdminUser
    ? "creditsSearchAdminNote"
    : ready ? "creditsReadyForSearch" : "creditsRequiredForSearch")
    .replace("{balance}", balance.toLocaleString());
  topUp.hidden = ready;
  search.disabled = !ready || !twilioKeysReady;
}
let phoneSection = PHONE_SECTIONS.includes(storageGet("localStorage", "roamreadyPhoneSection"))
  ? storageGet("localStorage", "roamreadyPhoneSection") : "overview";
let phoneAdminVisible = false;
function selectPhoneSection(name, focus) {
  if (!PHONE_SECTIONS.includes(name)) name = "overview";
  if (!isAdminUser && ["overview","forwarding","hours","limits"].includes(name)) {
    name = "find";
  }
  phoneSection = name;
  storageSet("localStorage", "roamreadyPhoneSection", name);
  for (const item of document.querySelectorAll("[data-phone-section]")) {
    const selected = item.dataset.phoneSection === name;
    item.setAttribute("aria-selected", String(selected));
    item.tabIndex = selected ? 0 : -1;
    if (selected && focus) item.focus();
  }
  for (const panel of document.querySelectorAll("[data-phone-panel]")) {
    const isAdminPanel = panel.classList.contains("phone-admin-only");
    panel.hidden = panel.dataset.phonePanel !== name || (isAdminPanel && !phoneAdminVisible);
  }
  const saveRow = $("phone-save-row");
  if (saveRow) {
    saveRow.hidden = !phoneAdminVisible ||
      !PHONE_GLOBAL_SAVE_SECTIONS.includes(name);
  }

  const current = $("phone-current-section");
  const activeItem = document.querySelector('[data-phone-section="' + name + '"]');
  if (current && activeItem) {
    current.dataset.i18n = activeItem.dataset.i18n;
    current.textContent = t(activeItem.dataset.i18n);
  }
  if (typeof syncMobileMenu === "function") syncMobileMenu();
  if (name === "owned" && twilioKeysReady &&
      typeof loadOwnedNumbers === "function") {
    loadOwnedNumbers();
  }
  if (name === "messages" && !messagesLoadedOnce) {
    messagesLoadedOnce = true;
    if (typeof loadOwnedNumbers === "function") loadOwnedNumbers();
    if (typeof loadSmsInbox === "function") loadSmsInbox();
    if (typeof loadWhatsAppInbox === "function") loadWhatsAppInbox();
  }
}
function setPhoneAdminVisible(visible) {
  phoneAdminVisible = Boolean(visible);
  for (const el of document.querySelectorAll(".phone-admin-only:not([data-phone-panel])")) {
    el.hidden = !phoneAdminVisible;
  }
  selectPhoneSection(phoneSection, false);
}
const phoneSidebar = $("phone-sidebar");
const phoneMenuToggle = $("phone-menu-toggle");
const phoneBackdrop = $("phone-backdrop");
function setPhoneMenu(open, refocus) {
  phoneSidebar.classList.toggle("open", open);
  phoneBackdrop.hidden = !open;
  phoneMenuToggle.setAttribute("aria-expanded", String(open));
  if (open) $("phone-menu-close").focus();
  else if (refocus) phoneMenuToggle.focus();
}
phoneMenuToggle.addEventListener("click", () =>
  setPhoneMenu(!phoneSidebar.classList.contains("open"), false));
$("phone-menu-close").addEventListener("click", () => setPhoneMenu(false, true));
phoneBackdrop.addEventListener("click", () => setPhoneMenu(false, false));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && phoneSidebar.classList.contains("open")) setPhoneMenu(false, true);
});
window.addEventListener("resize", () => {
  if (window.innerWidth > 820 && phoneSidebar.classList.contains("open")) setPhoneMenu(false, false);
});
for (const item of document.querySelectorAll("[data-phone-section]")) {
  item.addEventListener("click", () => {
    selectPhoneSection(item.dataset.phoneSection, false);
    if (window.innerWidth <= 820) setPhoneMenu(false, false);
  });
  item.addEventListener("keydown", (e) => {
    const idx = PHONE_SECTIONS.indexOf(item.dataset.phoneSection);
    let next = null;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = PHONE_SECTIONS[(idx + 1) % PHONE_SECTIONS.length];
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = PHONE_SECTIONS[(idx - 1 + PHONE_SECTIONS.length) % PHONE_SECTIONS.length];
    else if (e.key === "Home") next = PHONE_SECTIONS[0];
    else if (e.key === "End") next = PHONE_SECTIONS[PHONE_SECTIONS.length - 1];
    if (next) { e.preventDefault(); selectPhoneSection(next, true); }
  });
}
selectPhoneSection(phoneSection, false);

let lastPhoneData = null;
async function loadPhoneSetup() {
  const { data } = await api("/api/phone-setup", { token: userToken });
  renderPhoneSetup(data);
}
function renderPhoneSetup(data) {
  const urls = phoneUrls();
  $("webhook-url").textContent = urls.webhook;
  $("relay-url").textContent = urls.relay;
  lastPhoneData = data;
  if (!data.ok) {
    $("phone-status").textContent = t("phoneUnavailable");
    return;
  }
  const used = typeof data.usedMinutesToday === "number" ? data.usedMinutesToday : 0;
  $("used-minutes").textContent =
    t("usedToday").replace("{used}", String(used)) +
    (data.isAdmin && data.setup && data.setup.controls && data.setup.controls.dailyMinuteCap
      ? " / " + data.setup.controls.dailyMinuteCap
      : "") + ".";
  if (data.isAdmin && data.setup) {
    const setup = data.setup;
    const f = setup.forwarding || {};
    const c = setup.controls || {};
    setPhoneAdminVisible(true);

    selectedInboundNumber = setup.phoneNumber || "";
    $("fwd-enabled").checked = Boolean(f.enabled);
    $("fwd-number").value = f.number || "";
    $("fwd-dtmf").checked = f.onDtmfZero !== false;
    $("fwd-human").checked = f.onHumanRequest !== false;
    $("fwd-after-hours").checked = Boolean(f.afterHours);
    $("always-on-24x7").checked = Boolean(f.alwaysOn24x7);
    applyAlwaysOnState();
    $("biz-start").value = f.businessStart || "09:00";
    $("biz-end").value = f.businessEnd || "17:00";
    setTimezone(f.timezone || "Asia/Saigon");
    $("fwd-message").value = f.message || "";
    $("outside-action").value = c.outsideHoursAction || "forward";
    $("voicemail-message").value = c.voicemailMessage || "";
    $("ctl-duration").value = c.maxCallDurationSeconds ?? 240;
    $("ctl-concurrent").value = c.maxConcurrentCalls ?? 10;
    $("ctl-rate").value = c.rateLimitPerHour ?? 5;
    $("ctl-daily-cap").value = c.dailyMinuteCap ?? 0;
    $("blocklist").value = (setup.blocklist || []).join("\n");
    $("priority-list").value = (setup.priorityList || []).join("\n");
    const keysReady = Boolean(data.twilioConfigured);
    twilioKeysReady = keysReady;
    $("twilio-keys-status").textContent = keysReady ? t("twilioKeysReady") : t("twilioKeysWaiting");
    if (typeof data.billingBalance === "number") currentBillingBalance = data.billingBalance;
    renderNumberCreditNotice();
    $("number-balance").disabled = !keysReady;
    $("owned-refresh").disabled = !keysReady;
    // Load owned numbers eagerly so Purchased numbers and the
    // Send SMS From select are populated before either is opened;
    // the 60s cache in loadOwnedNumbers dedupes repeat renders.
    if (keysReady) loadOwnedNumbers();
    $("browser-call-btn").disabled = true;
    $("browser-call-status").textContent = setup.phoneNumber && keysReady
      ? t("browserCallWaiting")
      : t("browserCallWaiting");
    $("phone-status").textContent =
      (setup.phoneNumber
        ? t("configuredNumber") + setup.phoneNumber + " · v" + setup.version + "."
        : t("noNumber")) +
      (f.enabled && f.number ? " " + t("forwardingOn") + f.number + "." : "");
  } else {
    twilioKeysReady = Boolean(data.twilioConfigured);
    if (typeof data.billingBalance === "number") currentBillingBalance = data.billingBalance;
    renderNumberCreditNotice();
    setPhoneAdminVisible(false);
    if (twilioKeysReady) loadOwnedNumbers();
    $("blocklist").value = ((data.setup && data.setup.blocklist) || []).join("\n");
    $("priority-list").value = ((data.setup && data.setup.priorityList) || []).join("\n");

    $("phone-status").textContent =
      (data.setup && data.setup.configured
        ? t("number") + data.setup.phoneNumberMasked + "."
        : t("noNumber")) +
      (data.setup && data.setup.forwardingEnabled
        ? " " + t("forwardingOn") + data.setup.forwardingNumberMasked + "."
        : "");
  }
}

function phoneFormBody() {
  return {
    forwarding: {
      enabled: $("fwd-enabled").checked,
      number: $("fwd-number").value,
      onDtmfZero: $("fwd-dtmf").checked,
      onHumanRequest: $("fwd-human").checked,
      afterHours: $("fwd-after-hours").checked,
      alwaysOn24x7: $("always-on-24x7").checked,
      businessStart: $("biz-start").value,
      businessEnd: $("biz-end").value,
      timezone: selectedTimezone,
      message: $("fwd-message").value,
    },
    controls: {
      maxCallDurationSeconds: Number($("ctl-duration").value),
      maxConcurrentCalls: Number($("ctl-concurrent").value),
      rateLimitPerHour: Number($("ctl-rate").value),
      dailyMinuteCap: Number($("ctl-daily-cap").value),
      outsideHoursAction: $("outside-action").value,
      voicemailMessage: $("voicemail-message").value,
    },
    blocklist: $("blocklist").value,
    priorityList: $("priority-list").value,
  };
}


let selectedInboundNumber = "";
async function loadOwnedNumbers(force) {
  if (!force && ownedLoadedAt && Date.now() - ownedLoadedAt < 60_000) return;
  ownedLoadedAt = Date.now();
  const box = $("owned-results");
  if (!box) return;
  $("owned-status").textContent = t("ownedLoading");
  box.replaceChildren();
  const { data } = await api("/api/phone-setup/numbers/owned", {
    method: "POST", token: userToken, body: {},
  });
  if (!data.ok) {
    $("owned-status").textContent = localizedError(data, "saveFailed");
    return;
  }
  $("owned-status").textContent = data.numbers.length ? "" : t("noOwnedNumbers");
  ownedNumbersCache = data.numbers || [];
  renderSmsFromOptions();
  loadSmsInbox();
  for (const n of data.numbers) {
    const isSelected = Boolean(selectedInboundNumber) && n.phoneNumber === selectedInboundNumber;
    const row = document.createElement("div");
    row.className = "number-row" + (isSelected ? " number-row-selected" : "");
    const pick = document.createElement("label");
    pick.className = "inbound-pick";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "inbound-number";
    radio.checked = isSelected;
    radio.setAttribute("aria-label", t("selectInbound") + " " + n.phoneNumber);
    const pickText = document.createElement("span");
    pickText.textContent = isSelected ? t("receivingCalls") : t("selectInbound");
    if (isAdminUser) pick.append(radio, pickText);
    const num = document.createElement("span");
    num.className = "num";
    num.textContent = n.phoneNumber;
    if (Number(n.prettyScore) >= 50) {
      const badge = document.createElement("span");
      badge.className = "pretty-badge";
      badge.textContent = "★ " + t("prettyNumber");
      num.append(" ", badge);
    }
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = [capabilityText(n), n.country]
      .filter(Boolean).join(" · ");
    const details = document.createElement("dl");
    details.className = "owned-details";
    const fmtDate = (ms) => new Intl.DateTimeFormat(uiLang, {
      dateStyle: "medium", timeStyle: "short",
    }).format(ms);
    const addDetail = (label, value) => {
      if (!value) return;
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      details.append(dt, dd);
    };
    const boughtMs = Date.parse(n.dateCreated || "");
    if (Number.isFinite(boughtMs)) {
      addDetail(t("ownedPurchased"), fmtDate(boughtMs));
      const days = Math.max(0, Math.floor((Date.now() - boughtMs) / 86400000));
      addDetail(t("ownedOwnedFor"),
        days === 0 ? t("ownedToday") : t("ownedDays").replace("{n}", days));
      const renewal = new Date(boughtMs);
      renewal.setMonth(renewal.getMonth() + 1);
      while (renewal.getTime() <= Date.now()) renewal.setMonth(renewal.getMonth() + 1);
      addDetail(t("ownedRenewal"), fmtDate(renewal.getTime()));
    }
    if (n.renewalState === "warn" && n.renewalChargeAt) {
      addDetail(t("ownedRenewal"), t("renewalWarn")
        .replace("{credits}", Number(n.renewalCredits ?? 0).toLocaleString())
        .replace("{date}", fmtDate(n.renewalChargeAt)));
    }
    if ((n.renewalState === "grace" || n.renewalState === "charge" ||
        n.renewalState === "release") && n.renewalCredits) {
      addDetail(t("ownedRenewal"), t("renewalGrace")
        .replace("{credits}", Number(n.renewalCredits).toLocaleString()));
    }
    if (isAdminUser) addDetail(t("ownedRent"), n.monthlyPrice !== null && n.monthlyPrice !== undefined
      ? "$" + Number(n.monthlyPrice).toFixed(2) + t("perMonth")
      : t("priceUnknown"));
    if (isAdminUser) addDetail(t("ownedWebhook"), n.voiceUrl || t("ownedNoWebhook"));
    const usage = n.usage || { calls: 0, totalMinutes: 0, lastCallAt: null };
    addDetail(t("ownedLastCall"), usage.lastCallAt
      ? fmtDate(usage.lastCallAt) + " · " +
        t("ownedCalls").replace("{n}", usage.calls) + " · " +
        t("ownedMinutes").replace("{n}", usage.totalMinutes)
      : t("ownedNoCalls"));
    const updatedMs = Date.parse(n.dateUpdated || "");
    if (Number.isFinite(updatedMs)) addDetail(t("ownedUpdated"), fmtDate(updatedMs));
    radio.addEventListener("change", async () => {
      if (!radio.checked || isSelected) return;
      if (!window.confirm(t("confirmUseNumber").replace("{number}", n.phoneNumber))) {
        loadOwnedNumbers();
        return;
      }
      radio.disabled = true;
      const res = await api("/api/phone-setup/numbers/select", {
        method: "POST", token: userToken,
        body: { numberSid: n.sid, phoneNumber: n.phoneNumber, confirm: true },
      });
      $("owned-status").textContent = res.data.ok
        ? t("receivingCalls") + ": " + res.data.phoneNumber + "."
        : localizedError(res.data, "saveFailed");
      if (res.data.ok) {
        selectedInboundNumber = res.data.phoneNumber;
        if (res.data.setup && lastPhoneData) {
          renderPhoneSetup({ ...lastPhoneData, setup: res.data.setup });
        }
        loadOwnedNumbers(true);
      } else {
        loadOwnedNumbers(true);
      }
    });
    if (n.mine) {
      const renewBtn = document.createElement("button");
      renewBtn.type = "button";
      renewBtn.className = "ghost-btn";
      renewBtn.setAttribute("aria-pressed", String(n.autoRenew !== false));
      renewBtn.textContent = n.autoRenew === false
        ? t("autoRenewOff").replace("{date}",
            n.renewalAnniversary ? fmtDate(n.renewalAnniversary) : "")
        : t("autoRenewOn");
      renewBtn.addEventListener("click", async () => {
        renewBtn.disabled = true;
        const res = await api("/api/phone-setup/numbers/renewal", {
          method: "POST", token: userToken,
          body: { phoneNumber: n.phoneNumber, autoRenew: n.autoRenew === false },
        });
        if (res.data.ok) loadOwnedNumbers(true);
        else {
          renewBtn.disabled = false;
          $("owned-status").textContent = localizedError(res.data, "saveFailed");
        }
      });
      row.append(pick, num, meta, details, renewBtn);
    } else {
      row.append(pick, num, meta, details);
    }
    box.appendChild(row);
  }
}
$("owned-refresh").addEventListener("click", () => loadOwnedNumbers(true));

/* --- SMS: send form + inbox in Purchased numbers.
   Segment counting mirrors src/billing.ts countSmsSegments. --- */
let smsInboxCache = [];
let waInboxCache = [];
let messagesFilter = "all";
/* Outbound SMS rates come from the server (inbox payload); the
   fallback only covers US/CA + the default until that loads. */
let smsRatesCache = {
  inboundPerSegment: 2,
  outboundPerSegment: 3,
  outboundByCountry: { US: 3, CA: 3 },
  outboundDefaultPerSegment: 16,
  outboundCallingCodes: { "1": "US" },
};
function smsDestinationCountryClient(number) {
  const digits = String(number || "").replace(/\D/g, "");
  if (!digits) return null;
  const codes = smsRatesCache.outboundCallingCodes || {};
  for (const len of [3, 2, 1]) {
    if (codes[digits.slice(0, len)]) return codes[digits.slice(0, len)];
  }
  return null;
}
function smsOutboundCreditsPerSegmentClient(toNumber) {
  if (!toNumber) return smsRatesCache.outboundPerSegment ?? 3;
  const country = smsDestinationCountryClient(toNumber);
  const byCountry = smsRatesCache.outboundByCountry || {};
  return (country && byCountry[country]) ||
    smsRatesCache.outboundDefaultPerSegment || 16;
}
const SMS_GSM7_BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./" +
  "0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿" +
  "abcdefghijklmnopqrstuvwxyzäöñüà",
);
const SMS_GSM7_EXTENSION = new Set("^{}\\[]~|€\f");
/* Character counter info, mirroring src/billing.ts countSmsSegments:
   chars counts units toward the limit (GSM-7 extension chars = 2,
   UCS-2 emoji = 2 UTF-16 units); limit is the capacity of the
   current segment count (160/153 GSM-7, 70/67 UCS-2). */
function smsCounterInfo(body) {
  const text = typeof body === "string" ? body : "";
  let septets = 0;
  for (const ch of text) {
    if (SMS_GSM7_BASIC.has(ch)) septets += 1;
    else if (SMS_GSM7_EXTENSION.has(ch)) septets += 2;
    else {
      const units = text.length;
      const segments = units <= 70 ? 1 : Math.ceil(units / 67);
      return { chars: units, segments, encoding: "UCS-2",
        limit: segments === 1 ? 70 : segments * 67 };
    }
  }
  const segments = septets <= 160 ? 1 : Math.ceil(septets / 153);
  return { chars: septets, segments, encoding: "GSM-7",
    limit: segments === 1 ? 160 : segments * 153 };
}
function countSmsSegmentsClient(body) {
  return smsCounterInfo(body).segments;
}
function renderSmsFromOptions() {
  const select = $("sms-from");
  if (!select) return;
  const previous = select.value;
  select.replaceChildren();
  const capable = ownedNumbersCache.filter((n) => n.sms !== false);
  for (const n of capable) {
    const opt = document.createElement("option");
    opt.value = n.phoneNumber;
    opt.textContent = n.phoneNumber;
    select.appendChild(opt);
  }
  if (capable.some((n) => n.phoneNumber === previous)) select.value = previous;
  const sendBtn = $("sms-send");
  if (sendBtn) sendBtn.disabled = !capable.length;
  if (!capable.length) $("sms-status").textContent = t("smsNoNumber");
  else if ($("sms-status").textContent === t("smsNoNumber")) {
    $("sms-status").textContent = "";
  }
  updateSmsCounter();
}
function updateSmsCounter() {
  const counter = $("sms-counter");
  if (!counter) return;
  const info = smsCounterInfo($("sms-body") ? $("sms-body").value : "");
  const perSegment = smsOutboundCreditsPerSegmentClient(
    $("sms-to") ? $("sms-to").value.trim() : "");
  counter.textContent = t("smsCounter")
    .replace("{chars}", info.chars)
    .replace("{limit}", info.limit)
    .replace("{segments}", info.segments)
    .replace("{credits}", info.segments * perSegment);
}
function mergeMessages(smsList, waList, filter) {
  const merged = [
    ...(smsList || []).map((m) => ({ ...m, channel: "sms" })),
    ...(waList || []).map((m) => ({ ...m, channel: "whatsapp" })),
  ].filter((m) => m.direction !== "out")
    .sort((a, b) => (b.at || 0) - (a.at || 0));
  return !filter || filter === "all"
    ? merged : merged.filter((m) => m.channel === filter);
}
function updateDeleteSmsBtn() {
  const btn = $("sms-delete");
  if (btn) btn.disabled = !smsInboxCache.length;
}
function renderUnifiedInbox() {
  const box = $("unified-inbox");
  if (!box) return;
  updateDeleteSmsBtn();
  box.replaceChildren();
  const list = mergeMessages(smsInboxCache, waInboxCache, messagesFilter);
  if (!list.length) {
    const empty = document.createElement("p");
    empty.className = "sms-empty";
    empty.textContent = t("allMessagesEmpty");
    box.appendChild(empty);
    return;
  }
  for (const m of list) {
    const row = document.createElement("div");
    row.className = "sms-row";
    const chan = document.createElement("span");
    chan.className = "sms-dir msg-channel " + m.channel;
    chan.textContent = m.channel === "whatsapp" ? "WhatsApp" : "SMS";
    const dir = document.createElement("span");
    dir.className = "sms-dir" + (m.direction === "out" ? " out" : "");
    dir.textContent = t(m.direction === "out" ? "smsOut" : "smsIn");
    const main = document.createElement("div");
    main.className = "sms-main";
    const meta = document.createElement("div");
    meta.className = "sms-meta";
    const when = m.at ? new Intl.DateTimeFormat(uiLang, {
      dateStyle: "medium", timeStyle: "short",
    }).format(m.at) : "";
    meta.textContent = [
      (m.profileName ? m.profileName + " · " : "") + `${m.from} → ${m.to}`,
      m.channel === "sms" || m.creditsCharged ? t("smsMeta")
        .replace("{segments}", m.segments ?? 1)
        .replace("{credits}", m.creditsCharged ?? 0) : "",
      when,
    ].filter(Boolean).join(" · ");
    const text = document.createElement("div");
    text.className = "sms-text";
    text.textContent = m.body || "";
    main.append(meta, text);
    if (m.channel === "sms" && m.direction !== "out" && m.verificationCode) {
      const badgeRow = document.createElement("div");
      badgeRow.className = "sms-code-row";
      const badge = document.createElement("span");
      badge.className = "sms-code-badge";
      badge.textContent = t("smsCodeBadge") + ": " + m.verificationCode;
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "ghost-btn sms-code-copy";
      copyBtn.textContent = t("smsCodeCopy");
      copyBtn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(m.verificationCode);
          copyBtn.textContent = t("smsCodeCopied");
          setTimeout(() => { copyBtn.textContent = t("smsCodeCopy"); }, 2000);
        } catch { /* clipboard unavailable; code stays visible */ }
      });
      badgeRow.append(badge, copyBtn);
      main.appendChild(badgeRow);
    }
    row.append(chan, dir, main);
    box.appendChild(row);
  }
}
function renderSmsInbox() { renderUnifiedInbox(); }
async function loadSmsInbox() {
  if (!$("unified-inbox")) return;
  const { data } = await api("/api/phone-setup/sms/inbox", {
    method: "POST", token: userToken, body: {},
  });
  if (!data.ok) return;
  smsInboxCache = data.messages || [];
  if (data.rates) smsRatesCache = { ...smsRatesCache, ...data.rates };
  renderSmsInbox();
  updateSmsCounter();
}
$("sms-body").addEventListener("input", updateSmsCounter);
$("sms-to").addEventListener("input", updateSmsCounter);
$("messages-refresh").addEventListener("click", () => {
  loadSmsInbox(); loadWhatsAppInbox();
});
/* Delete SMS: two-step inline confirm (no native confirm, same as
   credit transfer). WhatsApp entries stay; credits unchanged. */
$("sms-delete").addEventListener("click", () => {
  if (!smsInboxCache.length) return;
  $("sms-delete-status").textContent = "";
  $("sms-delete-confirm-text").textContent = t("smsDeleteConfirm");
  $("sms-delete-confirm").hidden = false;
  $("sms-delete-confirm-btn").focus();
});
$("sms-delete-cancel-btn").addEventListener("click", () => {
  $("sms-delete-confirm").hidden = true;
  $("sms-delete").focus();
});
$("sms-delete-confirm-btn").addEventListener("click", async () => {
  const btn = $("sms-delete-confirm-btn");
  btn.disabled = true;
  $("sms-delete-status").textContent = t("smsDeleting");
  try {
    const { data } = await api("/api/phone-setup/sms/delete", {
      method: "POST", token: userToken, body: {},
    });
    $("sms-delete-confirm").hidden = true;
    if (!data.ok) {
      $("sms-delete-status").textContent = localizedError(data, "saveFailed");
      return;
    }
    smsInboxCache = [];
    renderUnifiedInbox();
    $("sms-delete-status").textContent = t("smsDeleted")
      .replace("{count}", Number(data.deleted ?? 0).toLocaleString());
  } finally {
    btn.disabled = false;
  }
});
updateDeleteSmsBtn();
/* Messages sub-tabs: instant client-side switch, no page reload,
   drafts and loaded inboxes are preserved (panels only hidden). */
const MSG_TABS = ["inbox", "sms"];
function selectMsgTab(name, focus) {
  if (!MSG_TABS.includes(name)) name = "inbox";
  for (const tab of document.querySelectorAll("[data-msg-tab]")) {
    const selected = tab.dataset.msgTab === name;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focus) tab.focus();
  }
  for (const panel of document.querySelectorAll("[data-msg-panel]")) {
    panel.hidden = panel.dataset.msgPanel !== name;
  }
}
for (const tab of document.querySelectorAll("[data-msg-tab]")) {
  tab.addEventListener("click", () => selectMsgTab(tab.dataset.msgTab, false));
  tab.addEventListener("keydown", (e) => {
    const idx = MSG_TABS.indexOf(tab.dataset.msgTab);
    let next = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = MSG_TABS[(idx + 1) % MSG_TABS.length];
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = MSG_TABS[(idx - 1 + MSG_TABS.length) % MSG_TABS.length];
    else if (e.key === "Home") next = MSG_TABS[0];
    else if (e.key === "End") next = MSG_TABS[MSG_TABS.length - 1];
    if (next) { e.preventDefault(); selectMsgTab(next, true); }
  });
}
for (const chip of document.querySelectorAll("[data-msg-filter]")) {
  chip.addEventListener("click", () => {
    messagesFilter = chip.dataset.msgFilter;
    for (const c of document.querySelectorAll("[data-msg-filter]")) {
      c.classList.toggle("active", c === chip);
    }
    renderUnifiedInbox();
  });
}
$("sms-send").addEventListener("click", async () => {
  const btn = $("sms-send");
  const status = $("sms-status");
  btn.disabled = true;
  status.textContent = t("smsSending");
  const { data } = await api("/api/phone-setup/sms/send", {
    method: "POST", token: userToken,
    body: {
      from: $("sms-from").value,
      to: $("sms-to").value.trim(),
      body: $("sms-body").value,
    },
  });
  btn.disabled = false;
  if (data.rates) smsRatesCache = { ...smsRatesCache, ...data.rates };
  if (!data.ok) {
    // Carrier/A2P blocks must surface verbatim, not a generic error.
    status.textContent = data.code === "sms_failed" && data.error
      ? data.error : localizedError(data, "saveFailed");
    updateSmsCounter();
    return;
  }
  status.textContent = t("smsSent")
    .replace("{segments}", data.segments)
    .replace("{credits}", data.credits)
    .replace("{balance}", Number(data.balance ?? 0).toLocaleString());
  $("sms-body").value = "";
  updateSmsCounter();
  if (typeof data.balance === "number") {
    currentBillingBalance = data.balance;
    const headerCredit = document.getElementById("header-credit-text");
    if (headerCredit) headerCredit.textContent =
      Number(data.balance).toLocaleString() + " credits";
    renderNumberCreditNotice();
  }
  loadSmsInbox();
});
updateSmsCounter();

/* --- WhatsApp: inbox + send in the Messages section. Sending needs a
   registered WhatsApp sender; until then the form stays disabled
   with a hint, inbound messages still list. --- */
async function loadWhatsAppInbox() {
  if (!$("unified-inbox")) return;
  const { data } = await api("/api/phone-setup/whatsapp/inbox", {
    method: "POST", token: userToken, body: {},
  });
  if (!data.ok) return;
  waInboxCache = data.messages || [];
  renderUnifiedInbox();
}

$("number-balance").addEventListener("click", async () => {
  const { data } = await api("/api/phone-setup/numbers/balance", {
    method: "POST", token: userToken, body: {},
  });
  $("number-status").textContent = data.ok
    ? t("balanceIs") + Number(data.balance).toFixed(2) + " " + data.currency +
      (data.accountType ? " · " + data.accountType : "") + "."
    : localizedError(data, "saveFailed");
});

/* --- Number search: free-form calling-code prefix + pagination.
   Typing +1 / 84 / +1 415 / +84 24 derives country + prefix and
   syncs the dropdown; picking a country fills its calling code.
   Results paginate 10/page from the fetched batch, no refetch. --- */
const CALLING_CODES = {
  "1": "US", "20": "EG", "27": "ZA", "31": "NL", "32": "BE", "33": "FR",
  "34": "ES", "39": "IT", "41": "CH", "43": "AT", "44": "GB", "45": "DK",
  "46": "SE", "47": "NO", "48": "PL", "49": "DE", "52": "MX", "55": "BR",
  "60": "MY", "61": "AU", "62": "ID", "63": "PH", "64": "NZ", "65": "SG",
  "66": "TH", "81": "JP", "82": "KR", "84": "VN", "86": "CN", "90": "TR",
  "91": "IN", "92": "PK", "94": "LK", "95": "MM", "234": "NG", "254": "KE",
  "351": "PT", "353": "IE", "358": "FI", "420": "CZ", "852": "HK",
  "855": "KH", "856": "LA", "880": "BD", "886": "TW", "966": "SA",
  "968": "OM", "971": "AE", "972": "IL", "973": "BH", "974": "QA", "965": "KW",
};
const COUNTRY_CALLING_CODE = {};
for (const [code, country] of Object.entries(CALLING_CODES)) {
  if (!COUNTRY_CALLING_CODE[country]) COUNTRY_CALLING_CODE[country] = code;
}
COUNTRY_CALLING_CODE.CA = "1";
function parseNumberPrefix(input, fallbackCountry) {
  const raw = String(input || "").trim();
  const fallback = /^[A-Z]{2}$/.test(fallbackCountry || "") ? fallbackCountry : "US";
  if (!raw) return { country: fallback, callingCode: COUNTRY_CALLING_CODE[fallback] || "", prefix: "" };
  const explicitPlus = raw.startsWith("+");
  const digits = raw.replace(/[\s().-]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits) || digits.length > 15) return null;
  if (!explicitPlus && digits.length === 3 && (fallback === "US" || fallback === "CA")) {
    return { country: fallback, callingCode: "1", prefix: digits };
  }
  for (const len of [3, 2, 1]) {
    const code = digits.slice(0, len);
    const country = CALLING_CODES[code];
    if (country) {
      return { country: code === "1" && fallback === "CA" ? "CA" : country, callingCode: code, prefix: digits.slice(len) };
    }
  }
  return null;
}
$("number-area").addEventListener("input", () => {
  const parsed = parseNumberPrefix($("number-area").value, $("number-country").value);
  if (parsed && [...$("number-country").options].some((o) => o.value === parsed.country)) {
    $("number-country").value = parsed.country;
  }
});
$("number-country").addEventListener("change", () => {
  const code = COUNTRY_CALLING_CODE[$("number-country").value];
  if (code) $("number-area").value = "+" + code;
});
$("number-area").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); $("number-search").click(); }
});

const NUMBER_PAGE_SIZE = 10;
let numberResults = [];
let numberPage = 1;
// Explicit capability status for every number: "Voice ✓ · SMS —"
// (✓ = supported, — = not supported, ? = unknown for older records).
function capabilityText(n) {
  const mark = (v) => v === true ? "✓" : v === false ? "—" : "?";
  return "Voice " + mark(n.voice) + " · SMS " + mark(n.sms) +
    (n.mms ? " · MMS ✓" : "");
}
function renderNumberPage() {
  const box = $("number-results");
  const pager = $("number-pagination");
  box.replaceChildren();
  const pages = Math.max(1, Math.ceil(numberResults.length / NUMBER_PAGE_SIZE));
  numberPage = Math.min(Math.max(1, numberPage), pages);
  const slice = numberResults.slice(
    (numberPage - 1) * NUMBER_PAGE_SIZE, numberPage * NUMBER_PAGE_SIZE);
  for (const n of slice) {
    const row = document.createElement("div");
    row.className = "number-row";
    const num = document.createElement("span");
    num.className = "num";
    num.textContent = n.phoneNumber;
    if (Number(n.prettyScore) >= 50) {
      const badge = document.createElement("span");
      badge.className = "pretty-badge";
      badge.textContent = "★ " + t("prettyNumber");
      num.append(" ", badge);
    }
    const meta = document.createElement("span");
    meta.className = "meta";
    const price = Number(n.monthlyPrice);
    const monthlyPrice = Number.isFinite(price) && price > 0 ? price : null;
    meta.textContent =
      [[n.locality, n.region].filter(Boolean).join(", "), capabilityText(n)]
        .filter(Boolean).join(" · ") +
      (isAdminUser && monthlyPrice !== null
        ? " · $" + monthlyPrice.toFixed(2) + t("perMonth") + (n.priceEstimated ? t("priceEstimated") : "") +
          (n.creditsPrice ? " · " + Number(n.creditsPrice).toLocaleString() + " credits" : "")
        : n.creditsPrice
          ? " · " + Number(n.creditsPrice).toLocaleString() + " credits" + t("perMonth")
          : " · " + t("priceUnknown"));
    const buy = document.createElement("button");
    buy.type = "button";
    buy.className = "primary-btn";
    buy.textContent = t("buyNumber");
    const buyStatus = document.createElement("span");
    buyStatus.className = "fineprint buy-status";
    buyStatus.setAttribute("role", "status");
    buyStatus.setAttribute("aria-live", "polite");
    // In-page confirmation (native confirm() can be suppressed by
    // the browser/automation, which made Buy look dead). Every
    // outcome — trial block, insufficient balance, network error —
    // is shown inline at this row.
    const confirmBox = document.createElement("div");
    confirmBox.className = "buy-confirm";
    confirmBox.hidden = true;
    const confirmText = document.createElement("span");
    confirmText.className = "buy-confirm-text";
    confirmText.textContent = isAdminUser && monthlyPrice !== null
      ? t("confirmBuyAdmin").replace("{number}", n.phoneNumber)
          .replace("{price}", monthlyPrice.toFixed(2))
      : !isAdminUser && n.creditsPrice
      ? t("confirmBuyUser").replace("{number}", n.phoneNumber)
          .replace("{credits}", Number(n.creditsPrice).toLocaleString())
      : monthlyPrice !== null
      ? t("confirmBuy").replace("{number}", n.phoneNumber)
          .replace("{price}", monthlyPrice.toFixed(2))
          .replace("{credits}", n.creditsPrice
            ? Number(n.creditsPrice).toLocaleString()
            : String(Math.ceil(monthlyPrice * 130)))
          .replace("{markup}", String(n.markupPercent ?? 30))
      : t("confirmBuyUnknown").replace("{number}", n.phoneNumber);
    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.className = "primary-btn";
    confirmBtn.textContent = t("confirmBuyAction");
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "ghost-btn";
    cancelBtn.textContent = t("cancelBuy");
    confirmBox.append(confirmText, confirmBtn, cancelBtn);
    buy.addEventListener("click", () => {
      confirmBox.hidden = false;
      buyStatus.textContent = "";
      buyStatus.classList.remove("error");
      confirmBtn.focus();
    });
    cancelBtn.addEventListener("click", () => {
      confirmBox.hidden = true;
      buy.focus();
    });
    confirmBtn.addEventListener("click", async () => {
      confirmBtn.disabled = true;
      cancelBtn.disabled = true;
      buy.disabled = true;
      buyStatus.textContent = t("buyingNumber");
      buyStatus.classList.remove("error");
      try {
        const res = await api("/api/phone-setup/numbers/buy", {
          method: "POST", token: userToken,
          body: { phoneNumber: n.phoneNumber, confirm: true, expectedMonthlyPrice: monthlyPrice },
        });
        let message = res.data.ok
          ? t("configuredNumber") + res.data.phoneNumber + "."
          : res.data.code === "trial" ? t("buyTrialBlocked")
          : res.data.code === "insufficient_credits"
            ? t("notEnoughCredits")
              .replace("{credits}", Number(res.data.creditsPrice ?? 0).toLocaleString())
              .replace("{balance}", Number(res.data.balance ?? 0).toLocaleString())
          : res.data.code === "number_unavailable" ? t("numberUnavailable")
          : res.data.code === "number_cap"
            ? t("numberCap").replace("{max}", "5")
          : res.data.code === "insufficient" ? t("buyInsufficientBlocked")
          : t("buyFailed");
        // Admin sees the real server/Twilio error; users keep the
        // generic mapped message above.
        if (!res.data.ok && isAdminUser && res.data.error
          && !message.includes(res.data.error)) {
          message += " (" + res.data.error + ")";
        }
        $("number-status").textContent = message;
        buyStatus.textContent = message;
        buyStatus.classList.toggle("error", !res.data.ok);
        if (res.data.ok) {
          confirmBox.hidden = true;
          if (res.data.setup && lastPhoneData) {
            renderPhoneSetup({ ...lastPhoneData, setup: res.data.setup });
          }
          ownedLoadedAt = 0;
          if (phoneSection === "owned") loadOwnedNumbers(true);
        }
      } catch (err) {
        const message = t("buyFailed") + (isAdminUser && err && err.message
          ? " (" + err.message + ")" : "");
        $("number-status").textContent = message;
        buyStatus.textContent = message;
        buyStatus.classList.add("error");
      } finally {
        confirmBtn.disabled = false;
        cancelBtn.disabled = false;
        buy.disabled = false;
      }
    });
    row.append(num, meta, buy, confirmBox, buyStatus);
    box.appendChild(row);
  }
  pager.replaceChildren();
  pager.hidden = numberResults.length <= NUMBER_PAGE_SIZE;
  if (pager.hidden) return;
  const mkBtn = (label, page, disabled, current) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ghost-btn page-btn" + (current ? " current" : "");
    b.textContent = label;
    b.disabled = disabled;
    if (current) b.setAttribute("aria-current", "page");
    b.addEventListener("click", () => { numberPage = page; renderNumberPage(); });
    return b;
  };
  pager.appendChild(mkBtn(t("prevPage"), numberPage - 1, numberPage <= 1, false));
  for (let pg = 1; pg <= pages; pg++) {
    pager.appendChild(mkBtn(String(pg), pg, false, pg === numberPage));
  }
  pager.appendChild(mkBtn(t("nextPage"), numberPage + 1, numberPage >= pages, false));
  const info = document.createElement("span");
  info.className = "fineprint page-info";
  info.textContent = t("pageOf")
    .replace("{page}", numberPage).replace("{pages}", pages)
    .replace("{total}", numberResults.length);
  pager.appendChild(info);
}

$("number-credit-topup").addEventListener("click", () => {
  activateTab("billing", false);
  selectBillingSection("topup", false);
});
$("number-search").addEventListener("click", async () => {
  if (!isAdminUser && currentBillingBalance !== null && currentBillingBalance <= 0) {
    renderNumberCreditNotice();
    $("number-status").textContent = t("creditsRequiredForSearch")
      .replace("{balance}", Number(currentBillingBalance).toLocaleString());
    return;
  }
  const query = $("number-area").value.trim();
  const parsed = parseNumberPrefix(query, $("number-country").value);
  if (!parsed) {
    $("number-status").textContent =
      'Unsupported calling code in "' + query + '". ' + t("prefixHint");
    return;
  }
  $("number-country").value = parsed.country;
  $("number-status").textContent = t("searching");
  numberResults = [];
  numberPage = 1;
  renderNumberPage();
  const capability = $("number-capability").value;
  const { data } = await api("/api/phone-setup/numbers/search", {
    method: "POST", token: userToken,
    body: { country: parsed.country, query, capability },
  });
  if (!data.ok) {
    if (typeof data.balance === "number") currentBillingBalance = data.balance;
    renderNumberCreditNotice();
    $("number-status").textContent = localizedError(data, "saveFailed");
    return;
  }
  if (typeof data.billingBalance === "number") currentBillingBalance = data.billingBalance;
  renderNumberCreditNotice();
  numberResults = data.numbers;
  numberPage = 1;
  $("number-status").textContent = numberResults.length
    ? t("pageOf").replace("{page}", 1)
        .replace("{pages}", Math.max(1, Math.ceil(numberResults.length / NUMBER_PAGE_SIZE)))
        .replace("{total}", numberResults.length)
    : Array.isArray(data.suggestionAreaCodes) && data.suggestionAreaCodes.length
      ? t("overlaySuggestion").replace("{codes}", data.suggestionAreaCodes.join(" / "))
      : data.suggestion || t("noNumbersFound");
  renderNumberPage();
});

$("copy-webhook").addEventListener("click", (e) => copyText(phoneUrls().webhook, e.currentTarget));
$("copy-relay").addEventListener("click", (e) => copyText(phoneUrls().relay, e.currentTarget));

$("phone-save").addEventListener("click", async () => {
  const { data } = await api("/api/phone-setup", {
    method: "POST",
    token: userToken,
    body: phoneFormBody(),
  });
  $("phone-save-status").textContent = data.ok
    ? "Saved v" + data.setup.version + "."
    : localizedError(data, "saveFailed");
  if (data.ok && lastPhoneData) {
    renderPhoneSetup({ ...lastPhoneData, setup: data.setup });
  }
});

$("phone-health-btn").addEventListener("click", async () => {
  const box = $("phone-health");
  box.textContent = t("checking");
  try {
    const res = await fetch("/health");
    const data = await res.json();
    box.textContent = data.ok
      ? t("systemOk") + " · " + t("agentMode") + ": " + data.mode + " · " + t("storage") + ": " + data.storage +
        " · " + t("maxCalls") + ": " + data.maxConcurrentCalls + "."
      : t("systemFailed");
  } catch {
    box.textContent = t("systemFailed");
  }
});


/* --- Setting > Users (admin only, lazy-loaded on first open) --- */
let usersPage = 1;
let usersQuery = "";
let usersLoadedKey = "";
let usersSearchTimer = null;
let usersAdminBalance = null;
async function loadUsersTab(force) {
  if (!isAdminUser) return;
  const key = usersQuery + "|" + usersPage;
  if (!force && usersLoadedKey === key) return;
  usersLoadedKey = key;
  $("users-status").textContent = t("usersLoading");
  const params = new URLSearchParams({
    q: usersQuery, page: String(usersPage), pageSize: "10",
  });
  const { status, data } = await api("/api/admin/users?" + params, { token: userToken });
  const box = $("users-list");
  box.replaceChildren();
  if (status !== 200 || !data.ok) {
    $("users-status").textContent = localizedError(data, "saveFailed");
    usersLoadedKey = "";
    return;
  }
  usersPage = data.page;
  if (typeof data.adminBalance === "number") {
    usersAdminBalance = data.adminBalance;
    currentBillingBalance = data.adminBalance;
  }
  $("users-status").textContent = data.total
    ? t("pageOf").replace("{page}", data.page).replace("{pages}", data.pages)
        .replace("{total}", data.total)
    : t("usersEmpty");
  for (const user of data.users) {
    const row = document.createElement("div");
    row.className = "number-row user-row";
    const main = document.createElement("span");
    main.className = "doc-main";
    const title = document.createElement("span");
    title.className = "doc-title";
    title.textContent = (user.name || user.email) + " · " +
      (user.isAdmin ? t("roleAdmin") : t("roleUser")) + " · " +
      (user.disabled ? t("statusDisabled") : t("statusActive"));
    const meta = document.createElement("span");
    meta.className = "doc-meta";
    meta.textContent = user.email + " · " +
      Number(user.balance ?? 0).toLocaleString() + " credits · " +
      t("lastLogin") + ": " +
      new Date(user.lastLoginAt).toLocaleString() + " · " +
      t("loginCount").replace("{n}", user.loginCount ?? 1);
    main.append(title, meta);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ghost-btn";
    btn.textContent = user.isAdmin ? t("roleAdmin")
      : user.disabled ? t("enableUser") : t("disableUser");
    btn.disabled = Boolean(user.isAdmin);
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      await api("/api/admin/users/disable", {
        method: "POST", token: userToken,
        body: { sub: user.sub, disabled: !user.disabled },
      });
      loadUsersTab(true);
    });
    const actions = document.createElement("span");
    actions.className = "user-actions";
    const topUpBtn = document.createElement("button");
    topUpBtn.type = "button";
    topUpBtn.className = "ghost-btn";
    topUpBtn.textContent = t("topUpUserBtn");
    topUpBtn.addEventListener("click", () => openTopUpUserPopup(user, topUpBtn));
    actions.appendChild(topUpBtn);
    if (!user.isAdmin) {
      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "ghost-btn danger-btn";
      resetBtn.textContent = t("resetCreditsBtn");
      resetBtn.disabled = !(Number(user.balance) > 0);
      resetBtn.addEventListener("click", () => openResetUserPopup(user, resetBtn));
      actions.appendChild(resetBtn);
    }
    actions.appendChild(btn);
    row.append(main, actions);
    box.appendChild(row);
  }
  const pager = $("users-pagination");
  pager.replaceChildren();
  pager.hidden = data.pages <= 1;
  if (!pager.hidden) {
    const mk = (label, page, disabled, current) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ghost-btn page-btn" + (current ? " current" : "");
      b.textContent = label;
      b.disabled = disabled;
      b.addEventListener("click", () => { usersPage = page; loadUsersTab(); });
      return b;
    };
    pager.appendChild(mk(t("prevPage"), usersPage - 1, usersPage <= 1, false));
    for (let pg = 1; pg <= data.pages; pg++) {
      pager.appendChild(mk(String(pg), pg, false, pg === usersPage));
    }
    pager.appendChild(mk(t("nextPage"), usersPage + 1, usersPage >= data.pages, false));
  }
}
$("users-search").addEventListener("input", (e) => {
  clearTimeout(usersSearchTimer);
  usersSearchTimer = setTimeout(() => {
    usersQuery = e.target.value.trim();
    usersPage = 1;
    loadUsersTab();
  }, 300);
});
$("users-refresh").addEventListener("click", () => loadUsersTab(true));

/* --- Setting > Users: per-user credit top-up popup.
   Admin balance -> user via the existing transfer endpoint. --- */
let topUpUserTarget = null;
let topUpUserReturnFocus = null;
// User top-ups need an emailed verification code (Resend): step 1
// amount -> send code, step 2 enter code -> confirm. Admin pool
// top-up stays one-step.
let topUpPending = null;
let topUpResendTimer = null;
function setTopUpStep(step) {
  const verify = step === 2;
  $("topup-user-verify").hidden = !verify;
  $("topup-user-amount").disabled = verify;
  for (const preset of document.querySelectorAll("[data-topup-preset]")) {
    preset.disabled = verify;
  }
  $("topup-user-confirm").textContent = t(
    topUpUserTarget && topUpUserTarget.isAdmin
      ? "topUpUserBtn"
      : verify ? "topUpCodeConfirm" : "topUpSendCode");
  if (verify) $("topup-user-code").focus();
}
function stopTopUpResendTimer() {
  if (topUpResendTimer) clearInterval(topUpResendTimer);
  topUpResendTimer = null;
}
function startTopUpResendCooldown(resendAvailableAt) {
  stopTopUpResendTimer();
  const btn = $("topup-user-resend");
  const tick = () => {
    const left = Math.ceil((resendAvailableAt - Date.now()) / 1000);
    if (left <= 0) {
      stopTopUpResendTimer();
      btn.disabled = false;
      btn.textContent = t("topUpCodeResend");
      return;
    }
    btn.disabled = true;
    btn.textContent = t("topUpCodeResendIn").replace("{seconds}", left);
  };
  tick();
  topUpResendTimer = setInterval(tick, 1000);
}
function renderTopUpUserBalances() {
  if (!topUpUserTarget) return;
  const amount = Number($("topup-user-amount").value);
  const valid = Number.isInteger(amount) && amount > 0 ? amount : 0;
  if (topUpUserTarget.isAdmin) {
    const from = Number(topUpUserTarget.balance ?? 0);
    $("topup-user-balances").textContent = t("topUpAdminBalances")
      .replace("{admin}", from.toLocaleString());
    $("topup-user-preview").textContent = t("topUpAdminPreview")
      .replace("{from}", from.toLocaleString())
      .replace("{to}", (from + valid).toLocaleString());
    return;
  }
  const admin = usersAdminBalance ?? currentBillingBalance ?? 0;
  $("topup-user-balances").textContent = t("topUpUserBalances")
    .replace("{user}", Number(topUpUserTarget.balance ?? 0).toLocaleString())
    .replace("{admin}", Number(admin).toLocaleString());
  // Credits for a user are deducted from the admin pool — show it.
  $("topup-user-preview").textContent = t("topUpDeductPreview")
    .replace("{from}", Number(admin).toLocaleString())
    .replace("{to}", (Number(admin) - valid).toLocaleString());
}
function openTopUpUserPopup(user, opener) {
  topUpUserTarget = user;
  topUpUserReturnFocus = opener || null;
  $("topup-user-title").textContent =
    t(user.isAdmin ? "topUpAdminTitle" : "topUpUserTitle");
  $("topup-user-who").textContent =
    (user.name ? user.name + " · " : "") + user.email;
  $("topup-user-amount").value = "";
  $("topup-user-code").value = "";
  $("topup-user-status").textContent = "";
  $("topup-user-confirm").disabled = false;
  topUpPending = null;
  stopTopUpResendTimer();
  setTopUpStep(1);
  renderTopUpUserBalances();
  $("topup-user-backdrop").hidden = false;
  $("topup-user-amount").focus();
}
function closeTopUpUserPopup() {
  $("topup-user-backdrop").hidden = true;
  topUpUserTarget = null;
  topUpPending = null;
  stopTopUpResendTimer();
  if (topUpUserReturnFocus) topUpUserReturnFocus.focus();
  topUpUserReturnFocus = null;
}
$("topup-user-cancel").addEventListener("click", closeTopUpUserPopup);
$("topup-user-backdrop").addEventListener("click", (e) => {
  if (e.target === $("topup-user-backdrop")) closeTopUpUserPopup();
});
$("topup-user-backdrop").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); closeTopUpUserPopup(); return; }
  if (e.key === "Enter" && (e.target === $("topup-user-amount") ||
      e.target === $("topup-user-code"))) {
    e.preventDefault(); $("topup-user-confirm").click(); return;
  }
  if (e.key !== "Tab") return;
  const focusables = [...$("topup-user-modal").querySelectorAll(
    "button:not(:disabled), input:not(:disabled)")];
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault(); last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault(); first.focus();
  }
});
for (const preset of document.querySelectorAll("[data-topup-preset]")) {
  preset.addEventListener("click", () => {
    $("topup-user-amount").value = preset.dataset.topupPreset;
    $("topup-user-status").textContent = "";
    renderTopUpUserBalances();
    $("topup-user-amount").focus();
  });
}
$("topup-user-amount").addEventListener("input", renderTopUpUserBalances);
$("topup-user-resend").addEventListener("click", async () => {
  if (!topUpPending) return;
  const btn = $("topup-user-resend");
  const status = $("topup-user-status");
  btn.disabled = true;
  try {
    const { data } = await api("/api/admin/credits/transfer/resend", {
      method: "POST", token: userToken,
      body: { pendingId: topUpPending.id },
    });
    if (!data.ok) {
      status.textContent = data.code === "resend_not_configured"
        ? t("topUpResendNotConfigured")
        : data.error || t("topUpCodeInvalid");
      if (data.retryAfterSeconds) {
        startTopUpResendCooldown(Date.now() + data.retryAfterSeconds * 1000);
      } else {
        btn.disabled = false;
      }
      return;
    }
    $("topup-user-code").value = "";
    status.textContent = t("topUpCodeSent")
      .replace("{email}", topUpPending.email);
    startTopUpResendCooldown(data.resendAvailableAt);
    $("topup-user-code").focus();
  } catch {
    btn.disabled = false;
  }
});
$("topup-user-confirm").addEventListener("click", async () => {
  if (!topUpUserTarget) return;
  const status = $("topup-user-status");
  const btn = $("topup-user-confirm");
  // Step 2 (user top-up): confirm with the emailed code.
  if (!topUpUserTarget.isAdmin && topUpPending) {
    const code = $("topup-user-code").value.trim();
    if (!/^\d{6}$/.test(code)) {
      status.textContent = t("topUpCodeInvalid");
      return;
    }
    btn.disabled = true;
    status.textContent = "";
    try {
      const { data } = await api("/api/admin/credits/transfer/confirm", {
        method: "POST", token: userToken,
        body: { pendingId: topUpPending.id, code },
      });
      if (!data.ok) {
        if (typeof data.adminBalance === "number") {
          usersAdminBalance = data.adminBalance;
          currentBillingBalance = data.adminBalance;
          renderTopUpUserBalances();
        }
        status.textContent = data.error || t("topUpCodeInvalid");
        return;
      }
      finishTopUpUser(data);
    } finally {
      btn.disabled = false;
    }
    return;
  }
  const amount = Number($("topup-user-amount").value);
  const admin = usersAdminBalance ?? currentBillingBalance;
  if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
    status.textContent = t("topUpUserInvalid");
    return;
  }
  if (!topUpUserTarget.isAdmin && typeof admin === "number" && amount > admin) {
    status.textContent = t("topUpUserExceeds")
      .replace("{admin}", Number(admin).toLocaleString())
      .replace("{amount}", amount.toLocaleString());
    return;
  }
  btn.disabled = true;
  status.textContent = "";
  try {
    if (!topUpUserTarget.isAdmin) {
      // Step 1 (user top-up): email a verification code to admin.
      const { data } = await api(
        "/api/admin/credits/transfer/request-code", {
        method: "POST", token: userToken,
        body: { email: topUpUserTarget.email, amount },
      });
      if (!data.ok) {
        if (typeof data.adminBalance === "number") {
          usersAdminBalance = data.adminBalance;
          currentBillingBalance = data.adminBalance;
          renderTopUpUserBalances();
        }
        status.textContent = data.code === "resend_not_configured"
          ? t("topUpResendNotConfigured")
          : data.error || t("topUpUserInvalid");
        return;
      }
      topUpPending = { id: data.pendingId, email: data.email, amount };
      $("topup-user-verify-hint").textContent = t("topUpCodeHint")
        .replace("{email}", data.email);
      status.textContent = t("topUpCodeSent").replace("{email}", data.email);
      setTopUpStep(2);
      startTopUpResendCooldown(data.resendAvailableAt);
      return;
    }
    const { data } = await api("/api/admin/credits/topup-admin", {
      method: "POST", token: userToken,
      body: { email: topUpUserTarget.email, sub: topUpUserTarget.sub, amount },
    });
    if (!data.ok) {
      status.textContent = data.error || t("topUpUserInvalid");
      return;
    }
    finishTopUpUser(data);
  } finally {
    btn.disabled = false;
  }
});
function finishTopUpUser(data) {
  const callerBalance = typeof data.callerAdminBalance === "number"
    ? data.callerAdminBalance : data.adminBalance;
  usersAdminBalance = callerBalance;
  currentBillingBalance = callerBalance;
  const headerEl = document.getElementById("header-credit-text");
  if (headerEl) {
    headerEl.textContent =
      Number(callerBalance).toLocaleString() + " credits";
  }
  $("transfer-status").textContent = topUpUserTarget.isAdmin
    ? t("topUpAdminDone")
      .replace("{amount}", Number(data.amount).toLocaleString())
      .replace("{email}", data.email)
      .replace("{admin}", Number(data.adminBalance).toLocaleString())
    : t("transferDone")
      .replace("{amount}", Number(data.amount).toLocaleString())
      .replace("{email}", data.email)
      .replace("{admin}", Number(data.adminBalance).toLocaleString())
      .replace("{user}", Number(data.userBalance).toLocaleString());
  closeTopUpUserPopup();
  loadUsersTab(true);
}

/* --- Setting > Users: reset a user's credits to 0 (confirm popup;
   removed credits are not returned to the admin pool). --- */
let resetUserTarget = null;
let resetUserReturnFocus = null;
function openResetUserPopup(user, opener) {
  resetUserTarget = user;
  resetUserReturnFocus = opener || null;
  $("reset-user-body").textContent = t("resetCreditsBody")
    .replace("{email}", user.email)
    .replace("{balance}", Number(user.balance ?? 0).toLocaleString());
  $("reset-user-status").textContent = "";
  $("reset-user-confirm").disabled = false;
  $("reset-user-backdrop").hidden = false;
  $("reset-user-cancel").focus();
}
function closeResetUserPopup() {
  $("reset-user-backdrop").hidden = true;
  resetUserTarget = null;
  if (resetUserReturnFocus) resetUserReturnFocus.focus();
  resetUserReturnFocus = null;
}
$("reset-user-cancel").addEventListener("click", closeResetUserPopup);
$("reset-user-backdrop").addEventListener("click", (e) => {
  if (e.target === $("reset-user-backdrop")) closeResetUserPopup();
});
$("reset-user-backdrop").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); closeResetUserPopup(); return; }
  if (e.key !== "Tab") return;
  const focusables = [...$("reset-user-modal").querySelectorAll(
    "button:not(:disabled)")];
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault(); last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault(); first.focus();
  }
});
$("reset-user-confirm").addEventListener("click", async () => {
  if (!resetUserTarget) return;
  const btn = $("reset-user-confirm");
  btn.disabled = true;
  $("reset-user-status").textContent = "";
  try {
    const { data } = await api("/api/admin/credits/reset", {
      method: "POST", token: userToken,
      body: { email: resetUserTarget.email, sub: resetUserTarget.sub },
    });
    if (!data.ok) {
      $("reset-user-status").textContent = data.error || t("saveFailed");
      return;
    }
    if (typeof data.adminBalance === "number") {
      usersAdminBalance = data.adminBalance;
      currentBillingBalance = data.adminBalance;
    }
    $("transfer-status").textContent = t("resetCreditsDone")
      .replace("{email}", data.email)
      .replace("{previous}", Number(data.previousBalance).toLocaleString())
      .replace("{admin}", Number(data.adminBalance ?? 0).toLocaleString());
    closeResetUserPopup();
    loadUsersTab(true);
  } finally {
    btn.disabled = false;
  }
});

/* --- Setting > Chat: homepage popup chat knowledge (admin only).
   Profile (name/company/address/website/phone/tone), rules and
   .md documents the popup answers visitors from. Stored server-side
   as the "chat" knowledge scope; the popup reads it on every turn. --- */
let chatData = null;
function setChatStatus(suffix, text, isError) {
  const el = $("chat-" + suffix);
  if (!el) return;
  el.textContent = text || "";
  el.classList.toggle("error", Boolean(isError));
}
function renderChatDocList() {
  const box = $("chat-doc-list");
  if (!box) return;
  const docs = (chatData && chatData.docs) || [];
  box.replaceChildren();
  if (docs.length === 0) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = t("noDocs");
    box.appendChild(p);
    return;
  }
  for (const doc of docs) {
    const row = document.createElement("div");
    row.className = "doc-row";
    const main = document.createElement("span");
    main.className = "doc-main";
    const title = document.createElement("span");
    title.className = "doc-title";
    title.textContent = doc.title || doc.sourceUrl || doc.id || "";
    const meta = document.createElement("span");
    meta.className = "doc-meta";
    meta.textContent =
      (doc.sourceType === "url" ? t("sourceUrl") : t("sourceFile")) +
      (doc.sourceUrl ? " · " + doc.sourceUrl : "") +
      " · " + (Number(doc.chars) || 0).toLocaleString() + " " + t("chars") +
      (doc.updatedAt || doc.createdAt
        ? " · " + new Date(doc.updatedAt || doc.createdAt).toLocaleString() : "");
    main.append(title, meta);
    row.appendChild(main);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "ghost-btn doc-btn";
    del.textContent = t("deleteDoc");
    del.addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
      const data = await chatPost("/docs/delete", { id: doc.id }, "doc-status", "deleted");
      if (data) renderChatKnowledge(data.knowledge);
    }));
    row.appendChild(del);
    box.appendChild(row);
  }
}
function renderChatKnowledge(knowledge) {
  if (!knowledge) return;
  chatData = knowledge;
  const profile = knowledge.profile || {};
  $("chat-agent-name").value = profile.agentName || "";
  $("chat-company-name").value = profile.companyName || "";
  $("chat-address").value = profile.address || "";
  $("chat-website").value = profile.website || "";
  $("chat-contact-phone").value = profile.contactPhone || "";
  if (TONE_VALUES.includes(profile.tone)) $("chat-tone").value = profile.tone;
  $("chat-rules").value = knowledge.summary || "";
  $("chat-knowledge-meta").textContent =
    t("tabChat") + " · " + t("version") + " " + (knowledge.version ?? "—") +
    " · " + ((knowledge.docs || []).length) + " " + t("documents").toLowerCase();
  renderChatDocList();
}
async function chatPost(suffix, body, statusSuffix, okKey) {
  let result;
  try {
    result = await api("/api/admin/chat-knowledge" + suffix,
      { method: "POST", token: userToken, body, timeoutMs: 70000 });
  } catch {
    setChatStatus(statusSuffix, t("saveFailed"), true);
    return null;
  }
  const { data } = result;
  if (!data.ok) {
    setChatStatus(statusSuffix, localizedError(data, "saveFailed"), true);
    return null;
  }
  if (data.knowledge) renderChatKnowledge(data.knowledge);
  if (okKey) setChatStatus(statusSuffix, t(okKey), false);
  return data;
}
async function loadChatKnowledge() {
  if (!isAdminUser) return;
  try {
    const { data } = await api("/api/admin/chat-knowledge/state", { token: userToken });
    if (data.ok && data.knowledge) renderChatKnowledge(data.knowledge);
  } catch { /* bootstrap copy stays */ }
}
$("chat-profile-save").addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
  const profile = {
    ...((chatData && chatData.profile) || {}),
    agentName: $("chat-agent-name").value.trim(),
    companyName: $("chat-company-name").value.trim(),
    address: $("chat-address").value.trim(),
    website: $("chat-website").value.trim(),
    contactPhone: $("chat-contact-phone").value.trim(),
    tone: $("chat-tone").value,
  };
  await chatPost("/profile", { profile }, "profile-status", "saved");
}));
$("chat-rules-save").addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
  await chatPost("/summary", { summary: $("chat-rules").value }, "rules-status", "saved");
}));
$("chat-summarize").addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
  const data = await chatPost("/summarize", {}, "rules-status", "saved");
  if (data && typeof data.summary === "string") $("chat-rules").value = data.summary;
}));
$("chat-doc-upload").addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
  const files = [...$("chat-doc-file").files];
  if (files.length === 0) { setChatStatus("doc-status", t("chooseFile"), true); return; }
  for (const file of files) {
    if (file.size > 512 * 1024) { setChatStatus("doc-status", t("fileTooLarge"), true); return; }
    let text;
    try { text = await file.text(); } catch {
      setChatStatus("doc-status", t("saveFailed"), true);
      return;
    }
    const data = await chatPost("/docs", { name: file.name, text }, "doc-status", null);
    if (!data) return;
  }
  $("chat-doc-file").value = "";
  setChatStatus("doc-status", t("added"), false);
}));
$("chat-doc-add").addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
  const text = $("chat-doc-text").value;
  if (!text.trim()) { setChatStatus("doc-status", t("chatPasteFirst"), true); return; }
  let name = $("chat-doc-name").value.trim() || "ROAMREADY.md";
  if (!/\.(txt|md|csv|json|html|htm)$/i.test(name)) name += ".md";
  const data = await chatPost("/docs", { name, text }, "doc-status", "added");
  if (data) { $("chat-doc-text").value = ""; }
}));
async function askHomepageChat() {
  const question = $("chat-test-question").value.trim();
  if (!question) return;
  const box = $("chat-test-reply");
  box.replaceChildren();
  const bubble = document.createElement("div");
  bubble.className = "bubble agent";
  bubble.textContent = t("thinking");
  box.appendChild(bubble);
  let data = {};
  try {
    ({ data } = await api("/api/home-chat", {
      method: "POST", timeoutMs: 45000,
      body: { messages: [{ role: "user", content: question }], language: uiLang },
    }));
  } catch { /* error bubble below */ }
  bubble.textContent = data.ok
    ? data.reply + (data.provider ? "  [" + data.provider + "]" : "")
    : localizedError(data, "testFailed");
}
$("chat-test-run").addEventListener("click", (e) => withBusy(e.currentTarget, askHomepageChat));
$("chat-test-question").addEventListener("keydown", (e) => {
  if (e.key === "Enter") askHomepageChat();
});

/* --- Setting > Email: homepage popup chat email leads (admin only).
   Guests get 3 free messages, then leave an email to keep chatting;
   those emails (with their first questions) are listed here. --- */
let emailLeads = [];
let emailLeadsQuery = "";
let emailLeadsTimer = null;
async function loadEmailLeads() {
  if (!isAdminUser) return;
  $("email-leads-status").textContent = t("emailLeadsLoading");
  const params = new URLSearchParams({ q: emailLeadsQuery });
  const { status, data } = await api("/api/admin/chat-leads?" + params, { token: userToken });
  const box = $("email-leads-list");
  box.replaceChildren();
  if (status !== 200 || !data.ok) {
    $("email-leads-status").textContent = localizedError(data, "saveFailed");
    emailLeads = [];
    return;
  }
  emailLeads = Array.isArray(data.leads) ? data.leads : [];
  $("email-leads-status").textContent =
    t("emailLeadsTotal").replace("{n}", data.total ?? emailLeads.length);
  if (emailLeads.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = t("emailLeadsEmpty");
    box.appendChild(empty);
    return;
  }
  for (const lead of emailLeads) {
    const row = document.createElement("div");
    row.className = "doc-row";
    const main = document.createElement("span");
    main.className = "doc-main";
    const title = document.createElement("span");
    title.className = "doc-title";
    title.textContent = lead.email;
    const meta = document.createElement("span");
    meta.className = "doc-meta";
    meta.textContent =
      new Date(lead.updatedAt || lead.createdAt).toLocaleString() +
      (lead.language ? " · " + lead.language : "") +
      " · " + t("emailSubmissions").replace("{n}", lead.submissions ?? 1) +
      ((lead.questions || []).length
        ? " · " + lead.questions.join(" | ")
        : "");
    main.append(title, meta);
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "ghost-btn doc-btn";
    copy.textContent = t("emailCopy");
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(lead.email); } catch { /* clipboard blocked */ }
      $("email-leads-status").textContent = t("emailCopied") + " " + lead.email;
    });
    const del = document.createElement("button");
    del.type = "button";
    del.className = "ghost-btn doc-btn";
    del.textContent = t("emailDelete");
    del.addEventListener("click", async () => {
      del.disabled = true;
      await api("/api/admin/chat-leads/delete", {
        method: "POST", token: userToken, body: { id: lead.id },
      });
      loadEmailLeads();
    });
    row.append(main, copy, del);
    box.appendChild(row);
  }
}
$("email-leads-search").addEventListener("input", (e) => {
  clearTimeout(emailLeadsTimer);
  emailLeadsTimer = setTimeout(() => {
    emailLeadsQuery = e.target.value.trim();
    loadEmailLeads();
  }, 300);
});
$("email-leads-refresh").addEventListener("click", () => loadEmailLeads());
$("email-leads-copy").addEventListener("click", async () => {
  const all = emailLeads.map((lead) => lead.email).join("\n");
  if (!all) return;
  try { await navigator.clipboard.writeText(all); } catch { /* clipboard blocked */ }
  $("email-leads-status").textContent =
    t("emailCopied") + " " + t("emailLeadsTotal").replace("{n}", emailLeads.length);
});
$("email-leads-export").addEventListener("click", () => {
  if (emailLeads.length === 0) return;
  const esc = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const rows = [["email", "language", "submissions", "first_seen", "last_seen", "questions"]];
  for (const lead of emailLeads) {
    rows.push([
      lead.email, lead.language || "", lead.submissions ?? 1,
      new Date(lead.createdAt).toISOString(),
      new Date(lead.updatedAt || lead.createdAt).toISOString(),
      (lead.questions || []).join(" | "),
    ]);
  }
  const csv = rows.map((row) => row.map(esc).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "roamready-chat-email-leads.csv";
  a.click();
  URL.revokeObjectURL(url);
});

/* --- Setting sidebar: left menu + right content, like Phone/Knowledge.
   Users is the first subsection; future admin settings join this list.
   Mobile subsections live in the single header hamburger drawer. --- */
function selectSettingSection(name, focus, sync = true) {
  if (!SETTING_SECTIONS.includes(name)) name = "users";
  settingSection = name;
  storageSet("localStorage", "roamreadySettingSection", name);
  for (const item of document.querySelectorAll("[data-setting-section]")) {
    const selected = item.dataset.settingSection === name;
    item.setAttribute("aria-selected", String(selected));
    item.tabIndex = selected ? 0 : -1;
    if (selected && focus) item.focus();
  }
  for (const panel of document.querySelectorAll("[data-setting-panel]")) {
    panel.hidden = panel.dataset.settingPanel !== name;
  }
  if (name === "users") loadUsersTab();
  if (name === "chat") loadChatKnowledge();
  if (name === "email") loadEmailLeads();
  if (sync && typeof syncMobileMenu === "function") syncMobileMenu();
}
for (const item of document.querySelectorAll("[data-setting-section]")) {
  item.addEventListener("click", () =>
    selectSettingSection(item.dataset.settingSection, false));
  item.addEventListener("keydown", (e) => {
    const idx = SETTING_SECTIONS.indexOf(item.dataset.settingSection);
    let next = null;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = SETTING_SECTIONS[(idx + 1) % SETTING_SECTIONS.length];
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = SETTING_SECTIONS[(idx - 1 + SETTING_SECTIONS.length) % SETTING_SECTIONS.length];
    else if (e.key === "Home") next = SETTING_SECTIONS[0];
    else if (e.key === "End") next = SETTING_SECTIONS[SETTING_SECTIONS.length - 1];
    if (next) { e.preventDefault(); selectSettingSection(next, true); }
  });
}
selectSettingSection(settingSection, false, false);

/* --- Top tab menu: Live call / Knowledge / Phone setup / Setting.
   Hash reflects the tab (#live/#knowledge/#phone/#setting; old
   #script maps to #knowledge and old #users maps to Setting > Users);
   the dashboard WebSocket keeps running in the background. --- */
const TAB_NAMES = ["live", "knowledge", "phone", "billing", "setting"];

/* --- Billing: Polar credit top-ups --- */
let billingEntries = [];
let billingHistoryPage = 1;
const BILLING_PAGE_SIZE = 10;
function billingEntryText(entry) {
  return (entry.credits > 0 ? "+" : "") +
    Number(entry.credits).toLocaleString() + " · " + entry.kind +
    (entry.packId ? " · " + entry.packId : "") +
    (entry.note ? " · " + entry.note : "") + " · " +
    new Date(entry.at).toLocaleString();
}
function renderBillingHistory() {
  const historyEl = $("billing-history");
  const pager = $("billing-history-pagination");
  if (!historyEl || !pager) return;
  historyEl.replaceChildren();
  const pages = Math.max(1, Math.ceil(billingEntries.length / BILLING_PAGE_SIZE));
  billingHistoryPage = Math.min(Math.max(1, billingHistoryPage), pages);
  if (!billingEntries.length) {
    const empty = document.createElement("p");
    empty.className = "fineprint";
    empty.textContent = "—";
    historyEl.appendChild(empty);
  }
  const slice = billingEntries.slice(
    (billingHistoryPage - 1) * BILLING_PAGE_SIZE,
    billingHistoryPage * BILLING_PAGE_SIZE);
  for (const entry of slice) {
    const row = document.createElement("div");
    row.className = "billing-entry";
    row.textContent = billingEntryText(entry);
    historyEl.appendChild(row);
  }
  pager.replaceChildren();
  pager.hidden = billingEntries.length <= BILLING_PAGE_SIZE;
  if (pager.hidden) return;
  const mkBtn = (label, page, disabled, current) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ghost-btn page-btn" + (current ? " current" : "");
    b.textContent = label;
    b.disabled = disabled;
    if (current) b.setAttribute("aria-current", "page");
    b.addEventListener("click", () => {
      billingHistoryPage = page;
      renderBillingHistory();
    });
    return b;
  };
  pager.appendChild(mkBtn("‹", billingHistoryPage - 1, billingHistoryPage <= 1, false));
  for (let pg = 1; pg <= pages; pg++) {
    pager.appendChild(mkBtn(String(pg), pg, false, pg === billingHistoryPage));
  }
  pager.appendChild(mkBtn("›", billingHistoryPage + 1, billingHistoryPage >= pages, false));
}

async function loadBilling() {
  const statusEl = $("billing-status");
  const packsEl = $("billing-packs");
  const historyEl = $("billing-history");
  if (!statusEl || !packsEl) return;
  const { data } = await api("/api/billing/state", { token: userToken });
  if (!data || !data.ok) {
    statusEl.textContent = t("billingSignIn");
    packsEl.replaceChildren();
    return;
  }
  currentBillingBalance = Number(data.balance ?? 0);
  renderNumberCreditNotice();
  const headerCredit = document.getElementById("header-credit-text");
  if (headerCredit) headerCredit.textContent =
    Number(data.balance ?? 0).toLocaleString() + " credits";
  $("billing-balance").textContent = Number(data.balance || 0).toLocaleString();
  statusEl.textContent = data.sandbox ? t("billingSandbox") : "";
  packsEl.replaceChildren();
  for (const pack of data.packs || []) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ghost-btn billing-pack";
    btn.disabled = !pack.configured;
    btn.textContent = t("billingBuy") + " $" + pack.usd + " · " +
      Number(pack.credits).toLocaleString() + " " + t("billingCredits") +
      (pack.bonusCredits
        ? " (+" + Number(pack.bonusCredits).toLocaleString() +
          " bonus " + pack.bonusPercent + "%)" : "");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const res = await api("/api/billing/checkout", {
        method: "POST", token: userToken, body: { packId: pack.id },
      });
      if (res.data && res.data.ok && res.data.url) {
        rememberBillingReturn("topup");
        location.href = res.data.url;
      } else {
        statusEl.textContent = localizedError(res.data, "billingNotConfigured");
        btn.disabled = false;
      }
    });
    packsEl.appendChild(btn);
  }
  if ((data.packs || []).every((pack) => !pack.configured)) {
    statusEl.textContent = t("billingNotConfigured");
  }
  const auto = data.autoTopUp || {};
  $("auto-topup-enabled").checked = Boolean(auto.enabled);
  $("auto-topup-threshold").value = auto.threshold ?? 200;
  $("auto-topup-pack").value = auto.packId || "credit-10";
  $("auto-topup-status").textContent = auto.lastError ||
    (data.hasSavedCard ? "" : t("autoTopUpNoCard"));
  $("billing-markup-box").hidden = !data.isAdmin;
  if (data.isAdmin && data.markupPercent !== undefined) {
    $("billing-markup").value = data.markupPercent;
  }
  $("billing-call-rate").textContent = t("billingCallRate")
    .replace("{rate}", data.callCreditsPerMinute ?? 15)
    .replace("{minutes}", Number(data.callMinutesAvailable ?? 0).toLocaleString());
  $("billing-sms-rate").textContent = t("billingSmsRate")
    .replace("{inbound}", data.smsCreditsInboundPerSegment ?? 2)
    .replace("{outbound}", data.smsCreditsOutboundPerSegment ?? 3);
  $("billing-auto-summary").textContent = auto.enabled
    ? t("billingAutoOn").replace("{pack}", auto.packId || "credit-10")
        .replace("{threshold}", Number(auto.threshold || 0).toLocaleString())
    : t("billingAutoOff");
  billingEntries = data.entries || [];
  renderBillingHistory();
  const recentEl = $("billing-recent");
  recentEl.replaceChildren();
  billingEntries.slice(0, 5).forEach((entry) => {
    const recent = document.createElement("div");
    recent.className = "billing-entry";
    recent.textContent = billingEntryText(entry);
    recentEl.appendChild(recent);
  });
  if (!billingEntries.length) {
    const empty = document.createElement("p");
    empty.className = "fineprint";
    empty.textContent = "—";
    recentEl.appendChild(empty);
  }
}

$("custom-topup-amount").addEventListener("input", () => {
  const usd = Number($("custom-topup-amount").value) || 0;
  if (usd >= 5 && usd <= 500) {
    const pct = usd >= 50 ? 30 : usd >= 25 ? 15 : usd >= 10 ? 5 : 0;
    const base = Math.round(usd * 100);
    const bonus = Math.floor(base * pct / 100);
    $("custom-topup-credits").textContent = "= " +
      (base + bonus).toLocaleString() + " " + t("billingCredits") +
      (bonus ? " (+" + bonus.toLocaleString() + " bonus " + pct + "%)" : "");
  } else {
    $("custom-topup-credits").textContent = "";
  }
});
$("custom-topup-btn").addEventListener("click", async () => {
  const btn = $("custom-topup-btn");
  btn.disabled = true;
  const res = await api("/api/billing/checkout", {
    method: "POST", token: userToken,
    body: { amountUsd: Number($("custom-topup-amount").value) || 0 },
  });
  if (res.data && res.data.ok && res.data.url) {
    rememberBillingReturn("topup");
    location.href = res.data.url;
  } else {
    const message = localizedError(res.data, "billingNotConfigured");
    $("billing-status").textContent = message;
    $("custom-topup-credits").textContent = message;
    btn.disabled = false;
  }
});
$("billing-markup-save").addEventListener("click", async () => {
  const res = await api("/api/billing/markup", {
    method: "POST", token: userToken,
    body: { markupPercent: Number($("billing-markup").value) },
  });
  $("billing-markup-status").textContent = res.data && res.data.ok
    ? t("markupSaved") + " " + res.data.markupPercent + "%"
    : localizedError(res.data, "saveFailed");
});
$("billing-portal-btn").addEventListener("click", async () => {
  const btn = $("billing-portal-btn");
  btn.disabled = true;
  const res = await api("/api/billing/portal", { method: "POST", token: userToken, body: {} });
  if (res.data && res.data.ok && res.data.url) {
    rememberBillingReturn("auto");
    location.href = res.data.url;
  } else {
    $("auto-topup-status").textContent =
      localizedError(res.data, "billingNotConfigured");
    btn.disabled = false;
  }
});
$("auto-topup-save").addEventListener("click", async () => {
  const statusEl = $("auto-topup-status");
  const res = await api("/api/billing/auto-topup", {
    method: "POST", token: userToken,
    body: {
      enabled: $("auto-topup-enabled").checked,
      threshold: Number($("auto-topup-threshold").value) || 0,
      packId: $("auto-topup-pack").value,
    },
  });
  if (res.data && res.data.ok) {
    statusEl.textContent = t("autoTopUpSaved");
    loadBilling();
  } else {
    statusEl.textContent = localizedError(res.data, "autoTopUpNoCard");
  }
});

const BILLING_SECTIONS = ["overview", "topup", "auto", "history"];
let billingSection = BILLING_SECTIONS.includes(
  storageGet("localStorage", "roamreadyBillingSection"))
  ? storageGet("localStorage", "roamreadyBillingSection") : "overview";
function selectBillingSection(name, focus) {
  if (!BILLING_SECTIONS.includes(name)) name = "overview";
  billingSection = name;
  storageSet("localStorage", "roamreadyBillingSection", name);
  for (const item of document.querySelectorAll("[data-billing-section]")) {
    const selected = item.dataset.billingSection === name;
    item.setAttribute("aria-selected", String(selected));
    item.tabIndex = selected ? 0 : -1;
    if (selected && focus) item.focus();
  }
  for (const panel of document.querySelectorAll("[data-billing-panel]")) {
    panel.hidden = panel.dataset.billingPanel !== name;
  }
}
for (const item of document.querySelectorAll("[data-billing-section]")) {
  item.addEventListener("click", () =>
    selectBillingSection(item.dataset.billingSection, false));
  item.addEventListener("keydown", (e) => {
    const idx = BILLING_SECTIONS.indexOf(item.dataset.billingSection);
    let next = null;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") next = BILLING_SECTIONS[(idx + 1) % BILLING_SECTIONS.length];
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") next = BILLING_SECTIONS[(idx - 1 + BILLING_SECTIONS.length) % BILLING_SECTIONS.length];
    else if (e.key === "Home") next = BILLING_SECTIONS[0];
    else if (e.key === "End") next = BILLING_SECTIONS[BILLING_SECTIONS.length - 1];
    if (next) { e.preventDefault(); selectBillingSection(next, true); }
  });
}
selectBillingSection(billingSection, false);

/* --- Billing deep links / return from Polar ---
   Checkout success_url is /dashboard#billing-topup (legacy #billing
   means the same). The hash must win over the saved tab, otherwise
   returning from payment lands on whatever tab was stored last.
   Browser Back from Polar may restore /dashboard with no hash, so
   leaving for checkout also records a one-shot sessionStorage intent. */
function parseBillingHash(hash) {
  const value = String(hash || "").replace(/^#/, "");
  if (value === "billing" || value === "billing-topup") return "topup";
  const match = /^billing-(overview|auto|history)$/.exec(value);
  return match ? match[1] : null;
}
const BILLING_RETURN_KEY = "roamreadyBillingReturn";
function rememberBillingReturn(section) {
  storageSet("sessionStorage", BILLING_RETURN_KEY,
    BILLING_SECTIONS.includes(section) ? section : "topup");
}
function restoreBillingReturn(hashOnly) {
  const fromHash = parseBillingHash(location.hash);
  const intent = hashOnly
    ? null : storageGet("sessionStorage", BILLING_RETURN_KEY);
  const section = fromHash ||
    (BILLING_SECTIONS.includes(intent) ? intent : null);
  if (!section) return false;
  storageRemove("sessionStorage", BILLING_RETURN_KEY);
  selectBillingSection(section, false);
  activateTab("billing", false);
  // activateTab strips the hash; put the deep link back so reload /
  // share keeps landing on the same Billing section.
  history.replaceState(null, "", "/dashboard#billing-" + section);
  return true;
}

function activateTab(name, focus) {
  if (name === "script") name = "knowledge";
  if (name === "messages") {
    // Messages is a Phone setup sub-tab now; old stored tab maps over.
    name = "phone";
    selectPhoneSection("messages", false);
  }
  if (name === "users") {
    name = "setting";
    selectSettingSection("users", false, false);
  }
  if (!TAB_NAMES.includes(name)) name = "live";
  if (name === "setting" && !isAdminUser) name = "live";
  if (name === "setting") selectSettingSection(settingSection, false, false);
  for (const link of document.querySelectorAll("[data-open-tab]")) {
  link.addEventListener("click", (e) => { e.preventDefault(); activateTab(link.dataset.openTab, false); });
}
for (const btn of document.querySelectorAll(".tabbar [role=tab]")) {
    const active = btn.dataset.tab === name;
    btn.setAttribute("aria-selected", String(active));
    btn.tabIndex = active ? 0 : -1;
    if (active && focus) btn.focus();
  }
  for (const panel of document.querySelectorAll("[data-panel]")) {
    panel.hidden = panel.dataset.panel !== name;
  }
  document.querySelector("main").classList.toggle("tab-single", name !== "live");
  storageSet("localStorage", "roamreadyTab", name);
  if (location.pathname !== "/dashboard" || location.hash || location.search) {
    history.replaceState(null, "", "/dashboard");
  }
  if (typeof syncMobileMenu === "function") syncMobileMenu();
  if (name === "billing") loadBilling();
}
for (const link of document.querySelectorAll("[data-open-tab]")) {
  link.addEventListener("click", (e) => { e.preventDefault(); activateTab(link.dataset.openTab, false); });
}
for (const btn of document.querySelectorAll(".tabbar [role=tab]")) {
  btn.addEventListener("click", () => activateTab(btn.dataset.tab, false));
  btn.addEventListener("keydown", (e) => {
    const visibleTabs = TAB_NAMES.filter((tab) => tab !== "setting" || isAdminUser);
    const i = visibleTabs.indexOf(btn.dataset.tab);
    let next = null;
    if (e.key === "ArrowRight") next = visibleTabs[(i + 1) % visibleTabs.length];
    if (e.key === "ArrowLeft") next = visibleTabs[(i + visibleTabs.length - 1) % visibleTabs.length];
    if (e.key === "Home") next = visibleTabs[0];
    if (e.key === "End") next = visibleTabs[visibleTabs.length - 1];
    if (next) { e.preventDefault(); activateTab(next, true); }
  });
}
// Deep link / Polar return intent wins over the saved tab.
if (!restoreBillingReturn(false)) {
  activateTab(storageGet("localStorage", "roamreadyTab") || "live", false);
}
window.addEventListener("hashchange", () => { restoreBillingReturn(false); });
window.addEventListener("pageshow", (event) => {
  // Back from Polar via bfcache: app.js does not rerun, so consume the
  // return intent here and land back on Billing > Top up.
  if (event.persisted) restoreBillingReturn(false);
});

/* --- Mobile: one hamburger in the header holds all navigation ---
   Main tabs, Phone setup subsections (only while on Phone setup),
   language and Login/Logout. Desktop keeps the tab bar untouched. */
const mobileMenu = $("mobile-menu");
const mobileBackdrop = $("mobile-backdrop");
const mobileToggle = $("mobile-menu-toggle");
function syncMobileMenu() {
  // Called from applyLanguage/selectPhoneSection/activateTab, which run
  // before the const below initializes — query the DOM, never the const.
  const menu = document.getElementById("mobile-menu");
  if (!menu) return;
  const activeBtn = document.querySelector('.tabbar [role=tab][aria-selected="true"]');
  const activeTab = activeBtn ? activeBtn.dataset.tab : "live";
  for (const item of menu.querySelectorAll("[data-mobile-tab]")) {
    const selected = item.dataset.mobileTab === activeTab;
    item.classList.toggle("selected", selected);
    if (selected) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  const group = $("mobile-phone-group");
  if (group) group.hidden = activeTab !== "phone";
  const knowledgeGroup = $("mobile-knowledge-group");
  if (knowledgeGroup) knowledgeGroup.hidden = activeTab !== "knowledge";
  const settingGroup = $("mobile-setting-group");
  if (settingGroup) settingGroup.hidden = activeTab !== "setting" || !isAdminUser;
  for (const item of menu.querySelectorAll("[data-mobile-setting-section]")) {
    const selected = item.dataset.mobileSettingSection === settingSection;
    item.classList.toggle("selected", selected);
    if (selected) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  }
  for (const item of menu.querySelectorAll("[data-mobile-knowledge-section]")) {
    const selected = item.dataset.mobileKnowledgeSection === knowledgeSection;
    item.classList.toggle("selected", selected);
    if (selected) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  }
  for (const item of menu.querySelectorAll("[data-mobile-phone-section]")) {
    const selected = item.dataset.mobilePhoneSection === phoneSection;
    item.classList.toggle("selected", selected);
    if (selected) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  }
  for (const item of menu.querySelectorAll("[data-mobile-lang]")) {
    const selected = item.dataset.mobileLang === uiLang;
    item.classList.toggle("selected", selected);
    item.setAttribute("aria-pressed", String(selected));
  }
  const accountBtn = $("mobile-account-btn");
  if (accountBtn) {
    const signedIn = !$("user-box").hidden;
    const accountLabel = $("mobile-account-label");
    if (accountLabel) accountLabel.textContent = signedIn ? "Logout" : "Login";
    accountBtn.classList.toggle("signed-in", signedIn);
    accountBtn.disabled = false;
  }
}
function setMobileMenu(open, refocus) {
  if (!mobileMenu) return;
  if (open) syncMobileMenu();
  mobileMenu.classList.toggle("open", open);
  mobileMenu.setAttribute("aria-hidden", String(!open));
  mobileBackdrop.hidden = !open;
  mobileToggle.setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("mobile-menu-open", open);
  if (open) $("mobile-menu-close").focus();
  else if (refocus) mobileToggle.focus();
}
if (mobileMenu && mobileToggle) {
  mobileToggle.addEventListener("click", () =>
    setMobileMenu(!mobileMenu.classList.contains("open"), false));
  $("mobile-menu-close").addEventListener("click", () => setMobileMenu(false, true));
  mobileBackdrop.addEventListener("click", () => setMobileMenu(false, false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && mobileMenu.classList.contains("open")) setMobileMenu(false, true);
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 820 && mobileMenu.classList.contains("open")) setMobileMenu(false, false);
  });
  for (const item of mobileMenu.querySelectorAll("[data-mobile-tab]")) {
    item.addEventListener("click", () => {
      activateTab(item.dataset.mobileTab, false);
      setMobileMenu(false, false);
    });
  }
  for (const item of mobileMenu.querySelectorAll("[data-mobile-knowledge-section]")) {
    item.addEventListener("click", () => {
      activateTab("knowledge", false);
      selectKnowledgeSection(item.dataset.mobileKnowledgeSection, false);
      setMobileMenu(false, false);
    });
  }
  for (const item of mobileMenu.querySelectorAll("[data-mobile-phone-section]")) {
    item.addEventListener("click", () => {
      activateTab("phone", false);
      selectPhoneSection(item.dataset.mobilePhoneSection, false);
      setMobileMenu(false, false);
    });
  }
  for (const item of mobileMenu.querySelectorAll("[data-mobile-setting-section]")) {
    item.addEventListener("click", () => {
      activateTab("setting", false);
      selectSettingSection(item.dataset.mobileSettingSection, false);
      setMobileMenu(false, false);
    });
  }
  for (const item of mobileMenu.querySelectorAll("[data-mobile-lang]")) {
    item.addEventListener("click", () => {
      uiLang = item.dataset.mobileLang;
      storageSet("localStorage", "roamreadyLang", uiLang);
      applyLanguage();
      setMobileMenu(false, false);
    });
  }
  $("mobile-account-btn").addEventListener("click", () => {
    const signedIn = !$("user-box").hidden;
    setMobileMenu(false, false);
    if (signedIn) $("sign-out").click(); else startGoogleSignIn();
  });
  syncMobileMenu();
}

const langMenu = document.getElementById("lang-menu");
const langToggle = document.getElementById("lang-toggle");
function setLangMenu(open) {
  langMenu.hidden = !open;
  langToggle.setAttribute("aria-expanded", String(open));
}
langToggle.addEventListener("click", (e) => {
  e.stopPropagation();
  setLangMenu(langMenu.hidden);
});
for (const item of document.querySelectorAll(".lang-item")) {
  item.addEventListener("click", () => {
    uiLang = item.dataset.lang;
    storageSet("localStorage", "roamreadyLang", uiLang);
    setLangMenu(false);
    applyLanguage();
    langToggle.focus();
  });
}
document.addEventListener("click", (e) => {
  if (!langMenu.hidden && !e.target.closest(".lang-wrap")) setLangMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !langMenu.hidden) { setLangMenu(false); langToggle.focus(); }
});
// The homepage uses the same roamreadyLang key; keep an already-open
// dashboard in sync when the language changes in another tab.
window.addEventListener("storage", (e) => {
  if (e.key !== "roamreadyLang" || !I18N[e.newValue] || e.newValue === uiLang) return;
  uiLang = e.newValue;
  applyLanguage();
});
applyLanguage();
applyKnowledgeRole(userToken || hasSessionMarker() ? "loading" : "guest");
if (userToken || hasSessionMarker()) { $("google-signin").hidden = true; $("user-box").hidden = false; }
window.__roamreadyAppReady = true;
const clientErrorSeen = new Map();
function reportClientError(message) {
  const now = Date.now();
  const last = clientErrorSeen.get(message) || 0;
  if (now - last < 60000) return;
  if ([...clientErrorSeen.values()].filter((t) => now - t < 60000).length >= 5) return;
  clientErrorSeen.set(message, now);
  fetch("/api/client-error", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ message }) }).catch(() => {});
}
window.addEventListener("error", (e) => {
  reportClientError(String(e.message || "error").slice(0, 500));
});
loadBootstrap();

const spamSaveBtn = document.getElementById("spam-save");
if (spamSaveBtn) spamSaveBtn.addEventListener("click", async () => {
  const status = document.getElementById("spam-save-status");
  const lines = (id) => document.getElementById(id).value
    .split("\n").map((v) => v.trim()).filter(Boolean);
  const res = await api("/api/phone-setup/blocklist", {
    method: "POST", token: userToken,
    body: { blocklist: lines("blocklist"), priorityList: lines("priority-list") },
  });
  if (status) status.textContent = res.data && res.data.ok
    ? t("saved") : (localizedError(res.data, "saveFailed"));
});

// Setting > Logs (admin)
let errorLogs = [];
let logsPage = 1;
const LOGS_PAGE_SIZE = 10;
async function loadLogs() {
  const status = document.getElementById("logs-status");
  const res = await api("/api/admin/logs", { token: userToken });
  if (!res.data || !res.data.ok) {
    if (status) status.textContent = (res.data && res.data.error) || "Could not load logs.";
    return;
  }
  errorLogs = res.data.logs || [];
  renderLogs();
}
function renderLogs() {
  const list = document.getElementById("logs-list");
  const status = document.getElementById("logs-status");
  const pager = document.getElementById("logs-pagination");
  if (!list) return;
  const pages = Math.max(1, Math.ceil(errorLogs.length / LOGS_PAGE_SIZE));
  logsPage = Math.min(logsPage, pages);
  if (status) status.textContent = errorLogs.length + " log(s)";
  list.replaceChildren();
  const slice = errorLogs.slice((logsPage - 1) * LOGS_PAGE_SIZE, logsPage * LOGS_PAGE_SIZE);
  if (!slice.length) {
    const p = document.createElement("p"); p.className = "fineprint";
    p.textContent = "No errors logged."; list.appendChild(p);
  }
  for (const log of slice) {
    const row = document.createElement("div"); row.className = "doc-row";
    const text = document.createElement("span"); text.className = "doc-meta";
    text.textContent = new Date(log.at).toLocaleString() + " · " +
      log.level.toUpperCase() + " · " + log.source + ": " + log.message;
    const copy = document.createElement("button");
    copy.type = "button"; copy.className = "ghost-btn"; copy.textContent = "⧉";
    copy.setAttribute("aria-label", "Copy log"); copy.title = "Copy log";
    copy.addEventListener("click", () => navigator.clipboard.writeText(text.textContent));
    const del = document.createElement("button");
    del.type = "button"; del.className = "ghost-btn"; del.textContent = "Delete";
    del.addEventListener("click", async () => {
      await api("/api/admin/logs/delete", { method: "POST", token: userToken, body: { id: log.id } });
      loadLogs();
    });
    row.append(text, copy, del); list.appendChild(row);
  }
  if (pager) {
    pager.hidden = pages <= 1; pager.replaceChildren();
    const mk = (label, page, disabled) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "ghost-btn"; b.textContent = label;
      b.disabled = disabled;
      if (page === logsPage) b.setAttribute("aria-current", "page");
      b.addEventListener("click", () => { logsPage = page; renderLogs(); });
      return b;
    };
    pager.appendChild(mk("‹", logsPage - 1, logsPage <= 1));
    for (let i = 1; i <= pages; i++) pager.appendChild(mk(String(i), i, false));
    pager.appendChild(mk("›", logsPage + 1, logsPage >= pages));
  }
}
const logsRefresh = document.getElementById("logs-refresh");
if (logsRefresh) logsRefresh.addEventListener("click", loadLogs);
const logsCopy = document.getElementById("logs-copy");
if (logsCopy) logsCopy.addEventListener("click", () => {
  const text = errorLogs.map((l) =>
    "[" + new Date(l.at).toISOString() + "] " + l.level.toUpperCase() +
    " " + l.source + ": " + l.message).join("\n");
  navigator.clipboard.writeText(text);
  const status = document.getElementById("logs-status");
  if (status) status.textContent = "Copied " + errorLogs.length + " log(s).";
});
const logsClear = document.getElementById("logs-clear");
if (logsClear) logsClear.addEventListener("click", async () => {
  await api("/api/admin/logs/clear", { method: "POST", token: userToken, body: {} });
  logsPage = 1; loadLogs();
});
document.addEventListener("click", (e) => {
  if (e.target.closest && e.target.closest('[data-setting-section="logs"]')) loadLogs();
});

const maintSave = document.getElementById("maintenance-save");
const maintBox = document.getElementById("maintenance-enabled");
async function saveMaintenance() {
  const status = document.getElementById("maintenance-status");
  const enabled = maintBox.checked;
  if (status) status.textContent = "Đang lưu…";
  const res = await api("/api/admin/maintenance", {
    method: "POST", token: userToken,
    body: { enabled, message: document.getElementById("maintenance-message").value.trim() },
  }).catch(() => ({ data: null }));
  if (res.data && res.data.ok && res.data.maintenance) {
    maintBox.checked = Boolean(res.data.maintenance.enabled);
    if (status) status.textContent = maintBox.checked
      ? "Đã bật bảo trì và lưu thành công." : "Đã tắt bảo trì và lưu thành công.";
  } else {
    maintBox.checked = !enabled;
    if (status) status.textContent =
      (res.data && res.data.error) || "Lưu thất bại, đã hoàn lại trạng thái cũ.";
  }
}
if (maintBox) maintBox.addEventListener("change", () => {
  if (maintBox.checked &&
      !window.confirm("Bật bảo trì? User sẽ bị chặn đăng nhập dashboard.")) {
    maintBox.checked = false;
    return;
  }
  saveMaintenance();
});
if (maintSave) maintSave.addEventListener("click", saveMaintenance);

/* ---- Romy Copilot popup: WhatsApp linking (signed-in only) ----
   The logo button sits bottom-right; CSS shows it only when
   body.authed, and every /api/whatsapp/* call needs a session.
   Opening the popup mints a LINK code + QR; polling state flips
   the popup to "connected" once the WhatsApp webhook redeems it. */
(function romyCopilot() {
  const fab = document.getElementById("romy-fab");
  const panel = document.getElementById("romy-panel");
  const bodyEl = document.getElementById("romy-body");
  const statusEl2 = document.getElementById("romy-status");
  const dotEl = document.getElementById("romy-dot");
  const fabDot = document.getElementById("romy-fab-dot");
  if (!fab || !panel || !bodyEl) return;
  let pollTimer = null;
  let state = null;

  function msg(text, mine) {
    const d = document.createElement("div");
    d.className = "romy-msg" + (mine ? " me" : "");
    d.textContent = text;
    return d;
  }
  function setStatus(connected) {
    statusEl2.textContent = t(connected ? "romyConnected" : "romyWaiting");
    dotEl.classList.toggle("on", connected);
    fabDot.hidden = !connected;
  }
  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }
  async function fetchState() {
    const { data } = await api("/api/whatsapp/state", { token: userToken });
    return data && data.ok ? data : null;
  }

  function renderAiSetup() {
    stopPolling();
    bodyEl.replaceChildren(msg(t("aiSetupIntro")));
    const mk = (tag, cls, ph) => {
      const el = document.createElement(tag);
      el.className = cls; if (ph) el.placeholder = ph;
      return el;
    };
    const website = mk("input", "romy-input", t("aiSetupWebsite"));
    website.type = "url"; website.autocomplete = "url";
    const product = mk("input", "romy-input", t("aiSetupProduct"));
    product.type = "text"; product.maxLength = 500;
    const draftBtn = mk("button", "romy-btn");
    draftBtn.type = "button"; draftBtn.textContent = t("aiSetupDraftBtn");
    const back = mk("button", "romy-btn alt");
    back.type = "button"; back.textContent = t("aiSetupBack");
    back.addEventListener("click", openPanel);
    bodyEl.append(website, product, draftBtn, back);
    draftBtn.addEventListener("click", async () => {
      let url = website.value.trim();
      if (url && !/^https?:\/\//i.test(url)) url = "https://" + url;
      draftBtn.disabled = true;
      const working = msg(t("aiSetupWorking"));
      bodyEl.appendChild(working);
      const { data } = await api("/api/ai-setup/draft", {
        method: "POST", token: userToken, timeoutMs: 90000,
        body: { website: url, product: product.value.trim() },
      }).catch(() => ({ data: null }));
      working.remove();
      draftBtn.disabled = false;
      if (!data || !data.ok) {
        bodyEl.appendChild(msg((data && data.error) || t("romyError")));
        return;
      }
      const d = data.draft;
      bodyEl.replaceChildren(msg(data.rendered ? t("aiSetupReadyRendered") : t("aiSetupReady").replace("{pages}", data.pages)));
      const fields = {};
      for (const [key, label] of [
        ["companyName", "Company"], ["address", "Address"],
        ["contactPhone", "Phone"], ["greeting", "Greeting"],
        ["tone", "Tone"], ["language", "Language"],
      ]) {
        const lab = mk("div", "romy-note"); lab.textContent = label;
        const input = mk("input", "romy-input"); input.value = d[key] || "";
        fields[key] = input;
        bodyEl.append(lab, input);
      }
      const sumLab = mk("div", "romy-note"); sumLab.textContent = "Knowledge summary";
      const summary = mk("textarea", "romy-input romy-textarea");
      summary.value = d.summary || ""; summary.rows = 8;
      bodyEl.append(sumLab, summary);
      const apply = mk("button", "romy-btn");
      apply.type = "button"; apply.textContent = t("aiSetupApply");
      const back2 = mk("button", "romy-btn alt");
      back2.type = "button"; back2.textContent = t("aiSetupBack");
      back2.addEventListener("click", openPanel);
      bodyEl.append(apply, back2);
      apply.addEventListener("click", async () => {
        apply.disabled = true; apply.textContent = t("aiSetupApplying");
        const cur = await api("/api/knowledge/state", { token: userToken })
          .catch(() => ({ data: null }));
        const profile = { ...((cur.data && cur.data.knowledge &&
          cur.data.knowledge.profile) || {}) };
        for (const key of Object.keys(fields)) profile[key] = fields[key].value.trim();
        profile.website = d.website;
        const p1 = await api("/api/knowledge/profile", {
          method: "POST", token: userToken, body: { profile },
        }).catch(() => ({ data: null }));
        if (!p1.data || !p1.data.ok) {
          apply.disabled = false; apply.textContent = t("aiSetupApply");
          bodyEl.appendChild(msg((p1.data && p1.data.error) || t("romyError")));
          return;
        }
        const docRes = await api("/api/knowledge/docs/url", {
          method: "POST", token: userToken, body: { url: d.website },
        }).catch(() => ({ data: null }));
        if (!docRes.data || !docRes.data.ok) {
          // JS-rendered site: the crawler cannot store it, so save
          // the approved summary as the website document instead.
          await api("/api/knowledge/docs", {
            method: "POST", token: userToken,
            body: {
              name: (fields.companyName.value.trim() || "company") + "-website.md",
              text: "# " + (fields.companyName.value.trim() || "Company") +
                "\nWebsite: " + d.website + "\n\n" + summary.value.trim(),
            },
          }).catch(() => null);
        }
        if (summary.value.trim()) {
          await api("/api/knowledge/summary", {
            method: "POST", token: userToken,
            body: { summary: summary.value.trim() },
          }).catch(() => null);
        }
        bodyEl.replaceChildren(msg(t("aiSetupDone")));
        const done = mk("button", "romy-btn");
        done.type = "button"; done.textContent = "Knowledge";
        done.addEventListener("click", () => { activateTab("knowledge", false); });
        bodyEl.appendChild(done);
        if (typeof loadBootstrap === "function") loadBootstrap();
      });
    });
  }
  function renderConnected() {
    stopPolling();
    setStatus(true);
    bodyEl.replaceChildren();
    bodyEl.appendChild(msg(t("romyConnectedMsg")
      .replace("{phone}", state.maskedPhone || "")));
    const chips = document.createElement("div");
    chips.className = "romy-chips";
    const chip = (label, fn) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "romy-chip"; b.textContent = label;
      b.addEventListener("click", fn);
      return b;
    };
    chips.append(
      chip(t("romyChipSetup"), renderAiSetup),
      chip(t("romyChipLive"), async () => {
        bodyEl.appendChild(msg(t("romyChipLive"), true));
        const fresh = await fetchState();
        if (fresh) state = fresh;
        bodyEl.appendChild(msg(state.liveCalls > 0
          ? t("romyLiveReply").replace("{n}", state.liveCalls)
          : t("romyLiveNone")));
      }),
      chip(t("romyChipCredits"), () => {
        bodyEl.append(msg(t("romyChipCredits"), true),
          msg(t("romyCreditsReply").replace("{balance}",
            Number(state.balance || 0).toLocaleString())));
        activateTab("billing", false);
        selectBillingSection("topup", false);
      }),
    );
    bodyEl.appendChild(chips);
    const unlink = document.createElement("button");
    unlink.type = "button"; unlink.className = "romy-btn alt";
    unlink.textContent = t("romyUnlink");
    unlink.addEventListener("click", async () => {
      await api("/api/whatsapp/unlink", { method: "POST", token: userToken, body: {} });
      state = null;
      openPanel();
    });
    bodyEl.appendChild(unlink);
  }
  async function renderQr() {
    setStatus(false);
    bodyEl.replaceChildren(msg(t("romyLoading")));
    const { data } = await api("/api/whatsapp/link-code", {
      method: "POST", token: userToken, body: {},
    });
    if (!data || !data.ok) {
      bodyEl.replaceChildren(msg((data && data.error) || t("romyError")));
      return;
    }
    bodyEl.replaceChildren(msg(t("romyScanQr")));
    if (data.joinCode) bodyEl.appendChild(msg(t("romyJoinStep").replace("{join}", data.joinCode)));
    if (state && state.isAdmin) {
      const wh = state.webhook || {};
      bodyEl.appendChild(msg(wh.webhookSet
        ? "Admin: WhatsApp webhook is set to " + (wh.smsUrl || "")
        : "Admin: WhatsApp webhook not set yet" + (wh.error ? " — " + wh.error : "")));
    }
    const wrap = document.createElement("div");
    wrap.className = "romy-qrwrap";
    const doc = new DOMParser().parseFromString(data.qrSvg || "", "image/svg+xml");
    const svg = doc.querySelector("svg");
    if (svg) wrap.appendChild(document.importNode(svg, true));
    const center = document.createElement("div");
    center.className = "romy-qr-center";
    const logo = document.createElement("img");
    logo.src = "/icons/icon-192.png?v=20261216wa1"; logo.alt = "";
    center.appendChild(logo);
    wrap.appendChild(center);
    bodyEl.appendChild(wrap);
    const centerBox = document.createElement("div");
    centerBox.className = "romy-center";
    const note = document.createElement("div");
    note.className = "romy-note"; note.textContent = t("romyYourCode");
    const code = document.createElement("div");
    code.className = "romy-code"; code.textContent = data.code;
    const note2 = document.createElement("div");
    note2.className = "romy-note"; note2.textContent = t("romyCodeNote");
    centerBox.append(note, code, note2);
    bodyEl.appendChild(centerBox);
    const open = document.createElement("a");
    open.className = "romy-btn"; open.href = data.waUrl;
    open.target = "_blank"; open.rel = "noopener";
    open.textContent = t("romyOpenWa");
    bodyEl.appendChild(open);
    const fresh = document.createElement("button");
    fresh.type = "button"; fresh.className = "romy-btn alt";
    fresh.textContent = t("romyNewCode");
    fresh.addEventListener("click", renderQr);
    bodyEl.appendChild(fresh);
    const setupBtn = document.createElement("button");
    setupBtn.type = "button"; setupBtn.className = "romy-btn alt";
    setupBtn.textContent = t("romyChipSetup");
    setupBtn.addEventListener("click", renderAiSetup);
    bodyEl.appendChild(setupBtn);
    stopPolling();
    pollTimer = setInterval(async () => {
      if (panel.hidden) { stopPolling(); return; }
      const freshState = await fetchState();
      if (freshState && freshState.connected) {
        state = freshState;
        renderConnected();
      }
    }, 3000);
  }
  async function openPanel() {
    panel.hidden = false;
    fab.setAttribute("aria-expanded", "true");
    bodyEl.replaceChildren(msg(t("romyLoading")));
    state = await fetchState();
    if (!state) { bodyEl.replaceChildren(msg(t("romyError"))); return; }
    if (state.connected) renderConnected();
    else renderQr();
  }
  function closePanel() {
    panel.hidden = true;
    fab.setAttribute("aria-expanded", "false");
    stopPolling();
  }
  fab.addEventListener("click", () => {
    if (panel.hidden) openPanel(); else closePanel();
  });
  document.getElementById("romy-close").addEventListener("click", closePanel);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) closePanel();
  });
  // Reflect the linked state on the button dot after login.
  const dotCheck = setInterval(async () => {
    if (!document.body.classList.contains("authed")) return;
    clearInterval(dotCheck);
    let s = await fetchState();
    if (s && s.isAdmin && !(s.webhook && s.webhook.webhookSet)) {
      await api("/api/whatsapp/configure-webhook", {
        method: "POST", token: userToken, body: {},
      }).catch(() => null);
      s = (await fetchState()) || s;
    }
    if (s) {
      state = s; setStatus(Boolean(s.connected));
      applyPopupEnabled(s.popupEnabled !== false);
    }
  }, 1500);
  setTimeout(() => clearInterval(dotCheck), 30000);
  // Setting > WhatsApp toggle (admin): show/hide the popup button.
  const waToggle = document.getElementById("wa-popup-toggle");
  const waStatus = document.getElementById("wa-popup-status");
  function applyPopupEnabled(enabled) {
    document.body.classList.toggle("romy-off", !enabled);
    if (!enabled) closePanel();
    if (waToggle) waToggle.setAttribute("aria-checked", enabled ? "true" : "false");
    if (waStatus) waStatus.textContent = t(enabled ? "waPopupOn" : "waPopupOff");
  }
  if (waToggle) {
    waToggle.addEventListener("click", async () => {
      const next = waToggle.getAttribute("aria-checked") !== "true";
      applyPopupEnabled(next);
      const { data } = await api("/api/whatsapp/popup-toggle", {
        method: "POST", token: userToken, body: { enabled: next },
      }).catch(() => ({ data: null }));
      if (!data || !data.ok) applyPopupEnabled(!next);
    });
  }
})();
