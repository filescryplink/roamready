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
    "billingSearchPh": "Search activity (number, call, sms, top-up…)",
    "verifyTitle": "Identity verification",
    "verifyIntro": "Verify your identity (ID + selfie via Didit) to unlock number purchases in regulated countries and higher limits.",
    "verifyStart": "Verify identity",
    "verifyApproved": "Verified ✓",
    "verifyPending": "Verification in progress…",
    "verifyDeclined": "Verification declined — try again.",
    "verifyNotConfigured": "Verification is being set up.",
    "billingBuy": "Top up",
    "billingSandbox": "Sandbox mode: test payments only, no real charge.",
    "autoTopUpTitle": "Auto top-up",
    "autoTopUpIntro": "Charge my saved card automatically when my balance falls to the threshold I choose. You can turn this off anytime.",
    "autoTopUpEnable": "Enable auto top-up",
    "autoTopUpThreshold": "When balance is at or below (credits)",
    "autoTopUpPack": "Top up with",
    "autoTopUpSave": "Save auto top-up",
    "autoTopUpSaved": "Auto top-up saved.",
    "autoTopUpNoCard": "Top up once by card first (Creem checkout) so your card is saved, then enable auto top-up.",
    "autoTopUpComingSoon": "Coming soon",
    "autoTopUpComingSoonNote": "Coming soon — saved-card auto top-up is not available yet. Please top up manually in the Top up tab; we will enable this as soon as our payment provider opens it.",
    "customTopUpLabel": "Or enter your own amount (USD, $5-$500)",
    "customTopUpBtn": "Top up custom amount",
    "billingPortalBtn": "Save / update card",
    "billingOverview": "Overview",
    "billingTopUp": "Top up",
    "tabPayment": "Payment",
    "paymentTitle": "Payment methods",
    "paymentNote": "Tick a payment method to offer it at credit top-up. Changes save automatically.",
    "paymentConfigured": "Configured",
    "paymentNotConfigured": "Not configured yet",
    "paymentSaved": "Saved.",
    "paymentMethod": "Payment method",
    "paymentCreemSetup": "Creem setup: paste CREEM_API_KEY and CREEM_WEBHOOK_SECRET into the Cloudflare Worker \"roamready\" secrets, then register webhook URL https://roamready.cv/api/creem/webhook in Creem Developers > Webhooks (event checkout.completed).",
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
    "tabMaintenance": "Maintenance",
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
    "emailTabLeads": "Leads",
    "emailTabSender": "Sender",
    "emailTabReports": "Reports",
    "reportsTitle": "Campaign reports",
    "reportsEmpty": "No campaigns yet. Send from the Sender tab and results appear here.",
    "reportsLoading": "Loading reports…",
    "reportsSummary": "{n} campaign(s) · {sent} sent · {delivered} delivered · open rate {rate}% · {suppressed} suppressed",
    "reportsLine": "{recipients} recipients · sent {sent} · delivered {delivered} · opened {opened} ({openRate}%) · clicked {clicked} ({clickRate}%) · bounced {bounced} · spam {spam} · failed {failed}",
    "reportsTest": "Test",
    "reportsNote": "Opens and clicks are tracked by RoamReady (pixel + link redirect) and Twilio delivery status. Apple Mail may inflate opens.",
    "reportsPrev": "Prev",
    "reportsNext": "Next",
    "reportsPage": "Page {page}/{pages} · {total} campaigns",
    "reportsCopy": "Copy webhook",
    "reportsCopied": "Webhook URL copied.",
    "senderSuppressedSkipped": " Skipped {n} suppressed address(es).",
    "senderBatch": "Batch", "senderDelay": "Delay (s)",
    "senderDaily": "Daily limit", "senderSchedule": "Auto-send at",
    "senderAuto": "Auto-send + continue tomorrow",
    "senderQuota": "Sent today {sent}/{limit} · {remaining} left",
    "senderScheduled": "Scheduled for {when}. It will auto-send; cancel in Reports.",
    "senderNeedSchedule": "Pick a future date/time for auto-send.",
    "reportsCancel": "Cancel",
    "reportsStatus": "Status: {status}",
    "reportsDailyLimit": "Daily limit reached — {n} remaining, auto-send tomorrow ({when} VN).",
    "reportsAutoOn": "Auto-continue tomorrow: ON",
    "reportsAutoOff": "Auto-continue tomorrow: OFF — {n} remaining will not send until you resume.",
    "reportsSendTomorrow": "Send remaining tomorrow",
    "reportsUnschedule": "Stop sending tomorrow",
    "reportsSendNow": "Send remaining now",
    "reportsQuotaGone": "Daily limit reached today",
    "reportsTurnOff": "Turn off auto-continue",
    "reportsTurnOn": "Turn on auto-continue",
    "metricRecipients": "Recipients", "metricSent": "Sent",
    "metricDelivered": "Delivered", "metricOpened": "Opened",
    "metricClicked": "Clicked", "metricBounced": "Bounced",
    "metricSpam": "Spam", "metricFailed": "Failed",
    "metricPending": "Pending",
    "metricUnopened": "Sent, not opened",
    "metricTipRecipients": "Everyone on this campaign list. Click to see the emails.",
    "metricTipSent": "Emails handed to the mail provider so far. Click to see who was sent to.",
    "metricTipDelivered": "Emails that reached the recipient inbox (sent minus bounces). Click to see them.",
    "metricTipOpened": "Unique recipients who opened the email; % is of delivered. Click to see who opened.",
    "metricTipClicked": "Unique recipients who clicked a link; % is of delivered. Click to see who clicked.",
    "metricTipBounced": "Emails returned as undeliverable; those addresses are excluded from future sends. Click to see them.",
    "metricTipSpam": "Recipients who reported this email as spam; excluded from future sends. Click to see them.",
    "metricTipFailed": "Emails that could not be sent (provider error). Click to see them.",
    "metricTipPending": "Still queued — over today's daily limit or scheduled. Click to see who is waiting.",
    "metricTipUnopened": "Sent but never opened or clicked (bounced, spam, failed and still-queued excluded). Click to see them and resend.",
    "reportsResendUnopened": "Resend to unopened",
    "reportsResendConfirm": "Resend this email to {n} unopened recipient(s)? Free Twilio units are used first, then about ${cost} ($0.0013/email). Anything over today's daily limit queues and auto-sends tomorrow.",
    "reportsResendConfirmAction": "Confirm resend",
    "reportsResendSending": "Resending…",
    "reportsResendDone": "Resend campaign created: sent {sent}, queued {queued}. It now appears in Reports.",
    "reportsResendSkipped": " Skipped {n} suppressed address(es).",
    "reportsResendDeduped": "This resend was already created — nothing was sent twice.",
    "reportsResendFailed": "Resend failed. Nothing was charged for unsent email; check and try again.",
    "reportsSendTomorrowTip": "Queue the remaining emails to send tomorrow after the daily limit resets.",
    "reportsUnscheduleTip": "Pause the remainder; it will not send tomorrow until you turn it back on.",
    "reportsSendNowTip": "Send the remaining emails right away, within today's daily limit.",
    "reportsTurnOffTip": "Stop auto-continuing tomorrow; the remainder waits until you resume it.",
    "reportsTurnOnTip": "Auto-send the remainder tomorrow when the daily limit resets.",
    "reportsCancelTip": "Cancel this campaign; queued emails will not be sent.",
    "reportsViewContent": "View sent email content",
    "reportsViewContentTip": "Open the exact subject and message sent in this campaign.",
    "reportsStar": "Star", "reportsUnstar": "Unstar",
    "reportsFilterAll": "All", "reportsFilterStarred": "★ Starred",
    "reportsSearch": "Search campaign reports…",
    "reportsSearchClear": "Clear search",
    "reportsStarredEmpty": "No starred campaigns yet. Tap ☆ on a campaign to star it.",
    "reportsSearchEmpty": "No campaign reports match your search.",
    "emailContentFrom": "From",
    "emailContentSubject": "Subject",
    "emailContentSentAt": "Sent at",
    "emailContentRecipients": "Recipients",
    "emailContentCopy": "Copy content",
    "emailContentCopied": "Content copied.",
    "emailContentLoading": "Loading email content…",
    "emailContentFailed": "Could not load the email content. Try again.",
    "emailContentNotStored": "The message body was not stored for this older campaign, so only the subject is available. New campaigns keep their full content.",
    "featureStateOn": "Currently ON", "featureStateOff": "Currently OFF",
    "reportsPageAria": "Page {page}",
    "reportsPopupSearch": "Search email or name…",
    "reportsPopupCopy": "Copy emails",
    "reportsPopupCopied": "Emails copied.",
    "reportsPopupEmpty": "No emails with this status yet.",
    "reportsPopupLoading": "Loading…",
    "reportsPopupClose": "Close",
    "reportsPopupCount": "{n} email(s)",
    "reportsPendingCount": "{n} pending",
    "statusScheduled": "Scheduled", "statusQueued": "Queued",
    "statusSending": "Sending", "statusSent": "Sent",
    "statusPartial": "Partially sent", "statusFailed": "Failed",
    "statusCancelled": "Cancelled",
    "emailLeadsSearchAria": "Search email leads",
    "reportsPaginationAria": "Reports pagination",
    "reportsWebhookAria": "Email event webhook URL",
    "senderTitle": "Send email",
    "senderNote": "Send from your verified roamready.cv domain via Twilio Email. Free units are used first, then $0.0013 per email. Every email automatically includes a fixed WhatsApp chat link (+1 930 200 6868).",
    "senderFromName": "From name",
    "senderFromAddress": "From address (@roamready.cv)",
    "senderCsv": "Recipient list (CSV with email column, name optional)",
    "senderCsvPick": "Tap to choose CSV file",
    "senderPaste": "…or paste emails (one per line, Name <email> works)",
    "senderSubject": "Subject",
    "senderSubjectPlaceholder": "Hello from RoamReady",
    "senderBody": "Message",
    "senderBodyPlaceholder": "Hi {{name}}, …",
    "senderNameHint": "Use {{name}} and it is replaced with each recipient's name from the CSV.",
    "senderTestAddress": "Send a test to",
    "senderSendTest": "Send test",
    "senderSend": "Send email",
    "senderCounts": "{valid} valid · {invalid} invalid · {dup} duplicate(s) removed",
    "senderNoRecipients": "Add recipients from a CSV file or paste emails first.",
    "senderNeedSubjectBody": "Add a subject and message first.",
    "senderConfirm": "Send to {n} recipient(s)? Free Twilio units are used first, then about ${cost} ($0.0013/email).",
    "senderConfirmTitle": "Confirm send",
    "senderConfirmAction": "Confirm send",
    "senderCancel": "Cancel",
    "senderConfirmQuota": "Daily limit: {remaining} left today (limit {limit}/day).",
    "senderConfirmLimitOnly": "Daily limit: {limit}/day.",
    "senderConfirmAutoOn": "Auto-send is ON: anything over today's limit continues automatically tomorrow.",
    "senderConfirmAutoOff": "Auto-send is OFF: anything over today's limit pauses — resume it in Reports.",
    "senderConfirmSchedule": "Scheduled for {when}. Anything over that day's limit continues automatically tomorrow.",
    "senderSending": "Sending…",
    "senderSent": "Sent to {sent}/{total} recipient(s).",
    "senderPartial": "Sent {sent}, failed {failed} of {total}.",
    "senderFailed": "Send failed. Nothing was charged for unsent email; check and try again.",
    "senderTestSent": "Test email sent to {email}.",
    "senderFromDomain": "From address must end with @roamready.cv.",
    "chatSetup": "Homepage chat setup _ Whatsapp 19302006868",
    "chatSetupNote": "Teach the homepage popup chat and the WhatsApp consulting line +1 930 200 6868 about RoamReady: profile, rules and .md documents. Both answer visitors from this knowledge only. This does not apply to the old WhatsApp number +1 747 346 8686 (linked users and call summaries).",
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
    "chatTabSetup": "Setup",
    "chatTabWhatsapp6868": "WhatsApp 6868 customers",
    "wa6868Search": "Search name or phone…",
    "wa6868Loading": "Loading customers…",
    "wa6868Empty": "No customers have chatted on WhatsApp 6868 yet.",
    "wa6868NoMatch": "No customers match your search.",
    "wa6868Select": "Select a customer on the left to see the chat history.",
    "wa6868NoHistory": "No chat history stored for this customer yet.",
    "wa6868Total": "{n} customer(s)",
    "wa6868Messages": "{n} message(s)",
    "wa6868Failed": "Could not load WhatsApp customers. Try Refresh.",
    "wa6868Today": "Today",
    "wa6868Yesterday": "Yesterday",
    "wa6868Earlier": "Earlier",
    "wa6868LoadOlder": "Load older messages",
    "wa6868ScrollOlder": "Scroll up to load older messages",
    "wa6868StartOfChat": "Start of conversation",
    "wa6868NoToday": "No messages today.",
    "chatTestPlaceholder": "What does RoamReady do?",
    "chatPasteFirst": "Paste document text first.",
    "settingMenu": "Setting menu",
    "usersSearch": "Search name or email…",
    "usersEmpty": "No users found.",
    "usersTabAll": "All users",
    "kycEmpty": "No verified (KYC) users yet.",
    "kycVerifiedAt": "KYC verified",
    "kycRequiredNote": "AI agent is inactive until KYC is approved. Tap KYC to verify.",
    "usePurchasedNumbers": "Use purchased numbers",
    "usePurchasedNumbersOn": "On — calls can use purchased numbers",
    "usePurchasedNumbersOff": "Off — inbound/outbound calls blocked",
    "usePurchasedNumbersAdmin": "Admin numbers always stay on",
    "usePurchasedNumbersSaved": "Purchased-number access updated.",
    "usePurchasedNumbersFailed": "Could not update purchased-number access. Try again.",
    "numbersInactiveNote": "Your purchased number is inactive for calls right now. Please contact support.",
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
    "resetSendCode": "Email me a code",
    "resetCodeLabel": "Verification code emailed to you",
    "resetCodeSent": "Code emailed to {email}. Enter it to confirm the reset.",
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
    "outboundCallTab": "Call",
    "outboundCallTitle": "Call — outbound AI agent (admin only)",
    "outboundCallTitleUsers": "Call — outbound AI agent",
    "outboundShowForUsers": "Show Call tab for users",
    "outboundUsersOn": "On",
    "outboundUsersOff": "Off",
    "outboundUsersOnSaved": "Call tab is now visible to users.",
    "outboundUsersOffSaved": "Call tab is now hidden from users (admin only).",
    "outboundCallIntro": "Upload a CSV, preview it, save the campaign, confirm consent, then press Start. Uploading never calls anyone. Campaigns run in the background on Cloudflare. Answered outbound calls cost 20 credits/minute (admin included), charged to the campaign owner; busy/no-answer calls are free. Twilio balance also pays the real call cost.",
    "outboundRate": "Outbound rate: {rate} credits/minute · balance: {balance} credits",
    "outboundSubSetup": "Campaign setup",
    "outboundSubCalls": "Calls & transcript",
    "outboundSubDocuments": "Documents",
    "outboundSubSetupMain": "Main",
    "outboundDocsNote": "Information documents for this campaign only — the AI agent uses them to advise customers on this campaign's calls. Separate from the system Knowledge documents; each campaign has its own set. Max 10 documents, 300,000 characters total per campaign. Default language is English, distinguished by phone prefix (+1 English, +84 Vietnamese, …); target customers speak English; Vietnamese is only for the owner's testing (+84, or speaking Vietnamese) — documents are facts only and never decide the reply language.",
    "outboundDocsCampaignLabel": "Documents for",
    "outboundDocsNewCampaign": "New campaign (not saved yet) — {n} doc(s)",
    "outboundDocsStagedNote": "These documents will be attached when you save the campaign in Campaign setup.",
    "outboundDocsEmpty": "No documents yet. Upload a file or paste text below — the agent will use it to advise customers on this campaign's calls.",
    "outboundDocsUploadLabel": "Upload document (.md, .txt only — max 512 KB)",
    "outboundDocsBadType": "Only .md and .txt files can be uploaded.",
    "outboundVoice": "AI agent voice",
    "outboundLanguage": "Advising language",
    "outboundLanguageCsv": "Per CSV contact",
    "outboundOneRunning": "Only one campaign can run at a time",
    "outboundLegendAdvised": "Advised",
    "outboundLegendNoAnswer": "No answer",
    "outboundLegendWrong": "Wrong number / failed",
    "outboundLegendLive": "Calling",
    "outboundLegendQueued": "Queued",
    "outboundCallSummaryBtn": "Call summary → WhatsApp",
    "outboundSummarySent": "Call summary sent to WhatsApp.",
    "outboundSummaryNoWhatsApp": "No linked WhatsApp — summary shown only.",
    "outboundSummaryStopped": "WhatsApp sending stopped after 3 consecutive failures — summary shown only.",
    "outboundProgress": "Called {done}/{total} · {pct}%",
    "outboundProgressDone": "Completed",
    "outboundResults": "Results",
    "outboundOutcomeClosed": "Closed",
    "outboundOutcomeNeedsAdvice": "Needs advice",
    "outboundOutcomeRefused": "Refused",
    "outboundOutcomeNoAnswer": "No answer",
    "outboundOutcomeWrong": "Wrong number",
    "outboundOutcomeVoicemail": "Voicemail",
    "outboundOutcomePending": "Not called yet",
    "outboundOutcomeOther": "Other",
    "outboundOutcomeAll": "All",
    "outboundEditing": "Editing {name} — change settings, upload a new CSV to replace contacts, then Save.",
    "outboundVoiceNote": "Voice the AI agent uses to advise customers in this campaign.",
    "outboundVoiceDefault": "Account default voice",
    "outboundDocsPasteName": "Document name",
    "outboundDocsPasteNamePh": "e.g. Price list & promotions",
    "outboundDocsPasteText": "Document text",
    "outboundDocsPasteTextPh": "Paste the information the agent should use to advise customers…",
    "outboundDocsAdd": "Add document",
    "outboundDocsDelete": "Delete document",
    "outboundDocsView": "View document",
    "outboundDocsViewAll": "View documents",
    "outboundRuleView": "View rule file",
    "outboundDocsLoading": "Loading document…",
    "outboundDocsChars": "{n} characters",
    "outboundDocsCount": "{n} doc(s)",
    "outboundDocsAdded": "Document added.",
    "outboundDocsDeleted": "Document deleted.",
    "outboundDocsNeedNameText": "Enter a document name and text first.",
    "outboundDocsTooLarge": "Document file is larger than 512 KB.",
    "outboundDocsLimit": "Document limit reached: max 10 documents, 100,000 characters each, 300,000 total per campaign.",
    "outboundCampaignName": "Campaign name",
    "outboundCampaignNamePh": "Appointment reminders",
    "outboundCallerNumber": "Caller number (owned)",
    "outboundFromLoading": "Loading purchased numbers…",
    "outboundFromEmpty": "No purchased numbers found. Buy a number in Phone setup first.",
    "outboundFromAdmin": "Admin number",
    "outboundFromUser": "User number",
    "outboundFromDefault": "default",
    "outboundDefaultPurpose": "Default purpose",
    "outboundDefaultPurposePh": "confirm tomorrow's appointment",
    "outboundDefaultTimezone": "Called numbers' timezone",
    "outboundTimezoneNote": "Timezone of the country / numbers you are calling — not your timezone. The AI agent calls the list within the calling window in this timezone. A timezone in a CSV row overrides it for that contact.",
    "outboundConcurrency": "Concurrency (1–3)",
    "outboundMaxAttempts": "Max attempts (1–3)",
    "outboundDelayMin": "Gap between calls — min (seconds)",
    "outboundDelayMax": "Gap between calls — max (seconds, random)",
    "outboundDailyLimit": "Max conversations per day",
    "outboundDialsToday": "{dials}/{limit} conversations today",
    "outboundDailyLimitReached": "daily limit reached — resumes next day",
    "outboundWindowStart": "Calling window start",
    "outboundWindowEnd": "Calling window end",
    "outboundCsvFile": "CSV file (max 512 KB / 500 contacts)",
    "outboundCurrentFileNote": "previously uploaded file, choose a new file to replace it",
    "outboundContactsWord": "contacts",
    "outboundSampleCsv": "Download sample CSV",
    "outboundPreviewCsv": "Preview CSV",
    "outboundSaveCampaign": "Save campaign (no calls yet)",
    "outboundNeedCsv": "Choose a CSV file and press Preview CSV before saving.",
    "outboundRefresh": "Refresh",
    "outboundConsent": "I confirm every contact has valid consent or another legitimate basis for this call, and opted-out numbers are excluded.",
    "outboundCampaignsHeading": "Campaigns",
    "outboundLoadingCampaigns": "Loading campaigns…",
    "outboundCallsHeading": "Outbound calls & transcript",
    "outboundCallsNote": "Called numbers from the selected campaign. Pick a number to read its live transcript; it refreshes while the campaign runs.",
    "outboundCallsCampaign": "Campaign",
    "outboundNoCalledNumbers": "No called numbers yet.",
    "outboundLoadMore": "Load more",
    "outboundAttemptsMeta": "{attempts} attempt(s)",
    "outboundSearchCampaignsPh": "Search campaigns by name, status or caller number…",
    "outboundEdit": "Edit",
    "outboundTestCall": "Test call",
    "outboundTestPhone": "Phone number to test (with country code)",
    "outboundTestNote": "The AI agent calls this number and advises exactly like the campaign. Charged 20 credits/minute like a real call.",
    "outboundTestCallBtn": "Call test now",
    "outboundTestCalling": "Calling test…",
    "outboundTestStarted": "Test call started to",
    "outboundSaveEdit": "Save changes",
    "outboundUpdated": "Campaign updated.",
    "outboundNoSearchResults": "No campaigns match your search.",
    "outboundPageInfo": "Page {page}/{pages} · {total} campaign(s)",
    "outboundNoCampaignSelected": "No campaign selected.",
    "outboundNoTranscriptSelected": "No outbound transcript selected.",
    "outboundPreviewSummary": "Preview: {valid} valid / {total} rows · {errors} error(s) · {duplicates} duplicate(s). Estimated cost if every call lasts 2 minutes: {cost} (about {perMinute}/minute total) · {credits} credits at 20 credits/minute. No calls have been made.",
    "outboundColRow": "Row",
    "outboundColName": "Name",
    "outboundColPhone": "Phone",
    "outboundColLanguage": "Language",
    "outboundColConsent": "Consent",
    "outboundColTimezone": "Timezone",
    "outboundColPurposeNotes": "Purpose / notes",
    "outboundColProblem": "Problem",
    "outboundColStatus": "Status",
    "outboundColDuration": "Duration",
    "outboundColAttempts": "Attempts",
    "outboundColResult": "Result",
    "outboundColPurposeError": "Purpose / error",
    "outboundColActions": "Actions",
    "outboundAgentDefault": "(agent default)",
    "outboundConsentBlank": "blank — confirm before Start",
    "outboundYes": "yes",
    "outboundNo": "no",
    "outboundInferredDefault": "(campaign timezone)",
    "outboundSelectContact": "Select a called number on the left to view its live transcript.",
    "outboundTranscriptHead": "{name} · {phone} · {status} · {seconds}s · attempts {attempts}",
    "outboundAnsweredBy": "answeredBy {value}",
    "outboundNoTranscriptYet": "No transcript yet for this call.",
    "outboundSpeakerAgent": "AI agent",
    "outboundSpeakerContact": "Contact",
    "outboundNoCampaigns": "No outbound campaigns yet. Upload and save a CSV to create one.",
    "outboundCampaignMeta": "{status} · {total} contacts · from {from} · concurrency {concurrency} · max attempts {attempts} · {window} ({timezone}) recipient time · {counts} · est. 2 min/contact {cost} · {credits} credits at 20 credits/minute",
    "outboundViewCalls": "View calls",
    "outboundStart": "Start",
    "outboundResumeStart": "Resume / Start",
    "outboundPause": "Pause",
    "outboundStop": "Stop",
    "outboundExportCsv": "Export CSV",
    "outboundDelete": "Delete",
    "outboundCancel": "Cancel",
    "outboundCanceled": "Canceled. No change was made.",
    "outboundTranscriptBtn": "Transcript",
    "outboundOptOut": "Opt out",
    "outboundConfirmOptOutMsg": "Add {phone} to the suppression/opt-out list?",
    "outboundConfirmOptOut": "Confirm opt out",
    "outboundConfirmStartMsg": "Start real AI outbound calls for “{name}”? Estimated cost at 2 minutes/contact: {cost} and {credits} credits at 20 credits/minute (admin included). Busy/no-answer calls are free; Twilio balance will also be charged.",
    "outboundConfirmStart": "Confirm start calls",
    "outboundConfirmStopMsg": "Stop campaign “{name}”? Queued calls will be canceled and active calls will be ended.",
    "outboundConfirmDeleteMsg": "Delete campaign “{name}” and its transcripts?",
    "outboundConfirmStop": "Confirm stop",
    "outboundConfirmDelete": "Confirm delete",
    "outboundRequestFailed": "Request failed ({status}).",
    "outboundAdminOnly": "Admin only. This Call tab is not available for this account.",
    "outboundLoading": "Loading outbound campaigns…",
    "outboundLoaded": "Loaded {n} campaign(s).",
    "outboundSuppressed": "{phone} added to the suppression/opt-out list.",
    "outboundExported": "Exported results CSV for spreadsheet use.",
    "outboundConsentRequired": "Tick the consent / legitimate-contact confirmation before Start.",
    "outboundStarted": "Campaign started. It keeps running on Cloudflare even if you close this page.",
    "outboundActionDone": "Campaign {action} completed.",
    "outboundVerbPause": "pause",
    "outboundVerbStop": "stop",
    "outboundVerbDelete": "delete",
    "outboundFileTooLarge": "CSV file is larger than 512 KB.",
    "outboundLoadedFile": "Loaded {name}.",
    "outboundChooseCsv": "Choose a CSV file first.",
    "outboundPreviewReady": "Preview ready. Review valid rows and errors before saving.",
    "outboundSaved": "Campaign saved.",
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
    "ownedTabAdmin": "Admin numbers",
    "ownedTabUser": "User numbers",
    "ownedUserHotlineNote": "User-purchased — cannot be set as the RoamReady hotline.",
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
    "messagesRetention": "Messages are automatically deleted after 30 days.",
    "messagesRetention": "Tin nhắn tự động bị xóa sau 30 ngày.",
    "allMessagesEmpty": "No messages yet. Incoming SMS and WhatsApp messages will appear here.",
    "smsDelete": "Delete SMS",
    "waExportContacts": "Export WhatsApp contacts",
    "waExportDone": "Exported {count} WhatsApp contacts (name, number, country) to CSV.",
    "waExportEmpty": "No WhatsApp customers yet — contacts appear after someone messages your WhatsApp number.",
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
    "saving": "Saving…",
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
    "deleteNumber": "Delete",
    "copyNumber": "Copy",
    "documentsConsultNote": "Your AI agent consults customers from these documents only — add your price list, services, policies and FAQs here. Anything not in Documents, the agent will not invent; it offers a staff callback instead.",
    "copied": "Copied",
    "intentBuy": "Wants to buy",
    "intentConsult": "Needs advice",
    "intentStaff": "Wants staff",
    "intentBooking": "Booking",
    "intentComplaint": "Complaint",
    "autoRenewToggle": "Auto-renew",
    "directAppToggle": "Direct app (Android)",
    "directAppOnHint": "On — calls to this number ring your Android app, you talk directly (no AI).",
    "directAppOffHint": "Off — the AI agent answers calls to this number.",
    "directWebTab": "Direct app",
    "directWebIntro": "Talk from this browser to an Android app. Type the purchased number with Direct app on (admin can type a user number for support), allow the microphone, then call — the app rings like a normal phone call. 5 credits/minute, charged only when the app answers.",
    "directWebNumber": "Direct app number (type it)",
    "directWebLoading": "Loading your numbers…",
    "directWebCall": "Call app",
    "directWebMute": "Mute",
    "directWebUnmute": "Unmute",
    "directWebHangup": "Hang up",
    "directWebRefresh": "Refresh",
    "directWebHint": "Keep the Android app signed in with Direct app on for this number. If it does not ring, open the app once and set its battery use to Unrestricted.",
    "directWebNoNumber": "No number has Direct app on yet. Turn it on in Phone setup > Purchased numbers (or in the Android app), then refresh here.",
    "directWebReady": "Ready — {number} will ring your Android app.",
    "directWebCalling": "Calling your app… allow the microphone if asked.",
    "directWebRinging": "Ringing your Android app…",
    "directWebConnected": "Connected — talking to your app.",
    "directWebEnded": "Call ended.",
    "directWebNoAnswer": "The app did not answer. Open the app, check Direct app is on, then try again.",
    "directWebMicBlocked": "Microphone blocked. Allow microphone access for this site in the browser, then try again.",
    "directWebError": "Could not start the call. Refresh and try again.",
    "directWebErrorCode": "Could not start the call (error {code}). Refresh and try again.",
    "directWebSignIn": "Sign in with the account that owns the Direct app number first.",
    "directWebEnter": "Type a purchased number, e.g. +17822976262.",
    "directWebChecking": "Checking {number}…",
    "directWebInvalid": "Enter the full international number, e.g. +17822976262.",
    "directWebNotFound": "{number} is not a RoamReady purchased number.",
    "directWebExcluded": "This RoamReady line cannot ring the app.",
    "directWebOffMine": "Direct app is off for {number}. Turn it on here, then call.",
    "directWebOffOther": "Direct app is off for {number}. The owner must turn it on in the Android app or Purchased numbers first.",
    "directWebNotYours": "That number belongs to another account. Sign in with its owner account to call its app.",
    "directWebCredits": "Not enough credits. Top up, then call (5 credits/minute when the app answers).",
    "directWebNotActivated": "This line is not activated for direct app calling yet.",
    "directWebEnable": "Turn on Direct app",
    "directWebEnabling": "Turning on Direct app for {number}…",
    "directWebEnabled": "Direct app is on for {number}. Ready to call.",
    "directWebReceiveReady": "Ready to receive calls from the Android app — keep this tab open. App calling +17473468686 (admin) or your own purchased number rings here.",
    "directWebReceiveRegistering": "Registering this browser to receive app calls…",
    "directWebReceiveOff": "This browser is not registered to receive app calls yet. Refresh this tab to register.",
    "directWebIncoming": "Incoming call from {number} (Android app)",
    "directWebAnswer": "Answer",
    "directWebReject": "Reject",
    "directWebMissed": "Missed call from the Android app.",
    "directWebCheckTimeout": "Checking {number} timed out. Press Refresh to check again.",
    "autoRenewOnHint": "On — credits are charged each month to keep this number.",
    "autoRenewOffHint": "Off — this number will be deleted on {date}, the end of its paid month.",
    "confirmDeleteNumber": "Delete {number} permanently? Twilio stops the monthly fee from the next cycle, there is no refund for this month, and the number cannot be recovered.",
    "numberDeleted": "Deleted {number}.",
    "findBuyNumber": "Find & buy a Twilio number",
    "creditsRequiredForSearch": "Top up credits before searching for a phone number. Your current balance is {balance} credits.",
    "creditsReadyForSearch": "Your balance is {balance} credits. You can search now; credits are deducted only when you buy a number.",
    "topUpCredits": "Top up credits",
    "waPopupNote": "Show the Romy WhatsApp popup button at the bottom-right of the dashboard for signed-in users.",
    "waPopupToggle": "WhatsApp chat popup",
    "waPopupOn": "Popup is on — signed-in users see the logo button.",
    "waPopupOff": "Popup is off — the logo button is hidden for everyone.",
    "tabCall": "Call",
    "save": "Save",
    "callButtonTitle": "Homepage call button",
    "callButtonNote": "Show a phone call button on the homepage, above the chat popup icon. Visitors tap it to call this number.",
    "callButtonToggle": "Show call button",
    "callButtonNumber": "Phone number",
    "callButtonSaved": "Saved — the homepage call button is updated.",
    "callButtonInvalid": "Enter a valid international number, e.g. +17473468686.",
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
    "romyCallSummaryOn": "Call summaries: ON — inbound and outbound summaries sent to this WhatsApp after each call ends.",
    "romyCallSummaryOff": "Call summaries: OFF — inbound and outbound summaries are paused.",
    "romyCallSummaryPending": "{n} summary message(s) waiting for the WhatsApp 24h window/template.",
    "romyCallSummaryStopped": "Call summaries: STOPPED after 3 consecutive WhatsApp delivery failures. Message RoamReady on WhatsApp or turn summaries back on to resume.",
    "romyCallSummaryTurnOff": "Turn off call summaries",
    "romyCallSummaryTurnOn": "Turn on call summaries",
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
    "maxDuration": "Max call seconds (60–1800)",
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
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "{n} day(s) remaining",
    "monthsDaysRemaining": "{months} month(s) {days} day(s) remaining",
    "paidThroughExpired": "expired",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
    "confirmBuyAdmin": "Buy {number}? Admin: no credits deducted — Twilio balance only (${price}/month).",
    "buyTermsNote": "By buying/renting this number you accept the {terms}. RoamReady may revoke the number without prior notice if the terms are violated. No refund if revoked for breach.",
    "buyTermsLink": "Terms",
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "{n} day(s) remaining",
    "monthsDaysRemaining": "{months} month(s) {days} day(s) remaining",
    "paidThroughExpired": "expired",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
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
    "billingSearchPh": "Tìm hoạt động (số, call, sms, nạp…)",
    "verifyTitle": "Xác minh danh tính",
    "verifyIntro": "Xác minh danh tính (giấy tờ + selfie qua Didit) để mở mua số ở nước yêu cầu hồ sơ và nâng giới hạn.",
    "verifyStart": "Xác minh danh tính",
    "verifyApproved": "Đã xác minh ✓",
    "verifyPending": "Đang xác minh…",
    "verifyDeclined": "Xác minh bị từ chối — thử lại.",
    "verifyNotConfigured": "Đang thiết lập xác minh.",
    "billingBuy": "Nạp",
    "billingSandbox": "Chế độ sandbox: chỉ thanh toán thử, không trừ tiền thật.",
    "autoTopUpTitle": "Tự động nạp",
    "autoTopUpIntro": "Tự trừ thẻ đã lưu khi số dư xuống ngưỡng bạn chọn. Tắt bất cứ lúc nào.",
    "autoTopUpEnable": "Bật tự động nạp",
    "autoTopUpThreshold": "Khi số dư bằng hoặc dưới (credits)",
    "autoTopUpPack": "Nạp gói",
    "autoTopUpSave": "Lưu tự động nạp",
    "autoTopUpSaved": "Đã lưu tự động nạp.",
    "autoTopUpNoCard": "Hãy nạp tay bằng thẻ một lần qua Creem để lưu thẻ, rồi mới bật tự động nạp.",
    "autoTopUpComingSoon": "Sắp ra mắt",
    "autoTopUpComingSoonNote": "Sắp ra mắt — tự động nạp bằng thẻ đã lưu chưa dùng được. Anh/chị nạp tay ở tab Nạp credits giúp em; bên em sẽ bật ngay khi nhà cung cấp thanh toán mở tính năng.",
    "customTopUpLabel": "Hoặc nhập số tiền tùy chọn (USD, $5-$500)",
    "customTopUpBtn": "Nạp số tiền tùy chọn",
    "billingPortalBtn": "Lưu / cập nhật thẻ",
    "billingOverview": "Tổng quan",
    "billingTopUp": "Nạp credit",
    "tabPayment": "Thanh toán",
    "paymentTitle": "Phương thức thanh toán",
    "paymentNote": "Tích chọn phương thức thanh toán để hiển thị khi nạp credit. Thay đổi tự lưu.",
    "paymentConfigured": "Đã cấu hình",
    "paymentNotConfigured": "Chưa cấu hình",
    "paymentSaved": "Đã lưu.",
    "paymentMethod": "Phương thức thanh toán",
    "paymentCreemSetup": "Cài đặt Creem: dán CREEM_API_KEY và CREEM_WEBHOOK_SECRET vào secrets của Cloudflare Worker \"roamready\", rồi đăng ký webhook URL https://roamready.cv/api/creem/webhook trong Creem Developers > Webhooks (sự kiện checkout.completed).",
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
    "tabMaintenance": "Bảo trì",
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
    "emailTabLeads": "Khách để lại email",
    "emailTabSender": "Gửi email",
    "emailTabReports": "Báo cáo",
    "reportsTitle": "Báo cáo chiến dịch",
    "reportsEmpty": "Chưa có chiến dịch nào. Gửi từ tab Sender, kết quả sẽ hiện tại đây.",
    "reportsLoading": "Đang tải báo cáo…",
    "reportsSummary": "{n} chiến dịch · đã gửi {sent} · đã giao {delivered} · tỉ lệ mở {rate}% · {suppressed} địa chỉ bị loại",
    "reportsLine": "{recipients} người nhận · đã gửi {sent} · đã giao {delivered} · đã mở {opened} ({openRate}%) · đã bấm {clicked} ({clickRate}%) · bounce {bounced} · spam {spam} · lỗi {failed}",
    "reportsTest": "Gửi thử",
    "reportsNote": "Mở/bấm được RoamReady theo dõi (pixel + chuyển hướng link) cùng trạng thái giao của Twilio. Apple Mail có thể làm tỉ lệ mở cao hơn thực tế.",
    "reportsPrev": "Trước",
    "reportsNext": "Tiếp",
    "reportsPage": "Trang {page}/{pages} · {total} chiến dịch",
    "reportsCopy": "Sao chép webhook",
    "reportsCopied": "Đã sao chép URL webhook.",
    "senderSuppressedSkipped": " Đã bỏ qua {n} địa chỉ bị loại (bounce/spam).",
    "senderBatch": "Mỗi đợt", "senderDelay": "Giãn cách (giây)",
    "senderDaily": "Giới hạn/ngày", "senderSchedule": "Tự gửi lúc",
    "senderAuto": "Tự gửi + gửi tiếp ngày mai",
    "senderQuota": "Hôm nay đã gửi {sent}/{limit} · còn {remaining}",
    "senderScheduled": "Đã hẹn gửi lúc {when}. Hệ thống tự gửi; hủy trong Báo cáo.",
    "senderNeedSchedule": "Hãy chọn thời gian trong tương lai để tự gửi.",
    "reportsCancel": "Hủy",
    "reportsStatus": "Trạng thái: {status}",
    "reportsDailyLimit": "Đã đạt giới hạn ngày — còn {n} email, tự gửi tiếp ngày mai ({when} giờ VN).",
    "reportsAutoOn": "Tự gửi tiếp ngày mai: BẬT",
    "reportsAutoOff": "Tự gửi tiếp ngày mai: TẮT — còn {n} email sẽ không gửi cho đến khi anh bật lại.",
    "reportsSendTomorrow": "Gửi phần còn lại ngày mai",
    "reportsUnschedule": "Ngừng gửi ngày mai",
    "reportsSendNow": "Gửi phần còn lại ngay",
    "reportsQuotaGone": "Hôm nay đã đạt giới hạn ngày",
    "reportsTurnOff": "Tắt tự gửi tiếp",
    "reportsTurnOn": "Bật tự gửi tiếp",
    "metricRecipients": "Người nhận", "metricSent": "Đã gửi",
    "metricDelivered": "Đã giao", "metricOpened": "Đã mở",
    "metricClicked": "Đã bấm", "metricBounced": "Bounce",
    "metricSpam": "Spam", "metricFailed": "Lỗi",
    "metricPending": "Đang chờ",
    "metricUnopened": "Đã gửi, chưa mở",
    "metricTipRecipients": "Toàn bộ người nhận trong chiến dịch này. Bấm để xem danh sách email.",
    "metricTipSent": "Email đã chuyển cho nhà cung cấp gửi tính đến hiện tại. Bấm để xem đã gửi cho ai.",
    "metricTipDelivered": "Email đã vào hộp thư người nhận (đã gửi trừ bounce). Bấm để xem danh sách.",
    "metricTipOpened": "Số người nhận duy nhất đã mở email; % tính trên số đã giao. Bấm để xem ai đã mở.",
    "metricTipClicked": "Số người nhận duy nhất đã bấm link; % tính trên số đã giao. Bấm để xem ai đã bấm.",
    "metricTipBounced": "Email bị trả lại vì không giao được; các địa chỉ này bị loại khỏi lần gửi sau. Bấm để xem danh sách.",
    "metricTipSpam": "Người nhận đã báo email này là spam; bị loại khỏi lần gửi sau. Bấm để xem danh sách.",
    "metricTipFailed": "Email không gửi được (lỗi nhà cung cấp). Bấm để xem danh sách.",
    "metricTipPending": "Đang xếp hàng chờ — vượt giới hạn ngày hôm nay hoặc đã hẹn giờ. Bấm để xem ai đang chờ.",
    "metricTipUnopened": "Đã gửi nhưng chưa mở, chưa bấm link (đã loại bounce, spam, lỗi và đang chờ gửi). Bấm để xem danh sách và gửi lại.",
    "reportsResendUnopened": "Gửi lại cho người chưa mở",
    "reportsResendConfirm": "Gửi lại thư này tới {n} người chưa mở? Dùng email miễn phí Twilio trước, sau đó khoảng ${cost} ($0.0013/email). Phần vượt giới hạn hôm nay sẽ xếp hàng và tự gửi tiếp ngày mai.",
    "reportsResendConfirmAction": "Xác nhận gửi lại",
    "reportsResendSending": "Đang gửi lại…",
    "reportsResendDone": "Đã tạo chiến dịch gửi lại: đã gửi {sent}, đang chờ {queued}. Chiến dịch mới đã hiện trong Báo cáo.",
    "reportsResendSkipped": " Đã bỏ qua {n} địa chỉ bị chặn.",
    "reportsResendDeduped": "Lượt gửi lại này đã được tạo trước đó — không gửi trùng.",
    "reportsResendFailed": "Gửi lại thất bại. Email chưa gửi không bị tính tiền; kiểm tra rồi thử lại.",
    "reportsSendTomorrowTip": "Xếp phần còn lại để gửi ngày mai khi giới hạn ngày được đặt lại.",
    "reportsUnscheduleTip": "Tạm dừng phần còn lại; sẽ không gửi ngày mai cho đến khi anh bật lại.",
    "reportsSendNowTip": "Gửi phần còn lại ngay, trong giới hạn ngày hôm nay.",
    "reportsTurnOffTip": "Ngừng tự gửi tiếp ngày mai; phần còn lại chờ đến khi anh bật lại.",
    "reportsTurnOnTip": "Tự gửi phần còn lại ngày mai khi giới hạn ngày được đặt lại.",
    "reportsCancelTip": "Hủy chiến dịch này; email đang chờ sẽ không được gửi.",
    "reportsViewContent": "Xem nội dung thư đã gửi",
    "reportsViewContentTip": "Mở đúng tiêu đề và nội dung đã gửi trong chiến dịch này.",
    "reportsStar": "Gắn sao", "reportsUnstar": "Bỏ sao",
    "reportsFilterAll": "Tất cả", "reportsFilterStarred": "★ Đã gắn sao",
    "reportsSearch": "Tìm báo cáo chiến dịch…",
    "reportsSearchClear": "Xóa tìm kiếm",
    "reportsStarredEmpty": "Chưa có chiến dịch gắn sao. Bấm ☆ trên chiến dịch để gắn sao.",
    "reportsSearchEmpty": "Không có báo cáo chiến dịch nào khớp tìm kiếm.",
    "emailContentFrom": "Người gửi",
    "emailContentSubject": "Tiêu đề",
    "emailContentSentAt": "Thời gian gửi",
    "emailContentRecipients": "Người nhận",
    "emailContentCopy": "Copy nội dung",
    "emailContentCopied": "Đã copy nội dung.",
    "emailContentLoading": "Đang tải nội dung thư…",
    "emailContentFailed": "Không tải được nội dung thư. Anh thử lại nhé.",
    "emailContentNotStored": "Nội dung thư của chiến dịch cũ này chưa được lưu, nên chỉ còn tiêu đề. Các chiến dịch mới sẽ lưu đầy đủ nội dung.",
    "featureStateOn": "Đang BẬT", "featureStateOff": "Đang TẮT",
    "reportsPageAria": "Trang {page}",
    "reportsPopupSearch": "Tìm email hoặc tên…",
    "reportsPopupCopy": "Copy email",
    "reportsPopupCopied": "Đã copy email.",
    "reportsPopupEmpty": "Chưa có email ở trạng thái này.",
    "reportsPopupLoading": "Đang tải…",
    "reportsPopupClose": "Đóng",
    "reportsPopupCount": "{n} email",
    "reportsPendingCount": "còn {n} đang chờ",
    "statusScheduled": "Đã hẹn gửi", "statusQueued": "Đang xếp hàng",
    "statusSending": "Đang gửi", "statusSent": "Đã gửi",
    "statusPartial": "Gửi một phần", "statusFailed": "Thất bại",
    "statusCancelled": "Đã hủy",
    "emailLeadsSearchAria": "Tìm email khách",
    "reportsPaginationAria": "Phân trang báo cáo",
    "reportsWebhookAria": "URL webhook sự kiện email",
    "senderTitle": "Gửi email",
    "senderNote": "Gửi từ domain roamready.cv đã xác thực qua Twilio Email. Dùng email miễn phí trước, hết mới tính $0.0013/email. Mỗi thư tự động kèm link chat WhatsApp cố định (+1 930 200 6868).",
    "senderFromName": "Tên người gửi",
    "senderFromAddress": "Địa chỉ gửi (@roamready.cv)",
    "senderCsv": "Danh sách người nhận (CSV có cột email, cột tên tùy chọn)",
    "senderCsvPick": "Chạm để chọn file CSV",
    "senderPaste": "…hoặc dán email (mỗi dòng một email, dạng Tên <email> được)",
    "senderSubject": "Tiêu đề",
    "senderSubjectPlaceholder": "Xin chào từ RoamReady",
    "senderBody": "Nội dung",
    "senderBodyPlaceholder": "Chào {{name}}, …",
    "senderNameHint": "Dùng {{name}} sẽ tự thay bằng tên từng người nhận trong CSV.",
    "senderTestAddress": "Gửi thử tới",
    "senderSendTest": "Gửi thử",
    "senderSend": "Gửi email",
    "senderCounts": "{valid} hợp lệ · {invalid} không hợp lệ · đã bỏ {dup} trùng",
    "senderNoRecipients": "Hãy thêm người nhận từ file CSV hoặc dán email trước.",
    "senderNeedSubjectBody": "Hãy nhập tiêu đề và nội dung trước.",
    "senderConfirm": "Gửi tới {n} người nhận? Dùng email miễn phí Twilio trước, sau đó khoảng ${cost} ($0.0013/email).",
    "senderConfirmTitle": "Xác nhận gửi",
    "senderConfirmAction": "Xác nhận gửi",
    "senderCancel": "Hủy",
    "senderConfirmQuota": "Giới hạn ngày: hôm nay còn {remaining} (tối đa {limit}/ngày).",
    "senderConfirmLimitOnly": "Giới hạn ngày: tối đa {limit}/ngày.",
    "senderConfirmAutoOn": "Tự gửi đang BẬT: phần vượt giới hạn hôm nay sẽ tự gửi tiếp ngày mai.",
    "senderConfirmAutoOff": "Tự gửi đang TẮT: phần vượt giới hạn hôm nay sẽ tạm dừng — gửi tiếp trong Báo cáo.",
    "senderConfirmSchedule": "Đã hẹn gửi lúc {when}. Phần vượt giới hạn ngày đó sẽ tự gửi tiếp ngày mai.",
    "senderSending": "Đang gửi…",
    "senderSent": "Đã gửi {sent}/{total} người nhận.",
    "senderPartial": "Đã gửi {sent}, lỗi {failed} trên tổng {total}.",
    "senderFailed": "Gửi thất bại. Email chưa gửi không bị tính tiền; kiểm tra rồi thử lại.",
    "senderTestSent": "Đã gửi email thử tới {email}.",
    "senderFromDomain": "Địa chỉ gửi phải kết thúc bằng @roamready.cv.",
    "chatSetup": "Homepage chat setup _ Whatsapp 19302006868",
    "chatSetupNote": "Dạy chat popup trang chủ và WhatsApp tư vấn +1 930 200 6868 hiểu RoamReady: hồ sơ, quy tắc và tài liệu .md. Cả hai chỉ trả lời khách từ kiến thức này. Không áp dụng cho số WhatsApp cũ +1 747 346 8686 (người dùng đã liên kết và tóm tắt cuộc gọi).",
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
    "chatTabSetup": "Cài đặt",
    "chatTabWhatsapp6868": "Khách WhatsApp 6868",
    "wa6868Search": "Tìm tên hoặc số điện thoại…",
    "wa6868Loading": "Đang tải danh sách khách…",
    "wa6868Empty": "Chưa có khách nào chat WhatsApp 6868.",
    "wa6868NoMatch": "Không có khách nào khớp tìm kiếm.",
    "wa6868Select": "Chọn một khách ở cột trái để xem lịch sử chat.",
    "wa6868NoHistory": "Chưa có lịch sử chat lưu cho khách này.",
    "wa6868Total": "{n} khách",
    "wa6868Messages": "{n} tin nhắn",
    "wa6868Failed": "Không tải được danh sách khách WhatsApp. Bấm làm mới nhé.",
    "wa6868Today": "Hôm nay",
    "wa6868Yesterday": "Hôm qua",
    "wa6868Earlier": "Trước đó",
    "wa6868LoadOlder": "Tải tin nhắn cũ hơn",
    "wa6868ScrollOlder": "Cuộn lên để xem tin nhắn cũ hơn",
    "wa6868StartOfChat": "Bắt đầu cuộc trò chuyện",
    "wa6868NoToday": "Hôm nay chưa có tin nhắn.",
    "chatTestPlaceholder": "RoamReady làm gì?",
    "chatPasteFirst": "Hãy dán nội dung tài liệu trước.",
    "settingMenu": "Menu cài đặt",
    "usersSearch": "Tìm theo tên hoặc email…",
    "usersEmpty": "Không tìm thấy người dùng.",
    "usersTabAll": "Tất cả user",
    "kycEmpty": "Chưa có user nào xác minh KYC.",
    "kycVerifiedAt": "Đã xác minh KYC",
    "kycRequiredNote": "AI agent chưa hoạt động cho đến khi KYC được duyệt. Bấm KYC để xác minh.",
    "usePurchasedNumbers": "Dùng số đã mua",
    "usePurchasedNumbersOn": "Bật — gọi đến/gọi ra bằng số đã mua",
    "usePurchasedNumbersOff": "Tắt — chặn gọi đến/gọi ra",
    "usePurchasedNumbersAdmin": "Số admin luôn bật",
    "usePurchasedNumbersSaved": "Đã cập nhật quyền dùng số đã mua.",
    "usePurchasedNumbersFailed": "Không cập nhật được quyền dùng số đã mua. Thử lại nhé.",
    "numbersInactiveNote": "Số đã mua của bạn hiện chưa hoạt động cho cuộc gọi. Vui lòng liên hệ hỗ trợ.",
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
    "resetSendCode": "Gửi mã xác nhận qua email",
    "resetCodeLabel": "Mã xác nhận đã gửi vào email của anh",
    "resetCodeSent": "Đã gửi mã vào {email}. Nhập mã để xác nhận reset.",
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
    "outboundCallTab": "Gọi",
    "outboundCallTitle": "Gọi — agent AI gọi ra (chỉ admin)",
    "outboundCallTitleUsers": "Gọi — agent AI gọi ra",
    "outboundShowForUsers": "Hiển thị tab Gọi cho user",
    "outboundUsersOn": "Bật",
    "outboundUsersOff": "Tắt",
    "outboundUsersOnSaved": "Tab Gọi đã hiển thị cho user.",
    "outboundUsersOffSaved": "Tab Gọi đã ẩn khỏi user (chỉ admin).",
    "outboundCallIntro": "Tải lên file CSV, xem trước, lưu chiến dịch, xác nhận đồng ý rồi bấm Bắt đầu. Tải lên không bao giờ gọi cho ai. Chiến dịch chạy nền trên Cloudflare. Cuộc gọi ra được trả lời tốn 20 credit/phút (kể cả admin), trừ vào chủ chiến dịch; máy bận/không nghe máy thì miễn phí. Số dư Twilio cũng trả chi phí cuộc gọi thật.",
    "outboundRate": "Giá gọi ra: {rate} credit/phút · số dư: {balance} credit",
    "outboundSubSetup": "Thiết lập chiến dịch",
    "outboundSubCalls": "Cuộc gọi & nội dung",
    "outboundSubDocuments": "Tài liệu",
    "outboundSubSetupMain": "Chính",
    "outboundDocsNote": "Tài liệu thông tin chỉ cho chiến dịch này — agent AI dùng để tư vấn khách hàng trong các cuộc gọi của chiến dịch. Khác với tài liệu Knowledge của hệ thống; mỗi chiến dịch có bộ tài liệu riêng. Tối đa 10 tài liệu, tổng 300.000 ký tự mỗi chiến dịch. Mặc định agent nói tiếng Anh, phân biệt theo đầu số (+1 tiếng Anh, +84 tiếng Việt, …); khách mục tiêu nói tiếng Anh, tiếng Việt chỉ để chủ test (+84 hoặc tự nói tiếng Việt) — tài liệu chỉ là dữ kiện, không quyết định ngôn ngữ trả lời.",
    "outboundDocsCampaignLabel": "Tài liệu cho",
    "outboundDocsNewCampaign": "Chiến dịch mới (chưa lưu) — {n} tài liệu",
    "outboundDocsStagedNote": "Các tài liệu này sẽ được gắn vào khi anh lưu chiến dịch ở tab Thiết lập chiến dịch.",
    "outboundDocsEmpty": "Chưa có tài liệu nào. Tải file lên hoặc dán nội dung bên dưới — agent sẽ dùng để tư vấn khách hàng trong các cuộc gọi của chiến dịch này.",
    "outboundDocsUploadLabel": "Tải tài liệu lên (chỉ .md, .txt — tối đa 512 KB)",
    "outboundDocsBadType": "Chỉ được tải lên file .md và .txt.",
    "outboundVoice": "Giọng AI agent",
    "outboundLanguage": "Ngôn ngữ tư vấn",
    "outboundLanguageCsv": "Theo từng liên hệ trong CSV",
    "outboundOneRunning": "Chỉ chạy 1 campaign một lần",
    "outboundLegendAdvised": "Đã gọi + tư vấn",
    "outboundLegendNoAnswer": "Không nghe máy",
    "outboundLegendWrong": "Sai số / lỗi",
    "outboundLegendLive": "Đang gọi",
    "outboundLegendQueued": "Chờ gọi",
    "outboundCallSummaryBtn": "Call summary → WhatsApp",
    "outboundSummarySent": "Đã gửi Call summary về WhatsApp.",
    "outboundSummaryNoWhatsApp": "Chưa liên kết WhatsApp — chỉ hiện tóm tắt.",
    "outboundSummaryStopped": "Đã dừng gửi WhatsApp sau 3 lần lỗi liên tiếp — chỉ hiện tóm tắt.",
    "outboundProgress": "Đã gọi {done}/{total} · {pct}%",
    "outboundProgressDone": "Hoàn thành",
    "outboundResults": "Kết quả",
    "outboundOutcomeClosed": "Đã chốt",
    "outboundOutcomeNeedsAdvice": "Cần tư vấn",
    "outboundOutcomeRefused": "Từ chối",
    "outboundOutcomeNoAnswer": "Không nghe máy",
    "outboundOutcomeWrong": "Sai số",
    "outboundOutcomeVoicemail": "Hộp thư thoại",
    "outboundOutcomePending": "Chưa gọi",
    "outboundOutcomeOther": "Khác",
    "outboundOutcomeAll": "Tất cả",
    "outboundEditing": "Đang sửa {name} — chỉnh thông tin, tải CSV mới để thay danh sách, rồi bấm Lưu.",
    "outboundVoiceNote": "Giọng AI agent dùng để tư vấn khách hàng trong campaign này.",
    "outboundVoiceDefault": "Giọng mặc định của tài khoản",
    "outboundDocsPasteName": "Tên tài liệu",
    "outboundDocsPasteNamePh": "Ví dụ: Bảng giá & khuyến mãi",
    "outboundDocsPasteText": "Nội dung tài liệu",
    "outboundDocsPasteTextPh": "Dán thông tin agent dùng để tư vấn khách hàng…",
    "outboundDocsAdd": "Thêm tài liệu",
    "outboundDocsDelete": "Xóa tài liệu",
    "outboundDocsView": "Xem tài liệu",
    "outboundDocsViewAll": "Xem tài liệu",
    "outboundRuleView": "Xem file quy tắc",
    "outboundDocsLoading": "Đang tải tài liệu…",
    "outboundDocsChars": "{n} ký tự",
    "outboundDocsCount": "{n} tài liệu",
    "outboundDocsAdded": "Đã thêm tài liệu.",
    "outboundDocsDeleted": "Đã xóa tài liệu.",
    "outboundDocsNeedNameText": "Nhập tên và nội dung tài liệu trước đã.",
    "outboundDocsTooLarge": "File tài liệu lớn hơn 512 KB.",
    "outboundDocsLimit": "Đã chạm giới hạn tài liệu: tối đa 10 tài liệu, mỗi tài liệu 100.000 ký tự, tổng 300.000 ký tự mỗi chiến dịch.",
    "outboundCampaignName": "Tên chiến dịch",
    "outboundCampaignNamePh": "Nhắc lịch hẹn",
    "outboundCallerNumber": "Số gọi đi (đã sở hữu)",
    "outboundFromLoading": "Đang tải số đã mua…",
    "outboundFromEmpty": "Chưa tìm thấy số đã mua. Hãy mua số trong Cài đặt điện thoại trước.",
    "outboundFromAdmin": "Số của admin",
    "outboundFromUser": "Số của user",
    "outboundFromDefault": "mặc định",
    "outboundDefaultPurpose": "Mục đích mặc định",
    "outboundDefaultPurposePh": "xác nhận lịch hẹn ngày mai",
    "outboundDefaultTimezone": "Múi giờ của số cần gọi",
    "outboundTimezoneNote": "Múi giờ của quốc gia / số cần gọi — không phải múi giờ của anh. AI agent sẽ gọi list số trong khung giờ gọi theo múi giờ này. Dòng CSV có cột timezone riêng thì dòng đó ưu tiên múi giờ của dòng.",
    "outboundConcurrency": "Gọi đồng thời (1–3)",
    "outboundMaxAttempts": "Số lần thử tối đa (1–3)",
    "outboundDelayMin": "Khoảng cách gọi 2 số — tối thiểu (giây)",
    "outboundDelayMax": "Khoảng cách gọi 2 số — tối đa (giây, ngẫu nhiên)",
    "outboundDailyLimit": "Tối đa cuộc trò chuyện/ngày",
    "outboundDialsToday": "đã trò chuyện {dials}/{limit} hôm nay",
    "outboundDailyLimitReached": "đã chạm giới hạn ngày — mai gọi tiếp",
    "outboundWindowStart": "Giờ bắt đầu gọi",
    "outboundWindowEnd": "Giờ kết thúc gọi",
    "outboundCsvFile": "File CSV (tối đa 512 KB / 500 liên hệ)",
    "outboundCurrentFileNote": "file đã upload trước đó, chọn file mới để thay thế",
    "outboundContactsWord": "liên hệ",
    "outboundSampleCsv": "Tải CSV mẫu",
    "outboundPreviewCsv": "Xem trước CSV",
    "outboundSaveCampaign": "Lưu chiến dịch (chưa gọi)",
    "outboundNeedCsv": "Hãy chọn file CSV rồi bấm Preview CSV trước khi lưu.",
    "outboundRefresh": "Làm mới",
    "outboundConsent": "Tôi xác nhận mọi liên hệ đều có sự đồng ý hợp lệ hoặc căn cứ hợp pháp khác cho cuộc gọi này, và các số đã từ chối nhận cuộc gọi đã bị loại trừ.",
    "outboundCampaignsHeading": "Chiến dịch",
    "outboundLoadingCampaigns": "Đang tải chiến dịch…",
    "outboundCallsHeading": "Cuộc gọi ra & nội dung cuộc gọi",
    "outboundCallsNote": "Danh sách số đã gọi của campaign đang chọn. Chọn một số để xem Live transcript; nội dung tự cập nhật khi campaign đang chạy.",
    "outboundCallsCampaign": "Chiến dịch",
    "outboundNoCalledNumbers": "Chưa có số nào được gọi.",
    "outboundLoadMore": "Tải thêm",
    "outboundAttemptsMeta": "{attempts} lần thử",
    "outboundSearchCampaignsPh": "Tìm chiến dịch theo tên, trạng thái hoặc số gọi đi…",
    "outboundEdit": "Sửa",
    "outboundTestCall": "Gọi thử",
    "outboundTestPhone": "Số điện thoại để gọi thử (có mã quốc gia)",
    "outboundTestNote": "AI agent sẽ gọi số này và tư vấn đúng như chiến dịch. Tính 20 credits/phút như cuộc gọi thật.",
    "outboundTestCallBtn": "Gọi thử ngay",
    "outboundTestCalling": "Đang gọi thử…",
    "outboundTestStarted": "Đã bắt đầu gọi thử tới",
    "outboundSaveEdit": "Lưu thay đổi",
    "outboundUpdated": "Đã cập nhật chiến dịch.",
    "outboundNoSearchResults": "Không có chiến dịch nào khớp tìm kiếm.",
    "outboundPageInfo": "Trang {page}/{pages} · {total} chiến dịch",
    "outboundNoCampaignSelected": "Chưa chọn chiến dịch.",
    "outboundNoTranscriptSelected": "Chưa chọn nội dung cuộc gọi ra.",
    "outboundPreviewSummary": "Xem trước: {valid} hợp lệ / {total} dòng · {errors} lỗi · {duplicates} dòng trùng. Chi phí ước tính nếu mỗi cuộc gọi kéo dài 2 phút: {cost} (khoảng {perMinute}/phút tổng) · {credits} credit với giá 20 credit/phút. Chưa có cuộc gọi nào được thực hiện.",
    "outboundColRow": "Dòng",
    "outboundColName": "Tên",
    "outboundColPhone": "Số điện thoại",
    "outboundColLanguage": "Ngôn ngữ",
    "outboundColConsent": "Đồng ý",
    "outboundColTimezone": "Múi giờ",
    "outboundColPurposeNotes": "Mục đích / ghi chú",
    "outboundColProblem": "Vấn đề",
    "outboundColStatus": "Trạng thái",
    "outboundColDuration": "Thời lượng",
    "outboundColAttempts": "Lần thử",
    "outboundColResult": "Kết quả",
    "outboundColPurposeError": "Mục đích / lỗi",
    "outboundColActions": "Thao tác",
    "outboundAgentDefault": "(mặc định của agent)",
    "outboundConsentBlank": "để trống — xác nhận trước khi Bắt đầu",
    "outboundYes": "có",
    "outboundNo": "không",
    "outboundInferredDefault": "(múi giờ campaign)",
    "outboundSelectContact": "Chọn một số đã gọi ở cột trái để xem Live transcript.",
    "outboundTranscriptHead": "{name} · {phone} · {status} · {seconds}s · lần thử {attempts}",
    "outboundAnsweredBy": "người trả lời: {value}",
    "outboundNoTranscriptYet": "Chưa có nội dung cho cuộc gọi này.",
    "outboundSpeakerAgent": "Agent AI",
    "outboundSpeakerContact": "Liên hệ",
    "outboundNoCampaigns": "Chưa có chiến dịch gọi ra nào. Tải lên và lưu file CSV để tạo một chiến dịch.",
    "outboundCampaignMeta": "{status} · {total} liên hệ · từ {from} · gọi đồng thời {concurrency} · tối đa {attempts} lần thử · {window} ({timezone}) giờ người nhận · {counts} · ước tính 2 phút/liên hệ {cost} · {credits} credit với giá 20 credit/phút",
    "outboundViewCalls": "Xem cuộc gọi",
    "outboundStart": "Bắt đầu",
    "outboundResumeStart": "Tiếp tục / Bắt đầu",
    "outboundPause": "Tạm dừng",
    "outboundStop": "Dừng",
    "outboundExportCsv": "Xuất CSV",
    "outboundDelete": "Xóa",
    "outboundCancel": "Hủy",
    "outboundCanceled": "Đã hủy. Không có thay đổi nào.",
    "outboundTranscriptBtn": "Nội dung",
    "outboundOptOut": "Từ chối nhận",
    "outboundConfirmOptOutMsg": "Thêm {phone} vào danh sách chặn/từ chối nhận cuộc gọi?",
    "outboundConfirmOptOut": "Xác nhận từ chối",
    "outboundConfirmStartMsg": "Bắt đầu các cuộc gọi ra thật bằng AI cho “{name}”? Chi phí ước tính với 2 phút/liên hệ: {cost} và {credits} credit với giá 20 credit/phút (kể cả admin). Máy bận/không nghe máy thì miễn phí; số dư Twilio cũng sẽ bị trừ.",
    "outboundConfirmStart": "Xác nhận bắt đầu gọi",
    "outboundConfirmStopMsg": "Dừng chiến dịch “{name}”? Các cuộc gọi đang chờ sẽ bị hủy và cuộc gọi đang diễn ra sẽ bị kết thúc.",
    "outboundConfirmDeleteMsg": "Xóa chiến dịch “{name}” và nội dung các cuộc gọi của nó?",
    "outboundConfirmStop": "Xác nhận dừng",
    "outboundConfirmDelete": "Xác nhận xóa",
    "outboundRequestFailed": "Yêu cầu thất bại ({status}).",
    "outboundAdminOnly": "Chỉ admin. Tab Gọi này không khả dụng cho tài khoản này.",
    "outboundLoading": "Đang tải chiến dịch gọi ra…",
    "outboundLoaded": "Đã tải {n} chiến dịch.",
    "outboundSuppressed": "Đã thêm {phone} vào danh sách chặn/từ chối nhận cuộc gọi.",
    "outboundExported": "Đã xuất CSV kết quả để dùng trong bảng tính.",
    "outboundConsentRequired": "Hãy tick xác nhận đồng ý / liên hệ hợp pháp trước khi Bắt đầu.",
    "outboundStarted": "Chiến dịch đã bắt đầu. Nó vẫn chạy trên Cloudflare ngay cả khi anh đóng trang này.",
    "outboundActionDone": "Đã {action} chiến dịch.",
    "outboundVerbPause": "tạm dừng",
    "outboundVerbStop": "dừng",
    "outboundVerbDelete": "xóa",
    "outboundFileTooLarge": "File CSV lớn hơn 512 KB.",
    "outboundLoadedFile": "Đã tải {name}.",
    "outboundChooseCsv": "Hãy chọn file CSV trước.",
    "outboundPreviewReady": "Bản xem trước đã sẵn sàng. Kiểm tra các dòng hợp lệ và lỗi trước khi lưu.",
    "outboundSaved": "Đã lưu chiến dịch.",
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
    "ownedTabAdmin": "Số admin mua",
    "ownedTabUser": "Số user mua",
    "ownedUserHotlineNote": "Số user mua — không thể đặt làm hotline RoamReady.",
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
    "waExportContacts": "Xuất danh bạ WhatsApp",
    "waExportDone": "Đã xuất {count} khách WhatsApp (tên, số, quốc gia) ra CSV.",
    "waExportEmpty": "Chưa có khách WhatsApp nào — có người nhắn tới số WhatsApp thì danh bạ mới có.",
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
    "saving": "Đang lưu…",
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
    "deleteNumber": "Xóa số",
    "copyNumber": "Copy số",
    "documentsConsultNote": "AI agent chỉ tư vấn khách dựa trên các tài liệu này — hãy thêm bảng giá, dịch vụ, chính sách và câu hỏi thường gặp vào đây. Điều gì không có trong Documents, agent sẽ không bịa mà đề nghị nhân viên gọi lại.",
    "copied": "Đã copy",
    "intentBuy": "Muốn mua hàng",
    "intentConsult": "Cần tư vấn",
    "intentStaff": "Gặp nhân viên",
    "intentBooking": "Đặt lịch/hẹn",
    "intentComplaint": "Khiếu nại",
    "autoRenewToggle": "Tự gia hạn",
    "directAppToggle": "Direct app (Android)",
    "directAppOnHint": "Đang bật — cuộc gọi tới số này đổ chuông app Android, anh/chị nghe trực tiếp (không AI).",
    "directAppOffHint": "Đang tắt — AI agent nghe cuộc gọi tới số này.",
    "directWebTab": "Direct app",
    "directWebIntro": "Nói chuyện từ trình duyệt này với app Android. Nhập số đã mua đang bật Direct app (admin nhập được số của user để hỗ trợ), cho phép micro rồi bấm gọi — app đổ chuông như cuộc gọi thường. 5 credits/phút, chỉ trừ khi app nghe máy.",
    "directWebNumber": "Số Direct app (nhập số)",
    "directWebLoading": "Đang tải số của anh/chị…",
    "directWebCall": "Gọi app",
    "directWebMute": "Tắt mic",
    "directWebUnmute": "Bật mic",
    "directWebHangup": "Kết thúc",
    "directWebRefresh": "Làm mới",
    "directWebHint": "Giữ app Android đã đăng nhập và bật Direct app cho số này. Nếu không đổ chuông, mở app một lần và đặt pin của app là Không hạn chế (Unrestricted).",
    "directWebNoNumber": "Chưa có số nào bật Direct app. Bật trong Phone setup > Purchased numbers (hoặc trong app Android) rồi làm mới ở đây.",
    "directWebReady": "Sẵn sàng — gọi {number} sẽ đổ chuông app Android.",
    "directWebCalling": "Đang gọi app… cho phép micro nếu trình duyệt hỏi.",
    "directWebRinging": "Đang đổ chuông app Android…",
    "directWebConnected": "Đã kết nối — đang nói chuyện với app.",
    "directWebEnded": "Cuộc gọi đã kết thúc.",
    "directWebNoAnswer": "App không nghe máy. Mở app, kiểm tra Direct app đang bật rồi thử lại.",
    "directWebMicBlocked": "Micro bị chặn. Cho phép micro cho trang này trong trình duyệt rồi thử lại.",
    "directWebError": "Không bắt đầu được cuộc gọi. Làm mới rồi thử lại.",
    "directWebErrorCode": "Không bắt đầu được cuộc gọi (lỗi {code}). Làm mới rồi thử lại.",
    "directWebSignIn": "Đăng nhập bằng tài khoản sở hữu số Direct app trước.",
    "directWebEnter": "Nhập số đã mua, ví dụ +17822976262.",
    "directWebChecking": "Đang kiểm tra {number}…",
    "directWebInvalid": "Nhập số quốc tế đầy đủ, ví dụ +17822976262.",
    "directWebNotFound": "{number} không phải số đã mua trên RoamReady.",
    "directWebExcluded": "Số RoamReady này không đổ chuông app được.",
    "directWebOffMine": "Direct app đang tắt cho {number}. Bật ngay tại đây rồi gọi.",
    "directWebOffOther": "Direct app đang tắt cho {number}. Chủ số cần bật trong app Android hoặc Purchased numbers trước.",
    "directWebNotYours": "Số này thuộc tài khoản khác. Đăng nhập bằng tài khoản chủ số để gọi app của số đó.",
    "directWebCredits": "Không đủ credits. Nạp thêm rồi gọi (5 credits/phút khi app nghe máy).",
    "directWebNotActivated": "Số này chưa được kích hoạt gọi Direct app.",
    "directWebEnable": "Bật Direct app",
    "directWebEnabling": "Đang bật Direct app cho {number}…",
    "directWebEnabled": "Đã bật Direct app cho {number}. Sẵn sàng gọi.",
    "directWebReceiveReady": "Sẵn sàng nhận cuộc gọi từ app Android — giữ tab này mở. App gọi +17473468686 (admin) hoặc số đã mua của chính anh/chị sẽ đổ chuông tại đây.",
    "directWebReceiveRegistering": "Đang đăng ký trình duyệt này để nhận cuộc gọi từ app…",
    "directWebReceiveOff": "Trình duyệt này chưa đăng ký nhận cuộc gọi từ app. Bấm Làm mới để đăng ký.",
    "directWebIncoming": "Cuộc gọi đến từ {number} (app Android)",
    "directWebAnswer": "Nghe máy",
    "directWebReject": "Từ chối",
    "directWebMissed": "Cuộc gọi nhỡ từ app Android.",
    "directWebCheckTimeout": "Kiểm tra {number} quá lâu. Bấm Làm mới để kiểm tra lại.",
    "autoRenewOnHint": "Đang bật — mỗi tháng trừ credits để giữ số này.",
    "autoRenewOffHint": "Đang tắt — số này sẽ bị xóa vào {date}, hết tháng đã mua.",
    "confirmDeleteNumber": "Xóa vĩnh viễn số {number}? Twilio ngừng trừ phí tháng từ kỳ sau, không hoàn tiền tháng này và không lấy lại được số.",
    "numberDeleted": "Đã xóa số {number}.",
    "findBuyNumber": "Tìm & mua số Twilio",
    "creditsRequiredForSearch": "Bạn cần nạp credits trước khi tìm kiếm số điện thoại. Số dư hiện tại của bạn là {balance} credits.",
    "creditsReadyForSearch": "Số dư của bạn là {balance} credits. Bạn có thể tìm số ngay; credits chỉ bị trừ khi bạn mua số.",
    "topUpCredits": "Nạp credits",
    "waPopupNote": "Hiển thị nút popup chat WhatsApp của Romy ở góc phải dưới dashboard cho user đã đăng nhập.",
    "waPopupToggle": "Popup chat WhatsApp",
    "waPopupOn": "Popup đang bật — user đăng nhập sẽ thấy nút logo.",
    "waPopupOff": "Popup đang tắt — nút logo bị ẩn với mọi người.",
    "tabCall": "Gọi điện",
    "save": "Lưu",
    "callButtonTitle": "Nút gọi điện trang chủ",
    "callButtonNote": "Hiển thị nút gọi điện trên trang chủ, phía trên icon popup chat. Khách bấm vào để gọi số này.",
    "callButtonToggle": "Hiển thị nút gọi",
    "callButtonNumber": "Số điện thoại",
    "callButtonSaved": "Đã lưu — nút gọi trên trang chủ đã cập nhật.",
    "callButtonInvalid": "Nhập số quốc tế hợp lệ, ví dụ +17473468686.",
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
    "romyCallSummaryOn": "Tóm tắt cuộc gọi đến & đi: ĐANG BẬT — gửi về WhatsApp này sau mỗi cuộc gọi kết thúc.",
    "romyCallSummaryOff": "Tóm tắt cuộc gọi đến & đi: ĐANG TẮT.",
    "romyCallSummaryPending": "Có {n} bản tóm tắt đang chờ cửa sổ WhatsApp 24 giờ/template.",
    "romyCallSummaryStopped": "Tóm tắt cuộc gọi: ĐÃ DỪNG sau 3 lần gửi WhatsApp lỗi liên tiếp. Nhắn cho RoamReady trên WhatsApp hoặc bật lại tóm tắt để gửi tiếp.",
    "romyCallSummaryTurnOff": "Tắt tóm tắt cuộc gọi",
    "romyCallSummaryTurnOn": "Bật tóm tắt cuộc gọi",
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
    "maxDuration": "Thời lượng tối đa mỗi cuộc, giây (60–1800)",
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
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "Còn {n} ngày",
    "monthsDaysRemaining": "Còn {months} tháng {days} ngày",
    "paidThroughExpired": "đã hết hạn",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
    "confirmBuyAdmin": "Mua {number}? Admin: không trừ credits — chỉ trừ số dư Twilio (${price}/tháng).",
    "buyTermsNote": "Mua/thuê số này đồng nghĩa anh chấp nhận {terms}. RoamReady có thể thu hồi số mà không cần báo trước nếu vi phạm điều khoản. Không hoàn tiền/credits khi thu hồi do vi phạm.",
    "buyTermsLink": "Điều khoản",
    "termLabel": "Thời hạn thuê",
    "termMonthsOption": "{n} tháng",
    "termYearOption": "12 tháng (1 năm)",
    "termTotal": "{monthly} credits/tháng × {months} = tổng {total} credits · đã trả đến {date}",
    "termTotalAdmin": "Admin: không trừ credits · thời hạn {months} tháng · đã trả đến {date}",
    "termTotalYear": "{monthly} credits/tháng × 12 = {list} credits · giảm giá năm: trả 10 tháng, tặng 2 tháng → tổng {total} credits (tiết kiệm {saved}) · đã trả đến {date}",
    "termTotalAdminYear": "Admin: không trừ credits · thời hạn 12 tháng (1 năm) · giảm giá năm: trả 10 tháng, tặng 2 tháng · {list} → {total} credits (tiết kiệm {saved}) · đã trả đến {date}",
    "termYearDiscountNote": "Giảm giá năm: trả 10 tháng, tặng 2 tháng",
    "paidThrough": "Đã trả đến",
    "monthsRemaining": "Còn {n} tháng",
    "daysRemaining": "Còn {n} ngày",
    "monthsDaysRemaining": "Còn {months} tháng {days} ngày",
    "paidThroughExpired": "đã hết hạn",
    "extendNumber": "Gia hạn thêm",
    "extendConfirm": "Gia hạn {number} thêm {months} tháng với {total} credits?",
    "extendedOk": "Đã gia hạn. Đã trả đến {date}.",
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
    "maxDuration": "Max call seconds (60–1800)",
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
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "残り{n}日",
    "monthsDaysRemaining": "残り{months}か月{days}日",
    "paidThroughExpired": "期限切れ",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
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
    "tabMaintenance": "メンテナンス",
    "settingMenu": "設定メニュー",
    "users": "ユーザー",
    "version": "バージョン",
    "your": "あなた",
    "system": "システム",
    "outboundCallTab": "発信",
    "outboundCallTitle": "発信 — アウトバウンドAIエージェント（管理者のみ）",
    "outboundCallTitleUsers": "発信 — アウトバウンドAIエージェント",
    "outboundShowForUsers": "ユーザーに発信タブを表示",
    "outboundUsersOn": "オン",
    "outboundUsersOff": "オフ",
    "outboundUsersOnSaved": "発信タブがユーザーに表示されます。",
    "outboundUsersOffSaved": "発信タブはユーザーに非表示です（管理者のみ）。",
    "outboundCallIntro": "CSVをアップロードし、プレビューしてキャンペーンを保存し、同意を確認してから「開始」を押してください。アップロードだけでは誰にも発信しません。キャンペーンはCloudflareでバックグラウンド実行されます。応答されたアウトバウンド通話は20クレジット/分（管理者含む）で、キャンペーン所有者に請求されます。話し中・無応答は無料です。Twilio残高から実際の通話料も支払われます。",
    "outboundRate": "アウトバウンド料金：{rate}クレジット/分 · 残高：{balance}クレジット",
    "outboundSubSetup": "キャンペーン設定",
    "outboundSubCalls": "通話と文字起こし",
    "outboundSubDocuments": "ドキュメント",
    "outboundSubSetupMain": "メイン",
    "outboundDocsNote": "このキャンペーン専用の情報ドキュメントです。AIエージェントがこのキャンペーンの通話でお客様に案内する際に使います。システムのナレッジドキュメントとは別で、キャンペーンごとに異なります。最大10件、合計300,000文字まで。",
    "outboundDocsCampaignLabel": "対象キャンペーン",
    "outboundDocsNewCampaign": "新規キャンペーン（未保存）— {n}件",
    "outboundDocsStagedNote": "これらのドキュメントは、キャンペーン設定でキャンペーンを保存すると添付されます。",
    "outboundDocsEmpty": "ドキュメントはまだありません。ファイルをアップロードするか、以下にテキストを貼り付けてください。エージェントがこのキャンペーンの通話で案内に使います。",
    "outboundDocsUploadLabel": "ドキュメントをアップロード（.md、.txt のみ — 最大512 KB）",
    "outboundDocsBadType": "アップロードできるのは .md と .txt のみです。",
    "outboundVoice": "AIエージェントの声",
    "outboundLanguage": "相談言語",
    "outboundLanguageCsv": "CSVの連絡先ごと",
    "outboundOneRunning": "同時に実行できるキャンペーンは1つだけです",
    "outboundLegendAdvised": "通話・相談済み",
    "outboundLegendNoAnswer": "応答なし",
    "outboundLegendWrong": "番号間違い／失敗",
    "outboundLegendLive": "発信中",
    "outboundLegendQueued": "待機中",
    "outboundCallSummaryBtn": "通話サマリー → WhatsApp",
    "outboundSummarySent": "通話サマリーをWhatsAppに送信しました。",
    "outboundSummaryNoWhatsApp": "WhatsApp未連携 — サマリー表示のみ。",
    "outboundSummaryStopped": "WhatsApp送信は3回連続失敗のため停止中 — サマリー表示のみ。",
    "outboundProgress": "発信済み {done}/{total} · {pct}%",
    "outboundProgressDone": "完了",
    "outboundResults": "結果",
    "outboundOutcomeClosed": "成約",
    "outboundOutcomeNeedsAdvice": "要相談",
    "outboundOutcomeRefused": "拒否",
    "outboundOutcomeNoAnswer": "応答なし",
    "outboundOutcomeWrong": "番号間違い",
    "outboundOutcomeVoicemail": "留守電",
    "outboundOutcomePending": "未発信",
    "outboundOutcomeOther": "その他",
    "outboundOutcomeAll": "すべて",
    "outboundEditing": "{name} を編集中 — 設定を変更し、新しいCSVで連絡先を置き換えて保存してください。",
    "outboundVoiceNote": "このキャンペーンでAIエージェントがお客様に案内する声です。",
    "outboundVoiceDefault": "アカウントのデフォルト音声",
    "outboundDocsPasteName": "ドキュメント名",
    "outboundDocsPasteNamePh": "例：料金表とキャンペーン",
    "outboundDocsPasteText": "ドキュメント本文",
    "outboundDocsPasteTextPh": "エージェントが案内に使う情報を貼り付けてください…",
    "outboundDocsAdd": "ドキュメントを追加",
    "outboundDocsDelete": "ドキュメントを削除",
    "outboundDocsView": "ドキュメントを表示",
    "outboundDocsViewAll": "ドキュメントを表示",
    "outboundRuleView": "ルールファイルを表示",
    "outboundDocsLoading": "ドキュメントを読み込み中…",
    "outboundDocsChars": "{n}文字",
    "outboundDocsCount": "{n}件",
    "outboundDocsAdded": "ドキュメントを追加しました。",
    "outboundDocsDeleted": "ドキュメントを削除しました。",
    "outboundDocsNeedNameText": "まずドキュメント名と本文を入力してください。",
    "outboundDocsTooLarge": "ドキュメントファイルが512 KBを超えています。",
    "outboundDocsLimit": "ドキュメント上限に達しました：最大10件、各100,000文字、キャンペーン合計300,000文字まで。",
    "outboundCampaignName": "キャンペーン名",
    "outboundCampaignNamePh": "予約リマインダー",
    "outboundCallerNumber": "発信番号（所有）",
    "outboundFromLoading": "購入済み番号を読み込み中…",
    "outboundFromEmpty": "購入済み番号がありません。先に電話設定で番号を購入してください。",
    "outboundFromAdmin": "管理者番号",
    "outboundFromUser": "ユーザー番号",
    "outboundFromDefault": "デフォルト",
    "outboundDefaultPurpose": "デフォルトの目的",
    "outboundDefaultPurposePh": "明日の予約を確認する",
    "outboundDefaultTimezone": "発信先番号のタイムゾーン",
    "outboundTimezoneNote": "発信先の国・番号のタイムゾーンです（あなたのタイムゾーンではありません）。AIエージェントはこのタイムゾーンの発信時間帯にリストへ発信します。CSV行にタイムゾーンがある場合はその行が優先されます。",
    "outboundConcurrency": "同時発信数（1–3）",
    "outboundMaxAttempts": "最大試行回数（1–3）",
    "outboundDelayMin": "Gap between calls — min (seconds)",
    "outboundDelayMax": "Gap between calls — max (seconds, random)",
    "outboundDailyLimit": "Max conversations per day",
    "outboundDialsToday": "{dials}/{limit} conversations today",
    "outboundDailyLimitReached": "daily limit reached — resumes next day",
    "outboundWindowStart": "発信時間帯の開始",
    "outboundWindowEnd": "発信時間帯の終了",
    "outboundCsvFile": "CSVファイル（最大512 KB / 500件）",
    "outboundCurrentFileNote": "previously uploaded file, choose a new file to replace it",
    "outboundContactsWord": "contacts",
    "outboundSampleCsv": "サンプルCSVをダウンロード",
    "outboundPreviewCsv": "CSVをプレビュー",
    "outboundSaveCampaign": "キャンペーンを保存（まだ発信しません）",
    "outboundNeedCsv": "Choose a CSV file and press Preview CSV before saving.",
    "outboundRefresh": "更新",
    "outboundConsent": "すべての連絡先がこの通話について有効な同意またはその他の正当な根拠を持ち、オプトアウトした番号が除外されていることを確認します。",
    "outboundCampaignsHeading": "キャンペーン",
    "outboundLoadingCampaigns": "キャンペーンを読み込み中…",
    "outboundCallsHeading": "アウトバウンド通話と文字起こし",
    "outboundCallsNote": "選択中のキャンペーンで発信した番号の一覧です。番号を選ぶとライブ文字起こしが表示され、実行中は自動更新されます。",
    "outboundCallsCampaign": "キャンペーン",
    "outboundNoCalledNumbers": "まだ発信した番号がありません。",
    "outboundLoadMore": "Load more",
    "outboundAttemptsMeta": "試行 {attempts} 回",
    "outboundSearchCampaignsPh": "キャンペーン名・ステータス・発信番号で検索…",
    "outboundEdit": "編集",
    "outboundTestCall": "Test call",
    "outboundTestPhone": "Phone number to test (with country code)",
    "outboundTestNote": "The AI agent calls this number and advises exactly like the campaign. Charged 20 credits/minute like a real call.",
    "outboundTestCallBtn": "Call test now",
    "outboundTestCalling": "Calling test…",
    "outboundTestStarted": "Test call started to",
    "outboundSaveEdit": "変更を保存",
    "outboundUpdated": "キャンペーンを更新しました。",
    "outboundNoSearchResults": "検索に一致するキャンペーンがありません。",
    "outboundPageInfo": "{page}/{pages} ページ · {total} 件",
    "outboundNoCampaignSelected": "キャンペーンが選択されていません。",
    "outboundNoTranscriptSelected": "アウトバウンドの文字起こしが選択されていません。",
    "outboundPreviewSummary": "プレビュー：有効 {valid} / {total} 行 · エラー {errors} 件 · 重複 {duplicates} 件。すべての通話が2分続いた場合の推定費用：{cost}（合計 約{perMinute}/分）· 20クレジット/分で {credits} クレジット。まだ発信は行われていません。",
    "outboundColRow": "行",
    "outboundColName": "名前",
    "outboundColPhone": "電話番号",
    "outboundColLanguage": "言語",
    "outboundColConsent": "同意",
    "outboundColTimezone": "タイムゾーン",
    "outboundColPurposeNotes": "目的 / メモ",
    "outboundColProblem": "問題",
    "outboundColStatus": "ステータス",
    "outboundColDuration": "通話時間",
    "outboundColAttempts": "試行回数",
    "outboundColResult": "結果",
    "outboundColPurposeError": "目的 / エラー",
    "outboundColActions": "操作",
    "outboundAgentDefault": "（エージェントのデフォルト）",
    "outboundConsentBlank": "空欄 — 開始前に確認",
    "outboundYes": "はい",
    "outboundNo": "いいえ",
    "outboundInferredDefault": "（キャンペーンのタイムゾーン）",
    "outboundSelectContact": "左の発信済み番号を選ぶとライブ文字起こしが表示されます。",
    "outboundTranscriptHead": "{name} · {phone} · {status} · {seconds}秒 · 試行 {attempts} 回",
    "outboundAnsweredBy": "応答者：{value}",
    "outboundNoTranscriptYet": "この通話の文字起こしはまだありません。",
    "outboundSpeakerAgent": "AIエージェント",
    "outboundSpeakerContact": "連絡先",
    "outboundNoCampaigns": "アウトバウンドキャンペーンはまだありません。CSVをアップロードして保存し、作成してください。",
    "outboundCampaignMeta": "{status} · 連絡先 {total} 件 · 発信元 {from} · 同時 {concurrency} · 最大試行 {attempts} 回 · {window} ({timezone}) 受信者時間 · {counts} · 推定 2分/件 {cost} · 20クレジット/分で {credits} クレジット",
    "outboundViewCalls": "通話を見る",
    "outboundStart": "開始",
    "outboundResumeStart": "再開 / 開始",
    "outboundPause": "一時停止",
    "outboundStop": "停止",
    "outboundExportCsv": "CSVをエクスポート",
    "outboundDelete": "削除",
    "outboundCancel": "キャンセル",
    "outboundCanceled": "キャンセルしました。変更は行われていません。",
    "outboundTranscriptBtn": "文字起こし",
    "outboundOptOut": "オプトアウト",
    "outboundConfirmOptOutMsg": "{phone} を抑制/オプトアウトリストに追加しますか？",
    "outboundConfirmOptOut": "オプトアウトを確認",
    "outboundConfirmStartMsg": "「{name}」の実際のAIアウトバウンド発信を開始しますか？2分/件の推定費用：{cost}、20クレジット/分（管理者含む）で {credits} クレジット。話し中・無応答は無料で、Twilio残高からも請求されます。",
    "outboundConfirmStart": "発信開始を確認",
    "outboundConfirmStopMsg": "キャンペーン「{name}」を停止しますか？待機中の通話はキャンセルされ、進行中の通話は終了します。",
    "outboundConfirmDeleteMsg": "キャンペーン「{name}」とその文字起こしを削除しますか？",
    "outboundConfirmStop": "停止を確認",
    "outboundConfirmDelete": "削除を確認",
    "outboundRequestFailed": "リクエストに失敗しました（{status}）。",
    "outboundAdminOnly": "管理者のみ。この発信タブはこのアカウントでは利用できません。",
    "outboundLoading": "アウトバウンドキャンペーンを読み込み中…",
    "outboundLoaded": "キャンペーン {n} 件を読み込みました。",
    "outboundSuppressed": "{phone} を抑制/オプトアウトリストに追加しました。",
    "outboundExported": "スプレッドシート用に結果CSVをエクスポートしました。",
    "outboundConsentRequired": "開始前に同意 / 正当な連絡の確認にチェックしてください。",
    "outboundStarted": "キャンペーンを開始しました。このページを閉じてもCloudflareで実行され続けます。",
    "outboundActionDone": "キャンペーンの{action}が完了しました。",
    "outboundVerbPause": "一時停止",
    "outboundVerbStop": "停止",
    "outboundVerbDelete": "削除",
    "outboundFileTooLarge": "CSVファイルが512 KBを超えています。",
    "outboundLoadedFile": "{name} を読み込みました。",
    "outboundChooseCsv": "まずCSVファイルを選択してください。",
    "outboundPreviewReady": "プレビューの準備ができました。保存前に有効な行とエラーを確認してください。",
    "outboundSaved": "キャンペーンを保存しました。"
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
    "maxDuration": "Max call seconds (60–1800)",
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
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "{n}일 남음",
    "monthsDaysRemaining": "{months}개월 {days}일 남음",
    "paidThroughExpired": "만료됨",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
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
    "tabMaintenance": "유지보수",
    "settingMenu": "설정 메뉴",
    "users": "사용자",
    "version": "버전",
    "your": "내",
    "system": "시스템",
    "outboundCallTab": "발신",
    "outboundCallTitle": "발신 — 아웃바운드 AI 에이전트(관리자 전용)",
    "outboundCallTitleUsers": "발신 — 아웃바운드 AI 에이전트",
    "outboundShowForUsers": "사용자에게 발신 탭 표시",
    "outboundUsersOn": "켜짐",
    "outboundUsersOff": "꺼짐",
    "outboundUsersOnSaved": "발신 탭이 사용자에게 표시됩니다.",
    "outboundUsersOffSaved": "발신 탭이 사용자에게 숨겨졌습니다(관리자 전용).",
    "outboundCallIntro": "CSV를 업로드하고 미리 본 뒤 캠페인을 저장하고 동의를 확인한 다음 시작을 누르세요. 업로드만으로는 누구에게도 전화하지 않습니다. 캠페인은 Cloudflare에서 백그라운드로 실행됩니다. 응답한 아웃바운드 통화는 분당 20크레딧(관리자 포함)이며 캠페인 소유자에게 청구됩니다. 통화 중/무응답은 무료입니다. Twilio 잔액에서도 실제 통화 비용이 지불됩니다.",
    "outboundRate": "아웃바운드 요금: 분당 {rate}크레딧 · 잔액: {balance}크레딧",
    "outboundSubSetup": "캠페인 설정",
    "outboundSubCalls": "통화 및 기록",
    "outboundSubDocuments": "문서",
    "outboundSubSetupMain": "메인",
    "outboundDocsNote": "이 캠페인 전용 정보 문서입니다. AI 에이전트가 이 캠페인 통화에서 고객 상담에 사용합니다. 시스템 지식 문서와 별개이며 캠페인마다 다릅니다. 최대 10개, 캠페인당 총 300,000자.",
    "outboundDocsCampaignLabel": "문서 대상",
    "outboundDocsNewCampaign": "새 캠페인(미저장) — 문서 {n}개",
    "outboundDocsStagedNote": "이 문서는 캠페인 설정에서 캠페인을 저장하면 첨부됩니다.",
    "outboundDocsEmpty": "아직 문서가 없습니다. 파일을 업로드하거나 아래에 텍스트를 붙여넣으세요. 에이전트가 이 캠페인 통화 상담에 사용합니다.",
    "outboundDocsUploadLabel": "문서 업로드(.md, .txt만 — 최대 512 KB)",
    "outboundDocsBadType": ".md와 .txt 파일만 업로드할 수 있습니다.",
    "outboundVoice": "AI 에이전트 음성",
    "outboundLanguage": "상담 언어",
    "outboundLanguageCsv": "CSV 연락처별",
    "outboundOneRunning": "한 번에 하나의 캠페인만 실행할 수 있습니다",
    "outboundLegendAdvised": "통화·상담 완료",
    "outboundLegendNoAnswer": "응답 없음",
    "outboundLegendWrong": "잘못된 번호/실패",
    "outboundLegendLive": "통화 중",
    "outboundLegendQueued": "대기 중",
    "outboundCallSummaryBtn": "통화 요약 → WhatsApp",
    "outboundSummarySent": "통화 요약을 WhatsApp으로 보냈습니다.",
    "outboundSummaryNoWhatsApp": "WhatsApp 미연결 — 요약만 표시됩니다.",
    "outboundSummaryStopped": "WhatsApp 전송이 3회 연속 실패하여 중단됨 — 요약만 표시됩니다.",
    "outboundProgress": "발신 완료 {done}/{total} · {pct}%",
    "outboundProgressDone": "완료",
    "outboundResults": "결과",
    "outboundOutcomeClosed": "계약 완료",
    "outboundOutcomeNeedsAdvice": "상담 필요",
    "outboundOutcomeRefused": "거절",
    "outboundOutcomeNoAnswer": "응답 없음",
    "outboundOutcomeWrong": "잘못된 번호",
    "outboundOutcomeVoicemail": "음성사서함",
    "outboundOutcomePending": "미발신",
    "outboundOutcomeOther": "기타",
    "outboundOutcomeAll": "전체",
    "outboundEditing": "{name} 편집 중 — 설정을 바꾸고 새 CSV로 연락처를 교체한 뒤 저장하세요。",
    "outboundVoiceNote": "이 캠페인에서 AI 에이전트가 고객을 상담할 때 사용하는 음성입니다.",
    "outboundVoiceDefault": "계정 기본 음성",
    "outboundDocsPasteName": "문서 이름",
    "outboundDocsPasteNamePh": "예: 가격표 및 프로모션",
    "outboundDocsPasteText": "문서 내용",
    "outboundDocsPasteTextPh": "에이전트가 상담에 사용할 정보를 붙여넣으세요…",
    "outboundDocsAdd": "문서 추가",
    "outboundDocsDelete": "문서 삭제",
    "outboundDocsView": "문서 보기",
    "outboundDocsViewAll": "문서 보기",
    "outboundRuleView": "규칙 파일 보기",
    "outboundDocsLoading": "문서 불러오는 중…",
    "outboundDocsChars": "{n}자",
    "outboundDocsCount": "문서 {n}개",
    "outboundDocsAdded": "문서가 추가되었습니다.",
    "outboundDocsDeleted": "문서가 삭제되었습니다.",
    "outboundDocsNeedNameText": "먼저 문서 이름과 내용을 입력하세요.",
    "outboundDocsTooLarge": "문서 파일이 512 KB보다 큽니다.",
    "outboundDocsLimit": "문서 한도에 도달했습니다: 최대 10개, 각 100,000자, 캠페인 총 300,000자.",
    "outboundCampaignName": "캠페인 이름",
    "outboundCampaignNamePh": "예약 알림",
    "outboundCallerNumber": "발신 번호(보유)",
    "outboundFromLoading": "구매한 번호 불러오는 중…",
    "outboundFromEmpty": "구매한 번호가 없습니다. 먼저 전화 설정에서 번호를 구매하세요.",
    "outboundFromAdmin": "관리자 번호",
    "outboundFromUser": "사용자 번호",
    "outboundFromDefault": "기본",
    "outboundDefaultPurpose": "기본 목적",
    "outboundDefaultPurposePh": "내일 예약 확인",
    "outboundDefaultTimezone": "전화 걸 번호의 시간대",
    "outboundTimezoneNote": "전화 거는 국가/번호의 시간대입니다(사용자 시간대가 아님). AI 에이전트는 이 시간대의 통화 시간대 안에 목록에 전화합니다. CSV 행에 시간대가 있으면 그 행이 우선합니다.",
    "outboundConcurrency": "동시 발신(1–3)",
    "outboundMaxAttempts": "최대 시도 횟수(1–3)",
    "outboundDelayMin": "Gap between calls — min (seconds)",
    "outboundDelayMax": "Gap between calls — max (seconds, random)",
    "outboundDailyLimit": "Max conversations per day",
    "outboundDialsToday": "{dials}/{limit} conversations today",
    "outboundDailyLimitReached": "daily limit reached — resumes next day",
    "outboundWindowStart": "발신 시간대 시작",
    "outboundWindowEnd": "발신 시간대 종료",
    "outboundCsvFile": "CSV 파일(최대 512 KB / 연락처 500개)",
    "outboundCurrentFileNote": "previously uploaded file, choose a new file to replace it",
    "outboundContactsWord": "contacts",
    "outboundSampleCsv": "샘플 CSV 다운로드",
    "outboundPreviewCsv": "CSV 미리보기",
    "outboundSaveCampaign": "캠페인 저장(아직 발신 안 함)",
    "outboundNeedCsv": "Choose a CSV file and press Preview CSV before saving.",
    "outboundRefresh": "새로고침",
    "outboundConsent": "모든 연락처가 이 통화에 대한 유효한 동의 또는 기타 정당한 근거를 가지고 있으며, 수신 거부한 번호는 제외되었음을 확인합니다.",
    "outboundCampaignsHeading": "캠페인",
    "outboundLoadingCampaigns": "캠페인 불러오는 중…",
    "outboundCallsHeading": "아웃바운드 통화 및 기록",
    "outboundCallsNote": "선택한 캠페인에서 전화한 번호 목록입니다. 번호를 선택하면 실시간 대화 내용이 표시되고, 캠페인 실행 중 자동 갱신됩니다.",
    "outboundCallsCampaign": "캠페인",
    "outboundNoCalledNumbers": "아직 전화한 번호가 없습니다.",
    "outboundLoadMore": "Load more",
    "outboundAttemptsMeta": "시도 {attempts}회",
    "outboundSearchCampaignsPh": "캠페인 이름, 상태, 발신 번호로 검색…",
    "outboundEdit": "수정",
    "outboundTestCall": "Test call",
    "outboundTestPhone": "Phone number to test (with country code)",
    "outboundTestNote": "The AI agent calls this number and advises exactly like the campaign. Charged 20 credits/minute like a real call.",
    "outboundTestCallBtn": "Call test now",
    "outboundTestCalling": "Calling test…",
    "outboundTestStarted": "Test call started to",
    "outboundSaveEdit": "변경 저장",
    "outboundUpdated": "캠페인이 업데이트되었습니다.",
    "outboundNoSearchResults": "검색과 일치하는 캠페인이 없습니다.",
    "outboundPageInfo": "{page}/{pages} 페이지 · 캠페인 {total}개",
    "outboundNoCampaignSelected": "선택된 캠페인이 없습니다.",
    "outboundNoTranscriptSelected": "선택된 아웃바운드 기록이 없습니다.",
    "outboundPreviewSummary": "미리보기: 유효 {valid} / {total}행 · 오류 {errors}개 · 중복 {duplicates}개. 모든 통화가 2분 지속될 경우 예상 비용: {cost}(합계 분당 약 {perMinute}) · 분당 20크레딧으로 {credits}크레딧. 아직 발신하지 않았습니다.",
    "outboundColRow": "행",
    "outboundColName": "이름",
    "outboundColPhone": "전화번호",
    "outboundColLanguage": "언어",
    "outboundColConsent": "동의",
    "outboundColTimezone": "시간대",
    "outboundColPurposeNotes": "목적 / 메모",
    "outboundColProblem": "문제",
    "outboundColStatus": "상태",
    "outboundColDuration": "통화 시간",
    "outboundColAttempts": "시도 횟수",
    "outboundColResult": "결과",
    "outboundColPurposeError": "목적 / 오류",
    "outboundColActions": "작업",
    "outboundAgentDefault": "(에이전트 기본값)",
    "outboundConsentBlank": "빈칸 — 시작 전에 확인",
    "outboundYes": "예",
    "outboundNo": "아니요",
    "outboundInferredDefault": "(캠페인 시간대)",
    "outboundSelectContact": "왼쪽에서 전화한 번호를 선택하면 실시간 대화 내용이 표시됩니다。",
    "outboundTranscriptHead": "{name} · {phone} · {status} · {seconds}초 · 시도 {attempts}회",
    "outboundAnsweredBy": "응답자: {value}",
    "outboundNoTranscriptYet": "이 통화의 기록이 아직 없습니다.",
    "outboundSpeakerAgent": "AI 에이전트",
    "outboundSpeakerContact": "연락처",
    "outboundNoCampaigns": "아직 아웃바운드 캠페인이 없습니다. CSV를 업로드하고 저장해 만드세요.",
    "outboundCampaignMeta": "{status} · 연락처 {total}개 · 발신 {from} · 동시 {concurrency} · 최대 시도 {attempts}회 · {window} ({timezone}) 수신자 시간 · {counts} · 예상 2분/명 {cost} · 분당 20크레딧으로 {credits}크레딧",
    "outboundViewCalls": "통화 보기",
    "outboundStart": "시작",
    "outboundResumeStart": "재개 / 시작",
    "outboundPause": "일시정지",
    "outboundStop": "중지",
    "outboundExportCsv": "CSV 내보내기",
    "outboundDelete": "삭제",
    "outboundCancel": "취소",
    "outboundCanceled": "취소되었습니다. 변경 사항이 없습니다.",
    "outboundTranscriptBtn": "기록",
    "outboundOptOut": "수신 거부",
    "outboundConfirmOptOutMsg": "{phone} 번호를 차단/수신 거부 목록에 추가할까요?",
    "outboundConfirmOptOut": "수신 거부 확인",
    "outboundConfirmStartMsg": "“{name}”의 실제 AI 아웃바운드 발신을 시작할까요? 1명당 2분 기준 예상 비용: {cost}, 분당 20크레딧(관리자 포함)으로 {credits}크레딧. 통화 중/무응답은 무료이며 Twilio 잔액에서도 청구됩니다.",
    "outboundConfirmStart": "발신 시작 확인",
    "outboundConfirmStopMsg": "캠페인 “{name}”을 중지할까요? 대기 중인 통화는 취소되고 진행 중인 통화는 종료됩니다.",
    "outboundConfirmDeleteMsg": "캠페인 “{name}”과 그 기록을 삭제할까요?",
    "outboundConfirmStop": "중지 확인",
    "outboundConfirmDelete": "삭제 확인",
    "outboundRequestFailed": "요청 실패({status}).",
    "outboundAdminOnly": "관리자 전용입니다. 이 발신 탭은 이 계정에서 사용할 수 없습니다.",
    "outboundLoading": "아웃바운드 캠페인 불러오는 중…",
    "outboundLoaded": "캠페인 {n}개를 불러왔습니다.",
    "outboundSuppressed": "{phone} 번호를 차단/수신 거부 목록에 추가했습니다.",
    "outboundExported": "스프레드시트용 결과 CSV를 내보냈습니다.",
    "outboundConsentRequired": "시작 전에 동의 / 정당한 연락 확인에 체크하세요.",
    "outboundStarted": "캠페인이 시작되었습니다. 이 페이지를 닫아도 Cloudflare에서 계속 실행됩니다.",
    "outboundActionDone": "캠페인 {action} 완료.",
    "outboundVerbPause": "일시정지",
    "outboundVerbStop": "중지",
    "outboundVerbDelete": "삭제",
    "outboundFileTooLarge": "CSV 파일이 512 KB보다 큽니다.",
    "outboundLoadedFile": "{name} 파일을 불러왔습니다.",
    "outboundChooseCsv": "먼저 CSV 파일을 선택하세요.",
    "outboundPreviewReady": "미리보기가 준비되었습니다. 저장 전에 유효한 행과 오류를 확인하세요.",
    "outboundSaved": "캠페인을 저장했습니다."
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
    "maxDuration": "Max call seconds (60–1800)",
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
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "还剩{n}天",
    "monthsDaysRemaining": "还剩{months}个月{days}天",
    "paidThroughExpired": "已过期",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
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
    "tabMaintenance": "维护",
    "settingMenu": "设置菜单",
    "users": "用户",
    "version": "版本",
    "your": "您的",
    "system": "系统",
    "outboundCallTab": "外呼",
    "outboundCallTitle": "外呼 — 出站 AI 代理（仅管理员）",
    "outboundCallTitleUsers": "外呼 — AI 外呼代理",
    "outboundShowForUsers": "向用户显示外呼选项卡",
    "outboundUsersOn": "开",
    "outboundUsersOff": "关",
    "outboundUsersOnSaved": "外呼选项卡现已对用户可见。",
    "outboundUsersOffSaved": "外呼选项卡已对用户隐藏（仅管理员）。",
    "outboundCallIntro": "上传 CSV、预览、保存活动、确认同意，然后按开始。上传不会给任何人打电话。活动在 Cloudflare 后台运行。已接通的出站通话收费 20 积分/分钟（含管理员），从活动所有者扣除；占线/无人接听免费。Twilio 余额也会支付实际通话费用。",
    "outboundRate": "外呼费率：{rate} 积分/分钟 · 余额：{balance} 积分",
    "outboundSubSetup": "活动设置",
    "outboundSubCalls": "通话与记录",
    "outboundSubDocuments": "文档",
    "outboundSubSetupMain": "主要",
    "outboundDocsNote": "仅用于此活动的资料文档——AI 客服在该活动的通话中用它为客户提供咨询。与系统知识文档不同，每个活动有自己的一套。最多 10 份，每活动总计 300,000 字符。",
    "outboundDocsCampaignLabel": "文档所属",
    "outboundDocsNewCampaign": "新活动（尚未保存）— {n} 份文档",
    "outboundDocsStagedNote": "保存活动（在活动设置中）时，这些文档将随之附上。",
    "outboundDocsEmpty": "暂无文档。上传文件或在下方粘贴文本——客服将在该活动的通话中用它为客户提供咨询。",
    "outboundDocsUploadLabel": "上传文档（仅 .md、.txt — 最大 512 KB）",
    "outboundDocsBadType": "只能上传 .md 和 .txt 文件。",
    "outboundVoice": "AI 代理声音",
    "outboundLanguage": "咨询语言",
    "outboundLanguageCsv": "按 CSV 联系人",
    "outboundOneRunning": "一次只能运行一个活动",
    "outboundLegendAdvised": "已通话咨询",
    "outboundLegendNoAnswer": "无人接听",
    "outboundLegendWrong": "号码错误/失败",
    "outboundLegendLive": "通话中",
    "outboundLegendQueued": "排队中",
    "outboundCallSummaryBtn": "通话摘要 → WhatsApp",
    "outboundSummarySent": "通话摘要已发送到 WhatsApp。",
    "outboundSummaryNoWhatsApp": "未关联 WhatsApp — 仅显示摘要。",
    "outboundSummaryStopped": "WhatsApp 发送连续失败 3 次已停止 — 仅显示摘要。",
    "outboundProgress": "已拨打 {done}/{total} · {pct}%",
    "outboundProgressDone": "已完成",
    "outboundResults": "结果",
    "outboundOutcomeClosed": "已成交",
    "outboundOutcomeNeedsAdvice": "需要咨询",
    "outboundOutcomeRefused": "已拒绝",
    "outboundOutcomeNoAnswer": "无人接听",
    "outboundOutcomeWrong": "号码错误",
    "outboundOutcomeVoicemail": "语音信箱",
    "outboundOutcomePending": "未拨打",
    "outboundOutcomeOther": "其他",
    "outboundOutcomeAll": "全部",
    "outboundEditing": "正在编辑 {name} — 修改设置，上传新 CSV 替换联系人，然后保存。",
    "outboundVoiceNote": "AI 代理在此活动中为客户提供咨询时使用的声音。",
    "outboundVoiceDefault": "账户默认声音",
    "outboundDocsPasteName": "文档名称",
    "outboundDocsPasteNamePh": "例如：价目表与促销",
    "outboundDocsPasteText": "文档内容",
    "outboundDocsPasteTextPh": "粘贴客服为客户提供咨询时应使用的信息…",
    "outboundDocsAdd": "添加文档",
    "outboundDocsDelete": "删除文档",
    "outboundDocsView": "查看文档",
    "outboundDocsViewAll": "查看文档",
    "outboundRuleView": "查看规则文件",
    "outboundDocsLoading": "正在加载文档…",
    "outboundDocsChars": "{n} 字符",
    "outboundDocsCount": "{n} 份文档",
    "outboundDocsAdded": "文档已添加。",
    "outboundDocsDeleted": "文档已删除。",
    "outboundDocsNeedNameText": "请先输入文档名称和内容。",
    "outboundDocsTooLarge": "文档文件大于 512 KB。",
    "outboundDocsLimit": "已达到文档上限：最多 10 份，每份 100,000 字符，每活动总计 300,000 字符。",
    "outboundCampaignName": "活动名称",
    "outboundCampaignNamePh": "预约提醒",
    "outboundCallerNumber": "主叫号码（已拥有）",
    "outboundFromLoading": "正在加载已购买号码…",
    "outboundFromEmpty": "未找到已购买号码。请先在电话设置中购买号码。",
    "outboundFromAdmin": "管理员号码",
    "outboundFromUser": "用户号码",
    "outboundFromDefault": "默认",
    "outboundDefaultPurpose": "默认目的",
    "outboundDefaultPurposePh": "确认明天的预约",
    "outboundDefaultTimezone": "被叫号码时区",
    "outboundTimezoneNote": "被叫国家/号码的时区——不是您的时区。AI 代理将在此时区的呼叫时间窗口内拨打名单。CSV 行中填写的时区对该联系人优先。",
    "outboundConcurrency": "并发数（1–3）",
    "outboundMaxAttempts": "最多尝试次数（1–3）",
    "outboundDelayMin": "Gap between calls — min (seconds)",
    "outboundDelayMax": "Gap between calls — max (seconds, random)",
    "outboundDailyLimit": "Max conversations per day",
    "outboundDialsToday": "{dials}/{limit} conversations today",
    "outboundDailyLimitReached": "daily limit reached — resumes next day",
    "outboundWindowStart": "拨打时段开始",
    "outboundWindowEnd": "拨打时段结束",
    "outboundCsvFile": "CSV 文件（最大 512 KB / 500 个联系人）",
    "outboundCurrentFileNote": "previously uploaded file, choose a new file to replace it",
    "outboundContactsWord": "contacts",
    "outboundSampleCsv": "下载示例 CSV",
    "outboundPreviewCsv": "预览 CSV",
    "outboundSaveCampaign": "保存活动（尚未拨打）",
    "outboundNeedCsv": "Choose a CSV file and press Preview CSV before saving.",
    "outboundRefresh": "刷新",
    "outboundConsent": "我确认每个联系人对此次通话都有有效同意或其他合法依据，且已退订的号码已被排除。",
    "outboundCampaignsHeading": "活动",
    "outboundLoadingCampaigns": "正在加载活动…",
    "outboundCallsHeading": "出站通话与记录",
    "outboundCallsNote": "所选活动已拨打的号码列表。选择号码查看实时对话记录；活动运行期间自动刷新。",
    "outboundCallsCampaign": "活动",
    "outboundNoCalledNumbers": "尚无已拨打号码。",
    "outboundLoadMore": "Load more",
    "outboundAttemptsMeta": "尝试 {attempts} 次",
    "outboundSearchCampaignsPh": "按名称、状态或主叫号码搜索活动…",
    "outboundEdit": "编辑",
    "outboundTestCall": "Test call",
    "outboundTestPhone": "Phone number to test (with country code)",
    "outboundTestNote": "The AI agent calls this number and advises exactly like the campaign. Charged 20 credits/minute like a real call.",
    "outboundTestCallBtn": "Call test now",
    "outboundTestCalling": "Calling test…",
    "outboundTestStarted": "Test call started to",
    "outboundSaveEdit": "保存更改",
    "outboundUpdated": "活动已更新。",
    "outboundNoSearchResults": "没有符合搜索的活动。",
    "outboundPageInfo": "第 {page}/{pages} 页 · {total} 个活动",
    "outboundNoCampaignSelected": "未选择活动。",
    "outboundNoTranscriptSelected": "未选择出站通话记录。",
    "outboundPreviewSummary": "预览：{valid} 行有效 / 共 {total} 行 · {errors} 个错误 · {duplicates} 个重复。如果每通电话持续 2 分钟，预计费用：{cost}（总计约 {perMinute}/分钟）· 按 20 积分/分钟共 {credits} 积分。尚未拨打任何电话。",
    "outboundColRow": "行",
    "outboundColName": "姓名",
    "outboundColPhone": "电话",
    "outboundColLanguage": "语言",
    "outboundColConsent": "同意",
    "outboundColTimezone": "时区",
    "outboundColPurposeNotes": "目的 / 备注",
    "outboundColProblem": "问题",
    "outboundColStatus": "状态",
    "outboundColDuration": "时长",
    "outboundColAttempts": "尝试次数",
    "outboundColResult": "结果",
    "outboundColPurposeError": "目的 / 错误",
    "outboundColActions": "操作",
    "outboundAgentDefault": "（代理默认）",
    "outboundConsentBlank": "空白 — 开始前请确认",
    "outboundYes": "是",
    "outboundNo": "否",
    "outboundInferredDefault": "（活动时区）",
    "outboundSelectContact": "选择左侧已拨打号码查看实时对话记录。",
    "outboundTranscriptHead": "{name} · {phone} · {status} · {seconds}秒 · 尝试 {attempts} 次",
    "outboundAnsweredBy": "接听者：{value}",
    "outboundNoTranscriptYet": "此通话尚无记录。",
    "outboundSpeakerAgent": "AI 代理",
    "outboundSpeakerContact": "联系人",
    "outboundNoCampaigns": "尚无出站活动。上传并保存 CSV 以创建活动。",
    "outboundCampaignMeta": "{status} · {total} 个联系人 · 主叫 {from} · 并发 {concurrency} · 最多尝试 {attempts} 次 · {window} ({timezone}) 接听方时间 · {counts} · 预计 2 分钟/人 {cost} · 按 20 积分/分钟共 {credits} 积分",
    "outboundViewCalls": "查看通话",
    "outboundStart": "开始",
    "outboundResumeStart": "继续 / 开始",
    "outboundPause": "暂停",
    "outboundStop": "停止",
    "outboundExportCsv": "导出 CSV",
    "outboundDelete": "删除",
    "outboundCancel": "取消",
    "outboundCanceled": "已取消。未做任何更改。",
    "outboundTranscriptBtn": "记录",
    "outboundOptOut": "退订",
    "outboundConfirmOptOutMsg": "将 {phone} 加入屏蔽/退订列表？",
    "outboundConfirmOptOut": "确认退订",
    "outboundConfirmStartMsg": "开始为“{name}”进行真实 AI 外呼？按每人 2 分钟预计费用：{cost}，按 20 积分/分钟（含管理员）共 {credits} 积分。占线/无人接听免费；Twilio 余额也会被扣费。",
    "outboundConfirmStart": "确认开始拨打",
    "outboundConfirmStopMsg": "停止活动“{name}”？排队中的通话将被取消，正在进行的通话将被结束。",
    "outboundConfirmDeleteMsg": "删除活动“{name}”及其通话记录？",
    "outboundConfirmStop": "确认停止",
    "outboundConfirmDelete": "确认删除",
    "outboundRequestFailed": "请求失败（{status}）。",
    "outboundAdminOnly": "仅管理员。此外呼标签页不适用于此账户。",
    "outboundLoading": "正在加载出站活动…",
    "outboundLoaded": "已加载 {n} 个活动。",
    "outboundSuppressed": "已将 {phone} 加入屏蔽/退订列表。",
    "outboundExported": "已导出结果 CSV，可用于电子表格。",
    "outboundConsentRequired": "开始前请勾选同意 / 合法联系确认。",
    "outboundStarted": "活动已开始。即使关闭此页面，它仍会在 Cloudflare 上继续运行。",
    "outboundActionDone": "活动{action}已完成。",
    "outboundVerbPause": "暂停",
    "outboundVerbStop": "停止",
    "outboundVerbDelete": "删除",
    "outboundFileTooLarge": "CSV 文件大于 512 KB。",
    "outboundLoadedFile": "已加载 {name}。",
    "outboundChooseCsv": "请先选择 CSV 文件。",
    "outboundPreviewReady": "预览已就绪。保存前请检查有效行和错误。",
    "outboundSaved": "活动已保存。"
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
    "maxDuration": "Max call seconds (60–1800)",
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
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "quedan {n} día(s)",
    "monthsDaysRemaining": "quedan {months} mes(es) y {days} día(s)",
    "paidThroughExpired": "vencido",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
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
    "tabMaintenance": "Mantenimiento",
    "settingMenu": "Menú de ajustes",
    "users": "Usuarios",
    "version": "versión",
    "your": "Tu",
    "system": "Sistema",
    "outboundCallTab": "Llamar",
    "outboundCallTitle": "Llamar — agente de IA saliente (solo admin)",
    "outboundCallTitleUsers": "Llamada — agente de IA saliente",
    "outboundShowForUsers": "Mostrar pestaña Llamada a usuarios",
    "outboundUsersOn": "Activado",
    "outboundUsersOff": "Desactivado",
    "outboundUsersOnSaved": "La pestaña Llamada ahora es visible para los usuarios.",
    "outboundUsersOffSaved": "La pestaña Llamada ahora está oculta para los usuarios (solo admin).",
    "outboundCallIntro": "Sube un CSV, míralo en vista previa, guarda la campaña, confirma el consentimiento y pulsa Iniciar. Subir nunca llama a nadie. Las campañas se ejecutan en segundo plano en Cloudflare. Las llamadas salientes contestadas cuestan 20 créditos/minuto (admin incluido), cargados al propietario de la campaña; las llamadas ocupadas/sin respuesta son gratis. El saldo de Twilio también paga el coste real de la llamada.",
    "outboundRate": "Tarifa saliente: {rate} créditos/minuto · saldo: {balance} créditos",
    "outboundSubSetup": "Configuración de campaña",
    "outboundSubCalls": "Llamadas y transcripción",
    "outboundSubDocuments": "Documentos",
    "outboundSubSetupMain": "Principal",
    "outboundDocsNote": "Documentos de información solo para esta campaña: el agente de IA los usa para asesorar a los clientes en las llamadas de esta campaña. Separados de los documentos de conocimiento del sistema; cada campaña tiene los suyos. Máx. 10 documentos, 300.000 caracteres en total por campaña.",
    "outboundDocsCampaignLabel": "Documentos para",
    "outboundDocsNewCampaign": "Campaña nueva (sin guardar) — {n} documento(s)",
    "outboundDocsStagedNote": "Estos documentos se adjuntarán al guardar la campaña en Configuración de campaña.",
    "outboundDocsEmpty": "Aún no hay documentos. Sube un archivo o pega texto abajo: el agente lo usará para asesorar a los clientes en las llamadas de esta campaña.",
    "outboundDocsUploadLabel": "Subir documento (solo .md, .txt — máx. 512 KB)",
    "outboundDocsBadType": "Solo se pueden subir archivos .md y .txt.",
    "outboundVoice": "Voz del agente de IA",
    "outboundLanguage": "Idioma de asesoramiento",
    "outboundLanguageCsv": "Según cada contacto del CSV",
    "outboundOneRunning": "Solo puede ejecutarse una campaña a la vez",
    "outboundLegendAdvised": "Atendido",
    "outboundLegendNoAnswer": "Sin respuesta",
    "outboundLegendWrong": "Número erróneo / error",
    "outboundLegendLive": "Llamando",
    "outboundLegendQueued": "En cola",
    "outboundCallSummaryBtn": "Resumen → WhatsApp",
    "outboundSummarySent": "Resumen enviado a WhatsApp.",
    "outboundSummaryNoWhatsApp": "WhatsApp no vinculado: solo se muestra el resumen.",
    "outboundSummaryStopped": "Envío por WhatsApp detenido tras 3 fallos seguidos: solo se muestra el resumen.",
    "outboundProgress": "Llamados {done}/{total} · {pct}%",
    "outboundProgressDone": "Completado",
    "outboundResults": "Resultados",
    "outboundOutcomeClosed": "Cerrado",
    "outboundOutcomeNeedsAdvice": "Necesita asesoría",
    "outboundOutcomeRefused": "Rechazado",
    "outboundOutcomeNoAnswer": "Sin respuesta",
    "outboundOutcomeWrong": "Número erróneo",
    "outboundOutcomeVoicemail": "Buzón de voz",
    "outboundOutcomePending": "Sin llamar",
    "outboundOutcomeOther": "Otro",
    "outboundOutcomeAll": "Todos",
    "outboundEditing": "Editando {name}: cambia los ajustes, sube un CSV nuevo para reemplazar contactos y guarda.",
    "outboundVoiceNote": "Voz que usa el agente de IA para asesorar a los clientes en esta campaña.",
    "outboundVoiceDefault": "Voz predeterminada de la cuenta",
    "outboundDocsPasteName": "Nombre del documento",
    "outboundDocsPasteNamePh": "Ej.: Lista de precios y promociones",
    "outboundDocsPasteText": "Texto del documento",
    "outboundDocsPasteTextPh": "Pega la información que el agente debe usar para asesorar a los clientes…",
    "outboundDocsAdd": "Añadir documento",
    "outboundDocsDelete": "Eliminar documento",
    "outboundDocsView": "Ver documento",
    "outboundDocsViewAll": "Ver documentos",
    "outboundRuleView": "Ver archivo de reglas",
    "outboundDocsLoading": "Cargando documento…",
    "outboundDocsChars": "{n} caracteres",
    "outboundDocsCount": "{n} documento(s)",
    "outboundDocsAdded": "Documento añadido.",
    "outboundDocsDeleted": "Documento eliminado.",
    "outboundDocsNeedNameText": "Primero introduce el nombre y el texto del documento.",
    "outboundDocsTooLarge": "El archivo del documento supera los 512 KB.",
    "outboundDocsLimit": "Límite de documentos alcanzado: máx. 10 documentos, 100.000 caracteres cada uno, 300.000 en total por campaña.",
    "outboundCampaignName": "Nombre de la campaña",
    "outboundCampaignNamePh": "Recordatorios de citas",
    "outboundCallerNumber": "Número llamante (propio)",
    "outboundFromLoading": "Cargando números comprados…",
    "outboundFromEmpty": "No se encontraron números comprados. Compra un número primero en Configuración del teléfono.",
    "outboundFromAdmin": "Número del administrador",
    "outboundFromUser": "Número de usuario",
    "outboundFromDefault": "predeterminado",
    "outboundDefaultPurpose": "Propósito predeterminado",
    "outboundDefaultPurposePh": "confirmar la cita de mañana",
    "outboundDefaultTimezone": "Zona horaria de los números a llamar",
    "outboundTimezoneNote": "Zona horaria del país / de los números a llamar, no tu zona horaria. El agente de IA llama a la lista dentro del horario de llamada en esta zona horaria. Una zona horaria en la fila CSV tiene prioridad para ese contacto.",
    "outboundConcurrency": "Concurrencia (1–3)",
    "outboundMaxAttempts": "Intentos máximos (1–3)",
    "outboundDelayMin": "Gap between calls — min (seconds)",
    "outboundDelayMax": "Gap between calls — max (seconds, random)",
    "outboundDailyLimit": "Max conversations per day",
    "outboundDialsToday": "{dials}/{limit} conversations today",
    "outboundDailyLimitReached": "daily limit reached — resumes next day",
    "outboundWindowStart": "Inicio de la ventana de llamadas",
    "outboundWindowEnd": "Fin de la ventana de llamadas",
    "outboundCsvFile": "Archivo CSV (máx. 512 KB / 500 contactos)",
    "outboundCurrentFileNote": "previously uploaded file, choose a new file to replace it",
    "outboundContactsWord": "contacts",
    "outboundSampleCsv": "Descargar CSV de ejemplo",
    "outboundPreviewCsv": "Vista previa del CSV",
    "outboundSaveCampaign": "Guardar campaña (aún sin llamadas)",
    "outboundNeedCsv": "Choose a CSV file and press Preview CSV before saving.",
    "outboundRefresh": "Actualizar",
    "outboundConsent": "Confirmo que cada contacto tiene un consentimiento válido u otra base legítima para esta llamada, y que los números dados de baja están excluidos.",
    "outboundCampaignsHeading": "Campañas",
    "outboundLoadingCampaigns": "Cargando campañas…",
    "outboundCallsHeading": "Llamadas salientes y transcripción",
    "outboundCallsNote": "Números llamados de la campaña seleccionada. Elige un número para ver su transcripción en vivo; se actualiza mientras la campaña corre.",
    "outboundCallsCampaign": "Campaña",
    "outboundNoCalledNumbers": "Aún no hay números llamados.",
    "outboundLoadMore": "Load more",
    "outboundAttemptsMeta": "{attempts} intento(s)",
    "outboundSearchCampaignsPh": "Buscar campañas por nombre, estado o número…",
    "outboundEdit": "Editar",
    "outboundTestCall": "Test call",
    "outboundTestPhone": "Phone number to test (with country code)",
    "outboundTestNote": "The AI agent calls this number and advises exactly like the campaign. Charged 20 credits/minute like a real call.",
    "outboundTestCallBtn": "Call test now",
    "outboundTestCalling": "Calling test…",
    "outboundTestStarted": "Test call started to",
    "outboundSaveEdit": "Guardar cambios",
    "outboundUpdated": "Campaña actualizada.",
    "outboundNoSearchResults": "Ninguna campaña coincide con la búsqueda.",
    "outboundPageInfo": "Página {page}/{pages} · {total} campaña(s)",
    "outboundNoCampaignSelected": "Ninguna campaña seleccionada.",
    "outboundNoTranscriptSelected": "Ninguna transcripción saliente seleccionada.",
    "outboundPreviewSummary": "Vista previa: {valid} válidas / {total} filas · {errors} error(es) · {duplicates} duplicado(s). Coste estimado si cada llamada dura 2 minutos: {cost} (unos {perMinute}/minuto en total) · {credits} créditos a 20 créditos/minuto. No se ha hecho ninguna llamada.",
    "outboundColRow": "Fila",
    "outboundColName": "Nombre",
    "outboundColPhone": "Teléfono",
    "outboundColLanguage": "Idioma",
    "outboundColConsent": "Consentimiento",
    "outboundColTimezone": "Zona horaria",
    "outboundColPurposeNotes": "Propósito / notas",
    "outboundColProblem": "Problema",
    "outboundColStatus": "Estado",
    "outboundColDuration": "Duración",
    "outboundColAttempts": "Intentos",
    "outboundColResult": "Resultado",
    "outboundColPurposeError": "Propósito / error",
    "outboundColActions": "Acciones",
    "outboundAgentDefault": "(predeterminado del agente)",
    "outboundConsentBlank": "en blanco — confirma antes de Iniciar",
    "outboundYes": "sí",
    "outboundNo": "no",
    "outboundInferredDefault": "(zona horaria de la campaña)",
    "outboundSelectContact": "Selecciona un número llamado a la izquierda para ver su transcripción en vivo.",
    "outboundTranscriptHead": "{name} · {phone} · {status} · {seconds}s · intentos {attempts}",
    "outboundAnsweredBy": "contestado por {value}",
    "outboundNoTranscriptYet": "Aún no hay transcripción para esta llamada.",
    "outboundSpeakerAgent": "Agente de IA",
    "outboundSpeakerContact": "Contacto",
    "outboundNoCampaigns": "Aún no hay campañas salientes. Sube y guarda un CSV para crear una.",
    "outboundCampaignMeta": "{status} · {total} contactos · desde {from} · concurrencia {concurrency} · intentos máx. {attempts} · {window} ({timezone}) hora del destinatario · {counts} · est. 2 min/contacto {cost} · {credits} créditos a 20 créditos/minuto",
    "outboundViewCalls": "Ver llamadas",
    "outboundStart": "Iniciar",
    "outboundResumeStart": "Reanudar / Iniciar",
    "outboundPause": "Pausar",
    "outboundStop": "Detener",
    "outboundExportCsv": "Exportar CSV",
    "outboundDelete": "Eliminar",
    "outboundCancel": "Cancelar",
    "outboundCanceled": "Cancelado. No se hizo ningún cambio.",
    "outboundTranscriptBtn": "Transcripción",
    "outboundOptOut": "Dar de baja",
    "outboundConfirmOptOutMsg": "¿Añadir {phone} a la lista de supresión/baja?",
    "outboundConfirmOptOut": "Confirmar baja",
    "outboundConfirmStartMsg": "¿Iniciar llamadas salientes reales con IA para «{name}»? Coste estimado a 2 minutos/contacto: {cost} y {credits} créditos a 20 créditos/minuto (admin incluido). Las llamadas ocupadas/sin respuesta son gratis; el saldo de Twilio también se cobrará.",
    "outboundConfirmStart": "Confirmar inicio de llamadas",
    "outboundConfirmStopMsg": "¿Detener la campaña «{name}»? Las llamadas en cola se cancelarán y las activas terminarán.",
    "outboundConfirmDeleteMsg": "¿Eliminar la campaña «{name}» y sus transcripciones?",
    "outboundConfirmStop": "Confirmar detención",
    "outboundConfirmDelete": "Confirmar eliminación",
    "outboundRequestFailed": "Solicitud fallida ({status}).",
    "outboundAdminOnly": "Solo admin. Esta pestaña Llamar no está disponible para esta cuenta.",
    "outboundLoading": "Cargando campañas salientes…",
    "outboundLoaded": "{n} campaña(s) cargada(s).",
    "outboundSuppressed": "{phone} añadido a la lista de supresión/baja.",
    "outboundExported": "CSV de resultados exportado para hojas de cálculo.",
    "outboundConsentRequired": "Marca la confirmación de consentimiento / contacto legítimo antes de Iniciar.",
    "outboundStarted": "Campaña iniciada. Sigue ejecutándose en Cloudflare aunque cierres esta página.",
    "outboundActionDone": "Acción de campaña completada: {action}.",
    "outboundVerbPause": "pausa",
    "outboundVerbStop": "detención",
    "outboundVerbDelete": "eliminación",
    "outboundFileTooLarge": "El archivo CSV supera los 512 KB.",
    "outboundLoadedFile": "{name} cargado.",
    "outboundChooseCsv": "Elige primero un archivo CSV.",
    "outboundPreviewReady": "Vista previa lista. Revisa las filas válidas y los errores antes de guardar.",
    "outboundSaved": "Campaña guardada."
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
    "maxDuration": "Max call seconds (60–1800)",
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
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "{n} jour(s) restant(s)",
    "monthsDaysRemaining": "{months} mois et {days} jour(s) restant(s)",
    "paidThroughExpired": "expiré",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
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
    "tabMaintenance": "Maintenance",
    "settingMenu": "Menu des réglages",
    "users": "Utilisateurs",
    "version": "version",
    "your": "Votre",
    "system": "Système",
    "outboundCallTab": "Appeler",
    "outboundCallTitle": "Appeler — agent IA sortant (admin uniquement)",
    "outboundCallTitleUsers": "Appel — agent IA sortant",
    "outboundShowForUsers": "Afficher l'onglet Appel aux utilisateurs",
    "outboundUsersOn": "Activé",
    "outboundUsersOff": "Désactivé",
    "outboundUsersOnSaved": "L'onglet Appel est maintenant visible pour les utilisateurs.",
    "outboundUsersOffSaved": "L'onglet Appel est maintenant masqué pour les utilisateurs (admin uniquement).",
    "outboundCallIntro": "Importez un CSV, prévisualisez-le, enregistrez la campagne, confirmez le consentement, puis appuyez sur Démarrer. L'import n'appelle jamais personne. Les campagnes tournent en arrière-plan sur Cloudflare. Les appels sortants décrochés coûtent 20 crédits/minute (admin inclus), facturés au propriétaire de la campagne ; les appels occupés/sans réponse sont gratuits. Le solde Twilio paie aussi le coût réel de l'appel.",
    "outboundRate": "Tarif sortant : {rate} crédits/minute · solde : {balance} crédits",
    "outboundSubSetup": "Configuration de la campagne",
    "outboundSubCalls": "Appels et transcription",
    "outboundSubDocuments": "Documents",
    "outboundSubSetupMain": "Principal",
    "outboundDocsNote": "Documents d'information pour cette campagne uniquement — l'agent IA les utilise pour conseiller les clients lors des appels de cette campagne. Distincts des documents de connaissances du système ; chaque campagne a les siens. Max 10 documents, 300 000 caractères au total par campagne.",
    "outboundDocsCampaignLabel": "Documents pour",
    "outboundDocsNewCampaign": "Nouvelle campagne (non enregistrée) — {n} document(s)",
    "outboundDocsStagedNote": "Ces documents seront joints lorsque vous enregistrerez la campagne dans Configuration de campagne.",
    "outboundDocsEmpty": "Aucun document pour le moment. Téléversez un fichier ou collez du texte ci-dessous — l'agent l'utilisera pour conseiller les clients lors des appels de cette campagne.",
    "outboundDocsUploadLabel": "Téléverser un document (.md, .txt uniquement — max 512 Ko)",
    "outboundDocsBadType": "Seuls les fichiers .md et .txt peuvent être téléversés.",
    "outboundVoice": "Voix de l'agent IA",
    "outboundLanguage": "Langue de conseil",
    "outboundLanguageCsv": "Selon chaque contact du CSV",
    "outboundOneRunning": "Une seule campagne à la fois",
    "outboundLegendAdvised": "Conseillé",
    "outboundLegendNoAnswer": "Sans réponse",
    "outboundLegendWrong": "Mauvais numéro / échec",
    "outboundLegendLive": "Appel en cours",
    "outboundLegendQueued": "En attente",
    "outboundCallSummaryBtn": "Résumé → WhatsApp",
    "outboundSummarySent": "Résumé envoyé sur WhatsApp.",
    "outboundSummaryNoWhatsApp": "WhatsApp non lié : résumé affiché uniquement.",
    "outboundSummaryStopped": "Envoi WhatsApp arrêté après 3 échecs consécutifs : résumé affiché uniquement.",
    "outboundProgress": "Appelés {done}/{total} · {pct}%",
    "outboundProgressDone": "Terminé",
    "outboundResults": "Résultats",
    "outboundOutcomeClosed": "Conclu",
    "outboundOutcomeNeedsAdvice": "À conseiller",
    "outboundOutcomeRefused": "Refusé",
    "outboundOutcomeNoAnswer": "Sans réponse",
    "outboundOutcomeWrong": "Mauvais numéro",
    "outboundOutcomeVoicemail": "Messagerie",
    "outboundOutcomePending": "Pas encore appelé",
    "outboundOutcomeOther": "Autre",
    "outboundOutcomeAll": "Tous",
    "outboundEditing": "Modification de {name} : changez les réglages, importez un nouveau CSV pour remplacer les contacts, puis enregistrez.",
    "outboundVoiceNote": "Voix utilisée par l'agent IA pour conseiller les clients dans cette campagne.",
    "outboundVoiceDefault": "Voix par défaut du compte",
    "outboundDocsPasteName": "Nom du document",
    "outboundDocsPasteNamePh": "Ex. : Tarifs et promotions",
    "outboundDocsPasteText": "Texte du document",
    "outboundDocsPasteTextPh": "Collez les informations que l'agent doit utiliser pour conseiller les clients…",
    "outboundDocsAdd": "Ajouter le document",
    "outboundDocsDelete": "Supprimer le document",
    "outboundDocsView": "Voir le document",
    "outboundDocsViewAll": "Voir les documents",
    "outboundRuleView": "Voir le fichier de règles",
    "outboundDocsLoading": "Chargement du document…",
    "outboundDocsChars": "{n} caractères",
    "outboundDocsCount": "{n} document(s)",
    "outboundDocsAdded": "Document ajouté.",
    "outboundDocsDeleted": "Document supprimé.",
    "outboundDocsNeedNameText": "Saisissez d'abord le nom et le texte du document.",
    "outboundDocsTooLarge": "Le fichier du document dépasse 512 Ko.",
    "outboundDocsLimit": "Limite de documents atteinte : max 10 documents, 100 000 caractères chacun, 300 000 au total par campagne.",
    "outboundCampaignName": "Nom de la campagne",
    "outboundCampaignNamePh": "Rappels de rendez-vous",
    "outboundCallerNumber": "Numéro appelant (possédé)",
    "outboundFromLoading": "Chargement des numéros achetés…",
    "outboundFromEmpty": "Aucun numéro acheté trouvé. Achetez d'abord un numéro dans la configuration du téléphone.",
    "outboundFromAdmin": "Numéro admin",
    "outboundFromUser": "Numéro utilisateur",
    "outboundFromDefault": "par défaut",
    "outboundDefaultPurpose": "Objet par défaut",
    "outboundDefaultPurposePh": "confirmer le rendez-vous de demain",
    "outboundDefaultTimezone": "Fuseau horaire des numéros à appeler",
    "outboundTimezoneNote": "Fuseau horaire du pays / des numéros à appeler — pas votre fuseau. L'agent IA appelle la liste pendant la plage d'appel dans ce fuseau. Un fuseau dans la ligne CSV a priorité pour ce contact.",
    "outboundConcurrency": "Simultanéité (1–3)",
    "outboundMaxAttempts": "Tentatives max. (1–3)",
    "outboundDelayMin": "Gap between calls — min (seconds)",
    "outboundDelayMax": "Gap between calls — max (seconds, random)",
    "outboundDailyLimit": "Max conversations per day",
    "outboundDialsToday": "{dials}/{limit} conversations today",
    "outboundDailyLimitReached": "daily limit reached — resumes next day",
    "outboundWindowStart": "Début de la plage d'appel",
    "outboundWindowEnd": "Fin de la plage d'appel",
    "outboundCsvFile": "Fichier CSV (max. 512 Ko / 500 contacts)",
    "outboundCurrentFileNote": "previously uploaded file, choose a new file to replace it",
    "outboundContactsWord": "contacts",
    "outboundSampleCsv": "Télécharger un CSV d'exemple",
    "outboundPreviewCsv": "Prévisualiser le CSV",
    "outboundSaveCampaign": "Enregistrer la campagne (aucun appel pour l'instant)",
    "outboundNeedCsv": "Choose a CSV file and press Preview CSV before saving.",
    "outboundRefresh": "Actualiser",
    "outboundConsent": "Je confirme que chaque contact a un consentement valide ou une autre base légitime pour cet appel, et que les numéros désinscrits sont exclus.",
    "outboundCampaignsHeading": "Campagnes",
    "outboundLoadingCampaigns": "Chargement des campagnes…",
    "outboundCallsHeading": "Appels sortants et transcription",
    "outboundCallsNote": "Numéros appelés de la campagne sélectionnée. Choisissez un numéro pour voir sa transcription en direct ; elle se met à jour pendant la campagne.",
    "outboundCallsCampaign": "Campagne",
    "outboundNoCalledNumbers": "Aucun numéro appelé pour le moment.",
    "outboundLoadMore": "Load more",
    "outboundAttemptsMeta": "{attempts} tentative(s)",
    "outboundSearchCampaignsPh": "Rechercher par nom, statut ou numéro…",
    "outboundEdit": "Modifier",
    "outboundTestCall": "Test call",
    "outboundTestPhone": "Phone number to test (with country code)",
    "outboundTestNote": "The AI agent calls this number and advises exactly like the campaign. Charged 20 credits/minute like a real call.",
    "outboundTestCallBtn": "Call test now",
    "outboundTestCalling": "Calling test…",
    "outboundTestStarted": "Test call started to",
    "outboundSaveEdit": "Enregistrer",
    "outboundUpdated": "Campagne mise à jour.",
    "outboundNoSearchResults": "Aucune campagne ne correspond à la recherche.",
    "outboundPageInfo": "Page {page}/{pages} · {total} campagne(s)",
    "outboundNoCampaignSelected": "Aucune campagne sélectionnée.",
    "outboundNoTranscriptSelected": "Aucune transcription sortante sélectionnée.",
    "outboundPreviewSummary": "Aperçu : {valid} valides / {total} lignes · {errors} erreur(s) · {duplicates} doublon(s). Coût estimé si chaque appel dure 2 minutes : {cost} (environ {perMinute}/minute au total) · {credits} crédits à 20 crédits/minute. Aucun appel n'a été passé.",
    "outboundColRow": "Ligne",
    "outboundColName": "Nom",
    "outboundColPhone": "Téléphone",
    "outboundColLanguage": "Langue",
    "outboundColConsent": "Consentement",
    "outboundColTimezone": "Fuseau horaire",
    "outboundColPurposeNotes": "Objet / notes",
    "outboundColProblem": "Problème",
    "outboundColStatus": "Statut",
    "outboundColDuration": "Durée",
    "outboundColAttempts": "Tentatives",
    "outboundColResult": "Résultat",
    "outboundColPurposeError": "Objet / erreur",
    "outboundColActions": "Actions",
    "outboundAgentDefault": "(défaut de l'agent)",
    "outboundConsentBlank": "vide — confirmer avant Démarrer",
    "outboundYes": "oui",
    "outboundNo": "non",
    "outboundInferredDefault": "(fuseau de la campagne)",
    "outboundSelectContact": "Sélectionnez un numéro appelé à gauche pour voir sa transcription en direct.",
    "outboundTranscriptHead": "{name} · {phone} · {status} · {seconds}s · tentatives {attempts}",
    "outboundAnsweredBy": "répondu par {value}",
    "outboundNoTranscriptYet": "Pas encore de transcription pour cet appel.",
    "outboundSpeakerAgent": "Agent IA",
    "outboundSpeakerContact": "Contact",
    "outboundNoCampaigns": "Aucune campagne sortante pour l'instant. Importez et enregistrez un CSV pour en créer une.",
    "outboundCampaignMeta": "{status} · {total} contacts · depuis {from} · simultanéité {concurrency} · tentatives max. {attempts} · {window} ({timezone}) heure du destinataire · {counts} · est. 2 min/contact {cost} · {credits} crédits à 20 crédits/minute",
    "outboundViewCalls": "Voir les appels",
    "outboundStart": "Démarrer",
    "outboundResumeStart": "Reprendre / Démarrer",
    "outboundPause": "Pause",
    "outboundStop": "Arrêter",
    "outboundExportCsv": "Exporter CSV",
    "outboundDelete": "Supprimer",
    "outboundCancel": "Annuler",
    "outboundCanceled": "Annulé. Aucun changement n'a été fait.",
    "outboundTranscriptBtn": "Transcription",
    "outboundOptOut": "Désinscrire",
    "outboundConfirmOptOutMsg": "Ajouter {phone} à la liste de suppression/désinscription ?",
    "outboundConfirmOptOut": "Confirmer la désinscription",
    "outboundConfirmStartMsg": "Démarrer de vrais appels sortants IA pour « {name} » ? Coût estimé à 2 minutes/contact : {cost} et {credits} crédits à 20 crédits/minute (admin inclus). Les appels occupés/sans réponse sont gratuits ; le solde Twilio sera aussi débité.",
    "outboundConfirmStart": "Confirmer le démarrage des appels",
    "outboundConfirmStopMsg": "Arrêter la campagne « {name} » ? Les appels en file seront annulés et les appels actifs terminés.",
    "outboundConfirmDeleteMsg": "Supprimer la campagne « {name} » et ses transcriptions ?",
    "outboundConfirmStop": "Confirmer l'arrêt",
    "outboundConfirmDelete": "Confirmer la suppression",
    "outboundRequestFailed": "Échec de la requête ({status}).",
    "outboundAdminOnly": "Admin uniquement. Cet onglet Appeler n'est pas disponible pour ce compte.",
    "outboundLoading": "Chargement des campagnes sortantes…",
    "outboundLoaded": "{n} campagne(s) chargée(s).",
    "outboundSuppressed": "{phone} ajouté à la liste de suppression/désinscription.",
    "outboundExported": "CSV de résultats exporté pour tableur.",
    "outboundConsentRequired": "Cochez la confirmation de consentement / contact légitime avant Démarrer.",
    "outboundStarted": "Campagne démarrée. Elle continue sur Cloudflare même si vous fermez cette page.",
    "outboundActionDone": "Action sur la campagne terminée : {action}.",
    "outboundVerbPause": "pause",
    "outboundVerbStop": "arrêt",
    "outboundVerbDelete": "suppression",
    "outboundFileTooLarge": "Le fichier CSV dépasse 512 Ko.",
    "outboundLoadedFile": "{name} chargé.",
    "outboundChooseCsv": "Choisissez d'abord un fichier CSV.",
    "outboundPreviewReady": "Aperçu prêt. Vérifiez les lignes valides et les erreurs avant d'enregistrer.",
    "outboundSaved": "Campagne enregistrée."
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
    "maxDuration": "Max call seconds (60–1800)",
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
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "{n} Tag(e) übrig",
    "monthsDaysRemaining": "{months} Monat(e) und {days} Tag(e) übrig",
    "paidThroughExpired": "abgelaufen",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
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
    "tabMaintenance": "Wartung",
    "settingMenu": "Einstellungsmenü",
    "users": "Benutzer",
    "version": "Version",
    "your": "Ihr",
    "system": "System",
    "outboundCallTab": "Anrufen",
    "outboundCallTitle": "Anrufen — ausgehender KI-Agent (nur Admin)",
    "outboundCallTitleUsers": "Anruf — ausgehender KI-Agent",
    "outboundShowForUsers": "Anruf-Tab für Benutzer anzeigen",
    "outboundUsersOn": "Ein",
    "outboundUsersOff": "Aus",
    "outboundUsersOnSaved": "Der Anruf-Tab ist jetzt für Benutzer sichtbar.",
    "outboundUsersOffSaved": "Der Anruf-Tab ist jetzt für Benutzer ausgeblendet (nur Admin).",
    "outboundCallIntro": "Laden Sie eine CSV hoch, sehen Sie sie in der Vorschau, speichern Sie die Kampagne, bestätigen Sie die Einwilligung und drücken Sie dann Start. Hochladen ruft niemals jemanden an. Kampagnen laufen im Hintergrund auf Cloudflare. Beantwortete ausgehende Anrufe kosten 20 Credits/Minute (Admin inklusive), abgerechnet beim Kampagnenbesitzer; besetzte/unbeantwortete Anrufe sind kostenlos. Das Twilio-Guthaben zahlt auch die tatsächlichen Anrufkosten.",
    "outboundRate": "Ausgehender Tarif: {rate} Credits/Minute · Guthaben: {balance} Credits",
    "outboundSubSetup": "Kampagne einrichten",
    "outboundSubCalls": "Anrufe & Transkript",
    "outboundSubDocuments": "Dokumente",
    "outboundSubSetupMain": "Haupt",
    "outboundDocsNote": "Informationsdokumente nur für diese Kampagne — der KI-Agent nutzt sie, um Kunden in den Anrufen dieser Kampagne zu beraten. Getrennt von den System-Wissensdokumenten; jede Kampagne hat ihre eigenen. Max. 10 Dokumente, insgesamt 300.000 Zeichen pro Kampagne.",
    "outboundDocsCampaignLabel": "Dokumente für",
    "outboundDocsNewCampaign": "Neue Kampagne (noch nicht gespeichert) — {n} Dokument(e)",
    "outboundDocsStagedNote": "Diese Dokumente werden angehängt, wenn Sie die Kampagne in der Kampagneneinrichtung speichern.",
    "outboundDocsEmpty": "Noch keine Dokumente. Laden Sie eine Datei hoch oder fügen Sie unten Text ein — der Agent nutzt ihn zur Kundenberatung in den Anrufen dieser Kampagne.",
    "outboundDocsUploadLabel": "Dokument hochladen (nur .md, .txt — max. 512 KB)",
    "outboundDocsBadType": "Nur .md- und .txt-Dateien können hochgeladen werden.",
    "outboundVoice": "Stimme des KI-Agenten",
    "outboundLanguage": "Beratungssprache",
    "outboundLanguageCsv": "Je CSV-Kontakt",
    "outboundOneRunning": "Nur eine Kampagne gleichzeitig",
    "outboundLegendAdvised": "Beraten",
    "outboundLegendNoAnswer": "Keine Antwort",
    "outboundLegendWrong": "Falsche Nummer / Fehler",
    "outboundLegendLive": "Anruf läuft",
    "outboundLegendQueued": "Wartend",
    "outboundCallSummaryBtn": "Zusammenfassung → WhatsApp",
    "outboundSummarySent": "Zusammenfassung an WhatsApp gesendet.",
    "outboundSummaryNoWhatsApp": "WhatsApp nicht verknüpft — nur Anzeige.",
    "outboundSummaryStopped": "WhatsApp-Versand nach 3 Fehlern in Folge gestoppt — nur Anzeige.",
    "outboundProgress": "Angerufen {done}/{total} · {pct}%",
    "outboundProgressDone": "Abgeschlossen",
    "outboundResults": "Ergebnisse",
    "outboundOutcomeClosed": "Abgeschlossen",
    "outboundOutcomeNeedsAdvice": "Beratung nötig",
    "outboundOutcomeRefused": "Abgelehnt",
    "outboundOutcomeNoAnswer": "Keine Antwort",
    "outboundOutcomeWrong": "Falsche Nummer",
    "outboundOutcomeVoicemail": "Mailbox",
    "outboundOutcomePending": "Noch nicht angerufen",
    "outboundOutcomeOther": "Sonstige",
    "outboundOutcomeAll": "Alle",
    "outboundEditing": "{name} wird bearbeitet — Einstellungen ändern, neue CSV zum Ersetzen der Kontakte hochladen, dann speichern.",
    "outboundVoiceNote": "Stimme, mit der der KI-Agent Kunden in dieser Kampagne berät.",
    "outboundVoiceDefault": "Standardstimme des Kontos",
    "outboundDocsPasteName": "Dokumentname",
    "outboundDocsPasteNamePh": "z. B. Preisliste & Aktionen",
    "outboundDocsPasteText": "Dokumenttext",
    "outboundDocsPasteTextPh": "Fügen Sie die Informationen ein, die der Agent zur Kundenberatung nutzen soll…",
    "outboundDocsAdd": "Dokument hinzufügen",
    "outboundDocsDelete": "Dokument löschen",
    "outboundDocsView": "Dokument ansehen",
    "outboundDocsViewAll": "Dokumente ansehen",
    "outboundRuleView": "Regeldatei ansehen",
    "outboundDocsLoading": "Dokument wird geladen…",
    "outboundDocsChars": "{n} Zeichen",
    "outboundDocsCount": "{n} Dokument(e)",
    "outboundDocsAdded": "Dokument hinzugefügt.",
    "outboundDocsDeleted": "Dokument gelöscht.",
    "outboundDocsNeedNameText": "Geben Sie zuerst Dokumentname und Text ein.",
    "outboundDocsTooLarge": "Die Dokumentdatei ist größer als 512 KB.",
    "outboundDocsLimit": "Dokumentlimit erreicht: max. 10 Dokumente, je 100.000 Zeichen, insgesamt 300.000 pro Kampagne.",
    "outboundCampaignName": "Kampagnenname",
    "outboundCampaignNamePh": "Terminerinnerungen",
    "outboundCallerNumber": "Anrufernummer (eigene)",
    "outboundFromLoading": "Gekaufte Nummern werden geladen…",
    "outboundFromEmpty": "Keine gekauften Nummern gefunden. Kaufen Sie zuerst eine Nummer in der Telefoneinrichtung.",
    "outboundFromAdmin": "Admin-Nummer",
    "outboundFromUser": "Benutzernummer",
    "outboundFromDefault": "Standard",
    "outboundDefaultPurpose": "Standardzweck",
    "outboundDefaultPurposePh": "Termin morgen bestätigen",
    "outboundDefaultTimezone": "Zeitzone der anzurufenden Nummern",
    "outboundTimezoneNote": "Zeitzone des Landes / der anzurufenden Nummern — nicht Ihre Zeitzone. Der KI-Agent ruft die Liste innerhalb des Anruffenssters in dieser Zeitzone an. Eine Zeitzone in der CSV-Zeile hat für diesen Kontakt Vorrang.",
    "outboundConcurrency": "Parallelität (1–3)",
    "outboundMaxAttempts": "Max. Versuche (1–3)",
    "outboundDelayMin": "Gap between calls — min (seconds)",
    "outboundDelayMax": "Gap between calls — max (seconds, random)",
    "outboundDailyLimit": "Max conversations per day",
    "outboundDialsToday": "{dials}/{limit} conversations today",
    "outboundDailyLimitReached": "daily limit reached — resumes next day",
    "outboundWindowStart": "Beginn des Anruffensters",
    "outboundWindowEnd": "Ende des Anruffensters",
    "outboundCsvFile": "CSV-Datei (max. 512 KB / 500 Kontakte)",
    "outboundCurrentFileNote": "previously uploaded file, choose a new file to replace it",
    "outboundContactsWord": "contacts",
    "outboundSampleCsv": "Beispiel-CSV herunterladen",
    "outboundPreviewCsv": "CSV-Vorschau",
    "outboundSaveCampaign": "Kampagne speichern (noch keine Anrufe)",
    "outboundNeedCsv": "Choose a CSV file and press Preview CSV before saving.",
    "outboundRefresh": "Aktualisieren",
    "outboundConsent": "Ich bestätige, dass jeder Kontakt eine gültige Einwilligung oder eine andere legitime Grundlage für diesen Anruf hat und abgemeldete Nummern ausgeschlossen sind.",
    "outboundCampaignsHeading": "Kampagnen",
    "outboundLoadingCampaigns": "Kampagnen werden geladen…",
    "outboundCallsHeading": "Ausgehende Anrufe & Transkript",
    "outboundCallsNote": "Angerufene Nummern der ausgewählten Kampagne. Nummer wählen, um das Live-Transkript zu sehen; es aktualisiert sich während des Laufs.",
    "outboundCallsCampaign": "Kampagne",
    "outboundNoCalledNumbers": "Noch keine angerufenen Nummern.",
    "outboundLoadMore": "Load more",
    "outboundAttemptsMeta": "{attempts} Versuch(e)",
    "outboundSearchCampaignsPh": "Kampagnen nach Name, Status oder Nummer suchen…",
    "outboundEdit": "Bearbeiten",
    "outboundTestCall": "Test call",
    "outboundTestPhone": "Phone number to test (with country code)",
    "outboundTestNote": "The AI agent calls this number and advises exactly like the campaign. Charged 20 credits/minute like a real call.",
    "outboundTestCallBtn": "Call test now",
    "outboundTestCalling": "Calling test…",
    "outboundTestStarted": "Test call started to",
    "outboundSaveEdit": "Änderungen speichern",
    "outboundUpdated": "Kampagne aktualisiert.",
    "outboundNoSearchResults": "Keine Kampagne entspricht der Suche.",
    "outboundPageInfo": "Seite {page}/{pages} · {total} Kampagne(n)",
    "outboundNoCampaignSelected": "Keine Kampagne ausgewählt.",
    "outboundNoTranscriptSelected": "Kein ausgehendes Transkript ausgewählt.",
    "outboundPreviewSummary": "Vorschau: {valid} gültig / {total} Zeilen · {errors} Fehler · {duplicates} Duplikat(e). Geschätzte Kosten, wenn jeder Anruf 2 Minuten dauert: {cost} (ca. {perMinute}/Minute gesamt) · {credits} Credits bei 20 Credits/Minute. Es wurden keine Anrufe getätigt.",
    "outboundColRow": "Zeile",
    "outboundColName": "Name",
    "outboundColPhone": "Telefon",
    "outboundColLanguage": "Sprache",
    "outboundColConsent": "Einwilligung",
    "outboundColTimezone": "Zeitzone",
    "outboundColPurposeNotes": "Zweck / Notizen",
    "outboundColProblem": "Problem",
    "outboundColStatus": "Status",
    "outboundColDuration": "Dauer",
    "outboundColAttempts": "Versuche",
    "outboundColResult": "Ergebnis",
    "outboundColPurposeError": "Zweck / Fehler",
    "outboundColActions": "Aktionen",
    "outboundAgentDefault": "(Agent-Standard)",
    "outboundConsentBlank": "leer — vor Start bestätigen",
    "outboundYes": "ja",
    "outboundNo": "nein",
    "outboundInferredDefault": "(Kampagnen-Zeitzone)",
    "outboundSelectContact": "Wählen Sie links eine angerufene Nummer, um das Live-Transkript zu sehen.",
    "outboundTranscriptHead": "{name} · {phone} · {status} · {seconds}s · Versuche {attempts}",
    "outboundAnsweredBy": "beantwortet von {value}",
    "outboundNoTranscriptYet": "Noch kein Transkript für diesen Anruf.",
    "outboundSpeakerAgent": "KI-Agent",
    "outboundSpeakerContact": "Kontakt",
    "outboundNoCampaigns": "Noch keine ausgehenden Kampagnen. Laden Sie eine CSV hoch und speichern Sie sie, um eine zu erstellen.",
    "outboundCampaignMeta": "{status} · {total} Kontakte · von {from} · Parallelität {concurrency} · max. Versuche {attempts} · {window} ({timezone}) Empfängerzeit · {counts} · gesch. 2 Min./Kontakt {cost} · {credits} Credits bei 20 Credits/Minute",
    "outboundViewCalls": "Anrufe ansehen",
    "outboundStart": "Start",
    "outboundResumeStart": "Fortsetzen / Start",
    "outboundPause": "Pause",
    "outboundStop": "Stopp",
    "outboundExportCsv": "CSV exportieren",
    "outboundDelete": "Löschen",
    "outboundCancel": "Abbrechen",
    "outboundCanceled": "Abgebrochen. Es wurde nichts geändert.",
    "outboundTranscriptBtn": "Transkript",
    "outboundOptOut": "Abmelden",
    "outboundConfirmOptOutMsg": "{phone} zur Sperr-/Abmeldeliste hinzufügen?",
    "outboundConfirmOptOut": "Abmeldung bestätigen",
    "outboundConfirmStartMsg": "Echte ausgehende KI-Anrufe für „{name}“ starten? Geschätzte Kosten bei 2 Minuten/Kontakt: {cost} und {credits} Credits bei 20 Credits/Minute (Admin inklusive). Besetzte/unbeantwortete Anrufe sind kostenlos; das Twilio-Guthaben wird ebenfalls belastet.",
    "outboundConfirmStart": "Anrufstart bestätigen",
    "outboundConfirmStopMsg": "Kampagne „{name}“ stoppen? Wartende Anrufe werden abgebrochen und aktive Anrufe beendet.",
    "outboundConfirmDeleteMsg": "Kampagne „{name}“ und ihre Transkripte löschen?",
    "outboundConfirmStop": "Stopp bestätigen",
    "outboundConfirmDelete": "Löschen bestätigen",
    "outboundRequestFailed": "Anfrage fehlgeschlagen ({status}).",
    "outboundAdminOnly": "Nur Admin. Dieser Anrufen-Tab ist für dieses Konto nicht verfügbar.",
    "outboundLoading": "Ausgehende Kampagnen werden geladen…",
    "outboundLoaded": "{n} Kampagne(n) geladen.",
    "outboundSuppressed": "{phone} zur Sperr-/Abmeldeliste hinzugefügt.",
    "outboundExported": "Ergebnis-CSV für Tabellenkalkulation exportiert.",
    "outboundConsentRequired": "Setzen Sie vor Start das Häkchen für Einwilligung / legitimen Kontakt.",
    "outboundStarted": "Kampagne gestartet. Sie läuft auf Cloudflare weiter, auch wenn Sie diese Seite schließen.",
    "outboundActionDone": "Kampagnenaktion abgeschlossen: {action}.",
    "outboundVerbPause": "Pause",
    "outboundVerbStop": "Stopp",
    "outboundVerbDelete": "Löschung",
    "outboundFileTooLarge": "Die CSV-Datei ist größer als 512 KB.",
    "outboundLoadedFile": "{name} geladen.",
    "outboundChooseCsv": "Wählen Sie zuerst eine CSV-Datei.",
    "outboundPreviewReady": "Vorschau bereit. Prüfen Sie gültige Zeilen und Fehler vor dem Speichern.",
    "outboundSaved": "Kampagne gespeichert."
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
    "maxDuration": "Max call seconds (60–1800)",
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
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "restam {n} dia(s)",
    "monthsDaysRemaining": "restam {months} mês(es) e {days} dia(s)",
    "paidThroughExpired": "expirado",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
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
    "tabMaintenance": "Manutenção",
    "settingMenu": "Menu de configurações",
    "users": "Usuários",
    "version": "versão",
    "your": "Seu",
    "system": "Sistema",
    "outboundCallTab": "Ligar",
    "outboundCallTitle": "Ligar — agente de IA de saída (somente admin)",
    "outboundCallTitleUsers": "Chamada — agente de IA de saída",
    "outboundShowForUsers": "Mostrar guia Chamada para usuários",
    "outboundUsersOn": "Ligado",
    "outboundUsersOff": "Desligado",
    "outboundUsersOnSaved": "A guia Chamada agora está visível para os usuários.",
    "outboundUsersOffSaved": "A guia Chamada agora está oculta para os usuários (somente admin).",
    "outboundCallIntro": "Envie um CSV, visualize, salve a campanha, confirme o consentimento e pressione Iniciar. Enviar nunca liga para ninguém. As campanhas rodam em segundo plano na Cloudflare. Chamadas de saída atendidas custam 20 créditos/minuto (admin incluído), cobrados do dono da campanha; chamadas ocupadas/sem resposta são gratuitas. O saldo do Twilio também paga o custo real da chamada.",
    "outboundRate": "Tarifa de saída: {rate} créditos/minuto · saldo: {balance} créditos",
    "outboundSubSetup": "Configuração da campanha",
    "outboundSubCalls": "Chamadas e transcrição",
    "outboundSubDocuments": "Documentos",
    "outboundSubSetupMain": "Principal",
    "outboundDocsNote": "Documentos de informações apenas para esta campanha — o agente de IA os usa para orientar os clientes nas chamadas desta campanha. Separados dos documentos de conhecimento do sistema; cada campanha tem os seus. Máx. 10 documentos, 300.000 caracteres no total por campanha.",
    "outboundDocsCampaignLabel": "Documentos para",
    "outboundDocsNewCampaign": "Nova campanha (ainda não salva) — {n} documento(s)",
    "outboundDocsStagedNote": "Estes documentos serão anexados ao salvar a campanha em Configuração da campanha.",
    "outboundDocsEmpty": "Ainda não há documentos. Envie um arquivo ou cole texto abaixo — o agente o usará para orientar os clientes nas chamadas desta campanha.",
    "outboundDocsUploadLabel": "Enviar documento (somente .md, .txt — máx. 512 KB)",
    "outboundDocsBadType": "Somente arquivos .md e .txt podem ser enviados.",
    "outboundVoice": "Voz do agente de IA",
    "outboundLanguage": "Idioma de atendimento",
    "outboundLanguageCsv": "Por contato do CSV",
    "outboundOneRunning": "Apenas uma campanha por vez",
    "outboundLegendAdvised": "Atendido",
    "outboundLegendNoAnswer": "Sem resposta",
    "outboundLegendWrong": "Número errado / falha",
    "outboundLegendLive": "Chamando",
    "outboundLegendQueued": "Na fila",
    "outboundCallSummaryBtn": "Resumo → WhatsApp",
    "outboundSummarySent": "Resumo enviado ao WhatsApp.",
    "outboundSummaryNoWhatsApp": "WhatsApp não vinculado — apenas exibição.",
    "outboundSummaryStopped": "Envio por WhatsApp parado após 3 falhas seguidas — apenas exibição.",
    "outboundProgress": "Ligados {done}/{total} · {pct}%",
    "outboundProgressDone": "Concluído",
    "outboundResults": "Resultados",
    "outboundOutcomeClosed": "Fechado",
    "outboundOutcomeNeedsAdvice": "Precisa de atendimento",
    "outboundOutcomeRefused": "Recusado",
    "outboundOutcomeNoAnswer": "Sem resposta",
    "outboundOutcomeWrong": "Número errado",
    "outboundOutcomeVoicemail": "Caixa postal",
    "outboundOutcomePending": "Ainda não ligado",
    "outboundOutcomeOther": "Outro",
    "outboundOutcomeAll": "Todos",
    "outboundEditing": "Editando {name} — altere as configurações, envie um novo CSV para substituir os contatos e salve.",
    "outboundVoiceNote": "Voz que o agente de IA usa para aconselhar os clientes nesta campanha.",
    "outboundVoiceDefault": "Voz padrão da conta",
    "outboundDocsPasteName": "Nome do documento",
    "outboundDocsPasteNamePh": "Ex.: Tabela de preços e promoções",
    "outboundDocsPasteText": "Texto do documento",
    "outboundDocsPasteTextPh": "Cole as informações que o agente deve usar para orientar os clientes…",
    "outboundDocsAdd": "Adicionar documento",
    "outboundDocsDelete": "Excluir documento",
    "outboundDocsView": "Ver documento",
    "outboundDocsViewAll": "Ver documentos",
    "outboundRuleView": "Ver arquivo de regras",
    "outboundDocsLoading": "Carregando documento…",
    "outboundDocsChars": "{n} caracteres",
    "outboundDocsCount": "{n} documento(s)",
    "outboundDocsAdded": "Documento adicionado.",
    "outboundDocsDeleted": "Documento excluído.",
    "outboundDocsNeedNameText": "Primeiro insira o nome e o texto do documento.",
    "outboundDocsTooLarge": "O arquivo do documento é maior que 512 KB.",
    "outboundDocsLimit": "Limite de documentos atingido: máx. 10 documentos, 100.000 caracteres cada, 300.000 no total por campanha.",
    "outboundCampaignName": "Nome da campanha",
    "outboundCampaignNamePh": "Lembretes de compromisso",
    "outboundCallerNumber": "Número chamador (próprio)",
    "outboundFromLoading": "Carregando números comprados…",
    "outboundFromEmpty": "Nenhum número comprado encontrado. Compre um número primeiro nas configurações do telefone.",
    "outboundFromAdmin": "Número do admin",
    "outboundFromUser": "Número de usuário",
    "outboundFromDefault": "padrão",
    "outboundDefaultPurpose": "Finalidade padrão",
    "outboundDefaultPurposePh": "confirmar o compromisso de amanhã",
    "outboundDefaultTimezone": "Fuso horário dos números a ligar",
    "outboundTimezoneNote": "Fuso horário do país / dos números a ligar — não o seu fuso. O agente de IA liga para a lista dentro da janela de chamadas neste fuso. Um fuso na linha do CSV tem prioridade para esse contato.",
    "outboundConcurrency": "Simultaneidade (1–3)",
    "outboundMaxAttempts": "Tentativas máx. (1–3)",
    "outboundDelayMin": "Gap between calls — min (seconds)",
    "outboundDelayMax": "Gap between calls — max (seconds, random)",
    "outboundDailyLimit": "Max conversations per day",
    "outboundDialsToday": "{dials}/{limit} conversations today",
    "outboundDailyLimitReached": "daily limit reached — resumes next day",
    "outboundWindowStart": "Início da janela de chamadas",
    "outboundWindowEnd": "Fim da janela de chamadas",
    "outboundCsvFile": "Arquivo CSV (máx. 512 KB / 500 contatos)",
    "outboundCurrentFileNote": "previously uploaded file, choose a new file to replace it",
    "outboundContactsWord": "contacts",
    "outboundSampleCsv": "Baixar CSV de exemplo",
    "outboundPreviewCsv": "Pré-visualizar CSV",
    "outboundSaveCampaign": "Salvar campanha (sem chamadas ainda)",
    "outboundNeedCsv": "Choose a CSV file and press Preview CSV before saving.",
    "outboundRefresh": "Atualizar",
    "outboundConsent": "Confirmo que cada contato tem consentimento válido ou outra base legítima para esta chamada, e que números que optaram por sair estão excluídos.",
    "outboundCampaignsHeading": "Campanhas",
    "outboundLoadingCampaigns": "Carregando campanhas…",
    "outboundCallsHeading": "Chamadas de saída e transcrição",
    "outboundCallsNote": "Números chamados da campanha selecionada. Escolha um número para ver a transcrição ao vivo; atualiza enquanto a campanha roda.",
    "outboundCallsCampaign": "Campanha",
    "outboundNoCalledNumbers": "Nenhum número chamado ainda.",
    "outboundLoadMore": "Load more",
    "outboundAttemptsMeta": "{attempts} tentativa(s)",
    "outboundSearchCampaignsPh": "Buscar campanhas por nome, status ou número…",
    "outboundEdit": "Editar",
    "outboundTestCall": "Test call",
    "outboundTestPhone": "Phone number to test (with country code)",
    "outboundTestNote": "The AI agent calls this number and advises exactly like the campaign. Charged 20 credits/minute like a real call.",
    "outboundTestCallBtn": "Call test now",
    "outboundTestCalling": "Calling test…",
    "outboundTestStarted": "Test call started to",
    "outboundSaveEdit": "Salvar alterações",
    "outboundUpdated": "Campanha atualizada.",
    "outboundNoSearchResults": "Nenhuma campanha corresponde à busca.",
    "outboundPageInfo": "Página {page}/{pages} · {total} campanha(s)",
    "outboundNoCampaignSelected": "Nenhuma campanha selecionada.",
    "outboundNoTranscriptSelected": "Nenhuma transcrição de saída selecionada.",
    "outboundPreviewSummary": "Pré-visualização: {valid} válidas / {total} linhas · {errors} erro(s) · {duplicates} duplicado(s). Custo estimado se cada chamada durar 2 minutos: {cost} (cerca de {perMinute}/minuto no total) · {credits} créditos a 20 créditos/minuto. Nenhuma chamada foi feita.",
    "outboundColRow": "Linha",
    "outboundColName": "Nome",
    "outboundColPhone": "Telefone",
    "outboundColLanguage": "Idioma",
    "outboundColConsent": "Consentimento",
    "outboundColTimezone": "Fuso horário",
    "outboundColPurposeNotes": "Finalidade / notas",
    "outboundColProblem": "Problema",
    "outboundColStatus": "Status",
    "outboundColDuration": "Duração",
    "outboundColAttempts": "Tentativas",
    "outboundColResult": "Resultado",
    "outboundColPurposeError": "Finalidade / erro",
    "outboundColActions": "Ações",
    "outboundAgentDefault": "(padrão do agente)",
    "outboundConsentBlank": "em branco — confirme antes de Iniciar",
    "outboundYes": "sim",
    "outboundNo": "não",
    "outboundInferredDefault": "(fuso da campanha)",
    "outboundSelectContact": "Selecione um número chamado à esquerda para ver a transcrição ao vivo.",
    "outboundTranscriptHead": "{name} · {phone} · {status} · {seconds}s · tentativas {attempts}",
    "outboundAnsweredBy": "atendido por {value}",
    "outboundNoTranscriptYet": "Ainda não há transcrição para esta chamada.",
    "outboundSpeakerAgent": "Agente de IA",
    "outboundSpeakerContact": "Contato",
    "outboundNoCampaigns": "Ainda não há campanhas de saída. Envie e salve um CSV para criar uma.",
    "outboundCampaignMeta": "{status} · {total} contatos · de {from} · simultaneidade {concurrency} · tentativas máx. {attempts} · {window} ({timezone}) horário do destinatário · {counts} · est. 2 min/contato {cost} · {credits} créditos a 20 créditos/minuto",
    "outboundViewCalls": "Ver chamadas",
    "outboundStart": "Iniciar",
    "outboundResumeStart": "Retomar / Iniciar",
    "outboundPause": "Pausar",
    "outboundStop": "Parar",
    "outboundExportCsv": "Exportar CSV",
    "outboundDelete": "Excluir",
    "outboundCancel": "Cancelar",
    "outboundCanceled": "Cancelado. Nenhuma alteração foi feita.",
    "outboundTranscriptBtn": "Transcrição",
    "outboundOptOut": "Cancelar recebimento",
    "outboundConfirmOptOutMsg": "Adicionar {phone} à lista de supressão/cancelamento?",
    "outboundConfirmOptOut": "Confirmar cancelamento",
    "outboundConfirmStartMsg": "Iniciar chamadas reais de saída com IA para “{name}”? Custo estimado a 2 minutos/contato: {cost} e {credits} créditos a 20 créditos/minuto (admin incluído). Chamadas ocupadas/sem resposta são gratuitas; o saldo do Twilio também será cobrado.",
    "outboundConfirmStart": "Confirmar início das chamadas",
    "outboundConfirmStopMsg": "Parar a campanha “{name}”? Chamadas na fila serão canceladas e chamadas ativas serão encerradas.",
    "outboundConfirmDeleteMsg": "Excluir a campanha “{name}” e suas transcrições?",
    "outboundConfirmStop": "Confirmar parada",
    "outboundConfirmDelete": "Confirmar exclusão",
    "outboundRequestFailed": "Solicitação falhou ({status}).",
    "outboundAdminOnly": "Somente admin. Esta guia Ligar não está disponível para esta conta.",
    "outboundLoading": "Carregando campanhas de saída…",
    "outboundLoaded": "{n} campanha(s) carregada(s).",
    "outboundSuppressed": "{phone} adicionado à lista de supressão/cancelamento.",
    "outboundExported": "CSV de resultados exportado para planilha.",
    "outboundConsentRequired": "Marque a confirmação de consentimento / contato legítimo antes de Iniciar.",
    "outboundStarted": "Campanha iniciada. Ela continua rodando na Cloudflare mesmo se você fechar esta página.",
    "outboundActionDone": "Ação da campanha concluída: {action}.",
    "outboundVerbPause": "pausa",
    "outboundVerbStop": "parada",
    "outboundVerbDelete": "exclusão",
    "outboundFileTooLarge": "O arquivo CSV é maior que 512 KB.",
    "outboundLoadedFile": "{name} carregado.",
    "outboundChooseCsv": "Escolha um arquivo CSV primeiro.",
    "outboundPreviewReady": "Pré-visualização pronta. Revise linhas válidas e erros antes de salvar.",
    "outboundSaved": "Campanha salva."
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
    "maxDuration": "Max call seconds (60–1800)",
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
    "termLabel": "Rental term",
    "termMonthsOption": "{n} month(s)",
    "termYearOption": "12 months (1 year)",
    "termTotal": "{monthly} credits/month × {months} = {total} credits total · paid through {date}",
    "termTotalAdmin": "Admin: no credits deducted · term {months} month(s) · paid through {date}",
    "termTotalYear": "{monthly} credits/month × 12 = {list} credits · yearly discount: pay 10 months, 2 months free → {total} credits total (save {saved}) · paid through {date}",
    "termTotalAdminYear": "Admin: no credits deducted · term 12 months (1 year) · yearly discount: pay 10 months, 2 months free · {list} → {total} credits (save {saved}) · paid through {date}",
    "termYearDiscountNote": "Yearly discount: pay 10 months, 2 months free",
    "paidThrough": "Paid through",
    "monthsRemaining": "{n} month(s) remaining",
    "daysRemaining": "{n} दिन शेष",
    "monthsDaysRemaining": "{months} महीने {days} दिन शेष",
    "paidThroughExpired": "समाप्त",
    "extendNumber": "Extend",
    "extendConfirm": "Extend {number} by {months} month(s) for {total} credits?",
    "extendedOk": "Extended. Paid through {date}.",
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
    "tabMaintenance": "रखरखाव",
    "settingMenu": "सेटिंग मेनू",
    "users": "उपयोगकर्ता",
    "version": "संस्करण",
    "your": "आपका",
    "system": "सिस्टम",
    "outboundCallTab": "कॉल",
    "outboundCallTitle": "कॉल — आउटबाउंड AI एजेंट (केवल एडमिन)",
    "outboundCallTitleUsers": "कॉल — आउटबाउंड AI एजेंट",
    "outboundShowForUsers": "उपयोगकर्ताओं को कॉल टैब दिखाएं",
    "outboundUsersOn": "चालू",
    "outboundUsersOff": "बंद",
    "outboundUsersOnSaved": "कॉल टैब अब उपयोगकर्ताओं को दिख रहा है।",
    "outboundUsersOffSaved": "कॉल टैब अब उपयोगकर्ताओं से छिपा है (केवल एडमिन)।",
    "outboundCallIntro": "CSV अपलोड करें, उसका पूर्वावलोकन देखें, कैंपेन सहेजें, सहमति की पुष्टि करें, फिर शुरू दबाएँ। अपलोड करने से कभी किसी को कॉल नहीं जाती। कैंपेन Cloudflare पर पृष्ठभूमि में चलते हैं। उत्तर दी गई आउटबाउंड कॉल की लागत 20 क्रेडिट/मिनट है (एडमिन सहित), जो कैंपेन मालिक से ली जाती है; व्यस्त/उत्तर न मिली कॉल मुफ़्त हैं। Twilio बैलेंस असली कॉल लागत भी देता है।",
    "outboundRate": "आउटबाउंड दर: {rate} क्रेडिट/मिनट · बैलेंस: {balance} क्रेडिट",
    "outboundSubSetup": "कैंपेन सेटअप",
    "outboundSubCalls": "कॉल और ट्रांसक्रिप्ट",
    "outboundSubDocuments": "दस्तावेज़",
    "outboundSubSetupMain": "मुख्य",
    "outboundDocsNote": "केवल इस अभियान के लिए जानकारी दस्तावेज़ — AI एजेंट इस अभियान की कॉल पर ग्राहकों को सलाह देने के लिए इनका उपयोग करता है। सिस्टम ज्ञान दस्तावेज़ों से अलग; हर अभियान का अपना सेट होता है। अधिकतम 10 दस्तावेज़, प्रति अभियान कुल 300,000 अक्षर।",
    "outboundDocsCampaignLabel": "दस्तावेज़ किसके लिए",
    "outboundDocsNewCampaign": "नया अभियान (अभी सहेजा नहीं) — {n} दस्तावेज़",
    "outboundDocsStagedNote": "कैंपेन सेटअप में अभियान सहेजने पर ये दस्तावेज़ जुड़ जाएंगे।",
    "outboundDocsEmpty": "अभी कोई दस्तावेज़ नहीं है। फ़ाइल अपलोड करें या नीचे टेक्स्ट पेस्ट करें — एजेंट इस अभियान की कॉल पर ग्राहकों को सलाह देने में इसका उपयोग करेगा।",
    "outboundDocsUploadLabel": "दस्तावेज़ अपलोड करें (केवल .md, .txt — अधिकतम 512 KB)",
    "outboundDocsBadType": "केवल .md और .txt फ़ाइलें अपलोड की जा सकती हैं।",
    "outboundVoice": "AI एजेंट की आवाज़",
    "outboundLanguage": "परामर्श भाषा",
    "outboundLanguageCsv": "CSV संपर्क के अनुसार",
    "outboundOneRunning": "एक समय में केवल एक कैंपेन चल सकता है",
    "outboundLegendAdvised": "बात हो गई",
    "outboundLegendNoAnswer": "उत्तर नहीं",
    "outboundLegendWrong": "गलत नंबर / विफल",
    "outboundLegendLive": "कॉल चल रही है",
    "outboundLegendQueued": "कतार में",
    "outboundCallSummaryBtn": "कॉल सारांश → WhatsApp",
    "outboundSummarySent": "कॉल सारांश WhatsApp पर भेजा गया।",
    "outboundSummaryNoWhatsApp": "WhatsApp लिंक नहीं — केवल सारांश दिखाया गया।",
    "outboundSummaryStopped": "WhatsApp भेजना लगातार 3 विफलताओं के बाद बंद — केवल सारांश दिखाया गया।",
    "outboundProgress": "कॉल किए {done}/{total} · {pct}%",
    "outboundProgressDone": "पूर्ण",
    "outboundResults": "परिणाम",
    "outboundOutcomeClosed": "डील पक्की",
    "outboundOutcomeNeedsAdvice": "परामर्श चाहिए",
    "outboundOutcomeRefused": "मना किया",
    "outboundOutcomeNoAnswer": "उत्तर नहीं",
    "outboundOutcomeWrong": "गलत नंबर",
    "outboundOutcomeVoicemail": "वॉइसमेल",
    "outboundOutcomePending": "अभी कॉल नहीं",
    "outboundOutcomeOther": "अन्य",
    "outboundOutcomeAll": "सभी",
    "outboundEditing": "{name} संपादित हो रहा है — सेटिंग बदलें, संपर्क बदलने के लिए नया CSV अपलोड करें, फिर सहेजें।",
    "outboundVoiceNote": "इस कैंपेन में ग्राहकों को सलाह देने के लिए AI एजेंट की आवाज़।",
    "outboundVoiceDefault": "खाते की डिफ़ॉल्ट आवाज़",
    "outboundDocsPasteName": "दस्तावेज़ का नाम",
    "outboundDocsPasteNamePh": "उदा. मूल्य सूची और ऑफ़र",
    "outboundDocsPasteText": "दस्तावेज़ टेक्स्ट",
    "outboundDocsPasteTextPh": "वह जानकारी पेस्ट करें जो एजेंट ग्राहकों को सलाह देने में उपयोग करे…",
    "outboundDocsAdd": "दस्तावेज़ जोड़ें",
    "outboundDocsDelete": "दस्तावेज़ हटाएँ",
    "outboundDocsView": "दस्तावेज़ देखें",
    "outboundDocsViewAll": "दस्तावेज़ देखें",
    "outboundRuleView": "नियम फ़ाइल देखें",
    "outboundDocsLoading": "दस्तावेज़ लोड हो रहा है…",
    "outboundDocsChars": "{n} अक्षर",
    "outboundDocsCount": "{n} दस्तावेज़",
    "outboundDocsAdded": "दस्तावेज़ जुड़ गया।",
    "outboundDocsDeleted": "दस्तावेज़ हट गया।",
    "outboundDocsNeedNameText": "पहले दस्तावेज़ का नाम और टेक्स्ट दर्ज करें।",
    "outboundDocsTooLarge": "दस्तावेज़ फ़ाइल 512 KB से बड़ी है।",
    "outboundDocsLimit": "दस्तावेज़ सीमा पूरी हो गई: अधिकतम 10 दस्तावेज़, प्रत्येक 100,000 अक्षर, प्रति अभियान कुल 300,000।",
    "outboundCampaignName": "कैंपेन का नाम",
    "outboundCampaignNamePh": "अपॉइंटमेंट रिमाइंडर",
    "outboundCallerNumber": "कॉलर नंबर (अपना)",
    "outboundFromLoading": "खरीदे गए नंबर लोड हो रहे हैं…",
    "outboundFromEmpty": "कोई खरीदा गया नंबर नहीं मिला। पहले फ़ोन सेटअप में नंबर खरीदें।",
    "outboundFromAdmin": "एडमिन नंबर",
    "outboundFromUser": "उपयोगकर्ता नंबर",
    "outboundFromDefault": "डिफ़ॉल्ट",
    "outboundDefaultPurpose": "डिफ़ॉल्ट उद्देश्य",
    "outboundDefaultPurposePh": "कल की अपॉइंटमेंट की पुष्टि करें",
    "outboundDefaultTimezone": "कॉल किए जाने वाले नंबरों का समय क्षेत्र",
    "outboundTimezoneNote": "कॉल किए जाने वाले देश/नंबरों का समय क्षेत्र — आपका समय क्षेत्र नहीं। AI एजेंट इस समय क्षेत्र की कॉलिंग विंडो में सूची को कॉल करता है। CSV पंक्ति में दिया समय क्षेत्र उस संपर्क के लिए प्राथमिक है।",
    "outboundConcurrency": "एक साथ कॉल (1–3)",
    "outboundMaxAttempts": "अधिकतम प्रयास (1–3)",
    "outboundDelayMin": "Gap between calls — min (seconds)",
    "outboundDelayMax": "Gap between calls — max (seconds, random)",
    "outboundDailyLimit": "Max conversations per day",
    "outboundDialsToday": "{dials}/{limit} conversations today",
    "outboundDailyLimitReached": "daily limit reached — resumes next day",
    "outboundWindowStart": "कॉल विंडो शुरू",
    "outboundWindowEnd": "कॉल विंडो समाप्त",
    "outboundCsvFile": "CSV फ़ाइल (अधिकतम 512 KB / 500 संपर्क)",
    "outboundCurrentFileNote": "previously uploaded file, choose a new file to replace it",
    "outboundContactsWord": "contacts",
    "outboundSampleCsv": "नमूना CSV डाउनलोड करें",
    "outboundPreviewCsv": "CSV पूर्वावलोकन",
    "outboundSaveCampaign": "कैंपेन सहेजें (अभी कोई कॉल नहीं)",
    "outboundNeedCsv": "Choose a CSV file and press Preview CSV before saving.",
    "outboundRefresh": "रीफ़्रेश करें",
    "outboundConsent": "मैं पुष्टि करता हूँ कि हर संपर्क के पास इस कॉल के लिए वैध सहमति या अन्य वैध आधार है, और ऑप्ट-आउट नंबर बाहर रखे गए हैं।",
    "outboundCampaignsHeading": "कैंपेन",
    "outboundLoadingCampaigns": "कैंपेन लोड हो रहे हैं…",
    "outboundCallsHeading": "आउटबाउंड कॉल और ट्रांसक्रिप्ट",
    "outboundCallsNote": "चुने गए कैंपेन के कॉल किए गए नंबर। लाइव ट्रांसक्रिप्ट देखने के लिए नंबर चुनें; कैंपेन चलते समय यह अपडेट होता है।",
    "outboundCallsCampaign": "कैंपेन",
    "outboundNoCalledNumbers": "अभी कोई कॉल किया गया नंबर नहीं।",
    "outboundLoadMore": "Load more",
    "outboundAttemptsMeta": "{attempts} प्रयास",
    "outboundSearchCampaignsPh": "नाम, स्थिति या नंबर से कैंपेन खोजें…",
    "outboundEdit": "संपादित करें",
    "outboundTestCall": "Test call",
    "outboundTestPhone": "Phone number to test (with country code)",
    "outboundTestNote": "The AI agent calls this number and advises exactly like the campaign. Charged 20 credits/minute like a real call.",
    "outboundTestCallBtn": "Call test now",
    "outboundTestCalling": "Calling test…",
    "outboundTestStarted": "Test call started to",
    "outboundSaveEdit": "बदलाव सहेजें",
    "outboundUpdated": "कैंपेन अपडेट हुआ।",
    "outboundNoSearchResults": "खोज से मेल खाने वाला कोई कैंपेन नहीं।",
    "outboundPageInfo": "पेज {page}/{pages} · {total} कैंपेन",
    "outboundNoCampaignSelected": "कोई कैंपेन नहीं चुना गया।",
    "outboundNoTranscriptSelected": "कोई आउटबाउंड ट्रांसक्रिप्ट नहीं चुना गया।",
    "outboundPreviewSummary": "पूर्वावलोकन: {valid} मान्य / {total} पंक्तियाँ · {errors} त्रुटि · {duplicates} डुप्लिकेट। यदि हर कॉल 2 मिनट चले तो अनुमानित लागत: {cost} (कुल लगभग {perMinute}/मिनट) · 20 क्रेडिट/मिनट पर {credits} क्रेडिट। अभी कोई कॉल नहीं की गई है।",
    "outboundColRow": "पंक्ति",
    "outboundColName": "नाम",
    "outboundColPhone": "फ़ोन",
    "outboundColLanguage": "भाषा",
    "outboundColConsent": "सहमति",
    "outboundColTimezone": "समय क्षेत्र",
    "outboundColPurposeNotes": "उद्देश्य / नोट्स",
    "outboundColProblem": "समस्या",
    "outboundColStatus": "स्थिति",
    "outboundColDuration": "अवधि",
    "outboundColAttempts": "प्रयास",
    "outboundColResult": "परिणाम",
    "outboundColPurposeError": "उद्देश्य / त्रुटि",
    "outboundColActions": "कार्रवाई",
    "outboundAgentDefault": "(एजेंट डिफ़ॉल्ट)",
    "outboundConsentBlank": "खाली — शुरू से पहले पुष्टि करें",
    "outboundYes": "हाँ",
    "outboundNo": "नहीं",
    "outboundInferredDefault": "(कैंपेन समय क्षेत्र)",
    "outboundSelectContact": "लाइव ट्रांसक्रिप्ट देखने के लिए बाईं ओर कॉल किया गया नंबर चुनें।",
    "outboundTranscriptHead": "{name} · {phone} · {status} · {seconds}s · प्रयास {attempts}",
    "outboundAnsweredBy": "उत्तर दिया: {value}",
    "outboundNoTranscriptYet": "इस कॉल का ट्रांसक्रिप्ट अभी नहीं है।",
    "outboundSpeakerAgent": "AI एजेंट",
    "outboundSpeakerContact": "संपर्क",
    "outboundNoCampaigns": "अभी कोई आउटबाउंड कैंपेन नहीं है। बनाने के लिए CSV अपलोड करके सहेजें।",
    "outboundCampaignMeta": "{status} · {total} संपर्क · {from} से · एक साथ {concurrency} · अधिकतम प्रयास {attempts} · {window} ({timezone}) प्राप्तकर्ता समय · {counts} · अनुमान 2 मिनट/संपर्क {cost} · 20 क्रेडिट/मिनट पर {credits} क्रेडिट",
    "outboundViewCalls": "कॉल देखें",
    "outboundStart": "शुरू करें",
    "outboundResumeStart": "फिर शुरू / शुरू करें",
    "outboundPause": "रोकें",
    "outboundStop": "बंद करें",
    "outboundExportCsv": "CSV निर्यात करें",
    "outboundDelete": "हटाएँ",
    "outboundCancel": "रद्द करें",
    "outboundCanceled": "रद्द किया गया। कोई बदलाव नहीं हुआ।",
    "outboundTranscriptBtn": "ट्रांसक्रिप्ट",
    "outboundOptOut": "ऑप्ट आउट",
    "outboundConfirmOptOutMsg": "{phone} को दमन/ऑप्ट-आउट सूची में जोड़ें?",
    "outboundConfirmOptOut": "ऑप्ट आउट की पुष्टि करें",
    "outboundConfirmStartMsg": "“{name}” के लिए असली AI आउटबाउंड कॉल शुरू करें? 2 मिनट/संपर्क पर अनुमानित लागत: {cost} और 20 क्रेडिट/मिनट (एडमिन सहित) पर {credits} क्रेडिट। व्यस्त/उत्तर न मिली कॉल मुफ़्त हैं; Twilio बैलेंस से भी शुल्क लगेगा।",
    "outboundConfirmStart": "कॉल शुरू करने की पुष्टि करें",
    "outboundConfirmStopMsg": "कैंपेन “{name}” बंद करें? कतार में कॉल रद्द हो जाएँगी और सक्रिय कॉल समाप्त हो जाएँगी।",
    "outboundConfirmDeleteMsg": "कैंपेन “{name}” और उसके ट्रांसक्रिप्ट हटाएँ?",
    "outboundConfirmStop": "बंद करने की पुष्टि करें",
    "outboundConfirmDelete": "हटाने की पुष्टि करें",
    "outboundRequestFailed": "अनुरोध विफल ({status})।",
    "outboundAdminOnly": "केवल एडमिन। यह कॉल टैब इस खाते के लिए उपलब्ध नहीं है।",
    "outboundLoading": "आउटबाउंड कैंपेन लोड हो रहे हैं…",
    "outboundLoaded": "{n} कैंपेन लोड हुए।",
    "outboundSuppressed": "{phone} दमन/ऑप्ट-आउट सूची में जोड़ा गया।",
    "outboundExported": "स्प्रेडशीट के लिए परिणाम CSV निर्यात किया गया।",
    "outboundConsentRequired": "शुरू से पहले सहमति / वैध संपर्क पुष्टि पर टिक करें।",
    "outboundStarted": "कैंपेन शुरू हो गया। यह पृष्ठ बंद करने पर भी Cloudflare पर चलता रहेगा।",
    "outboundActionDone": "कैंपेन का {action} पूरा हुआ।",
    "outboundVerbPause": "विराम",
    "outboundVerbStop": "समापन",
    "outboundVerbDelete": "विलोपन",
    "outboundFileTooLarge": "CSV फ़ाइल 512 KB से बड़ी है।",
    "outboundLoadedFile": "{name} लोड हुआ।",
    "outboundChooseCsv": "पहले CSV फ़ाइल चुनें।",
    "outboundPreviewReady": "पूर्वावलोकन तैयार है। सहेजने से पहले मान्य पंक्तियाँ और त्रुटियाँ देखें।",
    "outboundSaved": "कैंपेन सहेजा गया।"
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
  // Switching language must never move the user to another tab or
  // sub-section: snapshot the current place, restore it at the end.
  const keepTab = document.querySelector(
    '.tabbar [role=tab][aria-selected="true"]')?.dataset.tab;
  const keepPhone = typeof phoneSection !== "undefined" ? phoneSection : null;
  const keepKnowledge = typeof knowledgeSection !== "undefined"
    ? knowledgeSection : null;
  const keepSetting = typeof settingSection !== "undefined"
    ? settingSection : null;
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
  for (const el of document.querySelectorAll("[data-i18n-title]")) {
    el.setAttribute("title", t(el.dataset.i18nTitle));
  }
  document.getElementById("lang-label").textContent = uiLang.toUpperCase();
  for (const item of document.querySelectorAll(".lang-item")) {
    item.setAttribute("aria-checked", String(item.dataset.lang === uiLang));
  }
  renderStatus();
  renderNumberCreditNotice();
  if (typeof renderSmsInbox === "function") renderSmsInbox();
  if (typeof renderOutboundPreview === "function") renderOutboundPreview();
  if (typeof renderOutboundState === "function") renderOutboundState();
  if (typeof renderOutboundStatus === "function") renderOutboundStatus();
  if (typeof renderOutboundFromOptions === "function") renderOutboundFromOptions();
  if (typeof renderOutboundUserToggle === "function") renderOutboundUserToggle();
  if (typeof renderOutboundDocuments === "function") renderOutboundDocuments();
  if (typeof selectOutboundSubTab === "function" &&
      typeof outboundSubTab !== "undefined") {
    selectOutboundSubTab(outboundSubTab, false);
  }
  if (typeof selectOutboundSetupSubTab === "function" &&
      typeof outboundSetupSubTab !== "undefined") {
    selectOutboundSetupSubTab(outboundSetupSubTab, false);
  }
  if (typeof updateSmsCounter === "function") updateSmsCounter();
  if (typeof refreshEmailLanguage === "function") refreshEmailLanguage();
  renderAll();
  renderKnowledgeAccess();
  renderKnowledgeDynamic("user");
  renderKnowledgeDynamic("system");
  if (typeof renderChatDocList === "function") renderChatDocList();
  if (typeof syncMobileMenu === "function") syncMobileMenu();
  if (keepTab === "billing" && typeof loadBilling === "function") loadBilling();
  // Restore the exact tab + sub-sections the user was on.
  const nowTab = document.querySelector(
    '.tabbar [role=tab][aria-selected="true"]')?.dataset.tab;
  if (keepTab && nowTab !== keepTab &&
      typeof activateTab === "function") activateTab(keepTab, false);
  if (keepPhone && typeof selectPhoneSection === "function" &&
      phoneSection !== keepPhone) selectPhoneSection(keepPhone, false);
  if (keepKnowledge && typeof selectKnowledgeSection === "function" &&
      knowledgeSection !== keepKnowledge) {
    selectKnowledgeSection(keepKnowledge, false, null, false);
  }
  if (keepSetting && typeof selectSettingSection === "function" &&
      settingSection !== keepSetting) {
    selectSettingSection(keepSetting, false, false);
  } else if (keepSetting === "chat" &&
      typeof selectChatSubtab === "function" &&
      typeof chatSubTab !== "undefined") {
    // Already on Chat: re-run so the restored sub-tab loads its
    // data once the admin role is known (WhatsApp 6868 customers).
    selectChatSubtab(chatSubTab);
  }
}

function bucket(callSid) {
  let b = sessions.get(callSid);
  if (!b) {
    b = { meta: null, bubbles: [] };
    sessions.set(callSid, b);
  }
  return b;
}

// Timezone of the called number's country (auto by dialing code;
// US/CA refined by area code), so call times read in the number's
// local time for every country.
const COUNTRY_TZ = {
  "84": "Asia/Ho_Chi_Minh", "44": "Europe/London", "61": "Australia/Sydney",
  "49": "Europe/Berlin", "33": "Europe/Paris", "65": "Asia/Singapore",
  "81": "Asia/Tokyo", "82": "Asia/Seoul", "86": "Asia/Shanghai",
  "91": "Asia/Kolkata", "971": "Asia/Dubai", "234": "Africa/Lagos",
  "92": "Asia/Karachi", "55": "America/Sao_Paulo", "34": "Europe/Madrid",
  "39": "Europe/Rome", "31": "Europe/Amsterdam", "46": "Europe/Stockholm",
  "47": "Europe/Oslo", "45": "Europe/Copenhagen", "358": "Europe/Helsinki",
  "48": "Europe/Warsaw", "90": "Europe/Istanbul", "966": "Asia/Riyadh",
  "62": "Asia/Jakarta", "66": "Asia/Bangkok", "60": "Asia/Kuala_Lumpur",
  "63": "Asia/Manila", "852": "Asia/Hong_Kong", "886": "Asia/Taipei",
  "64": "Pacific/Auckland", "27": "Africa/Johannesburg", "52": "America/Mexico_City",
  "54": "America/Argentina/Buenos_Aires", "56": "America/Santiago",
  "57": "America/Bogota", "51": "America/Lima", "353": "Europe/Dublin",
  "41": "Europe/Zurich", "43": "Europe/Vienna", "32": "Europe/Brussels",
  "351": "Europe/Lisbon", "30": "Europe/Athens", "420": "Europe/Prague",
  "36": "Europe/Budapest", "380": "Europe/Kyiv", "972": "Asia/Jerusalem",
  "20": "Africa/Cairo", "254": "Africa/Nairobi", "212": "Africa/Casablanca",
};
const NANP_TZ = { // area code -> timezone (common US/CA)
  "747": "America/Los_Angeles", "213": "America/Los_Angeles", "310": "America/Los_Angeles",
  "415": "America/Los_Angeles", "628": "America/Los_Angeles", "206": "America/Los_Angeles",
  "702": "America/Los_Angeles", "602": "America/Phoenix", "303": "America/Denver",
  "720": "America/Denver", "801": "America/Denver", "214": "America/Chicago",
  "512": "America/Chicago", "713": "America/Chicago", "312": "America/Chicago",
  "612": "America/Chicago", "212": "America/New_York", "646": "America/New_York",
  "917": "America/New_York", "202": "America/New_York", "305": "America/New_York",
  "404": "America/New_York", "617": "America/New_York", "215": "America/New_York",
  "416": "America/Toronto", "647": "America/Toronto", "437": "America/Toronto",
  "514": "America/Toronto", "438": "America/Toronto", "613": "America/Toronto",
  "604": "America/Vancouver", "778": "America/Vancouver", "236": "America/Vancouver",
  "403": "America/Edmonton", "587": "America/Edmonton", "782": "America/Halifax",
  "902": "America/Halifax", "204": "America/Winnipeg", "306": "America/Regina",
};
function tzForNumber(number) {
  const digits = String(number || "").replace(/\D/g, "");
  if (!digits) return undefined;
  if (digits.startsWith("1") && digits.length >= 11)
    return NANP_TZ[digits.slice(1, 4)] || "America/New_York";
  for (const len of [3, 2]) {
    const tz = COUNTRY_TZ[digits.slice(0, len)];
    if (tz) return tz;
  }
  return undefined;
}
function fmtTime(ts, number) {
  if (!ts) return "";
  const d = new Date(ts);
  const timeZone = tzForNumber(number);
  return d.toLocaleTimeString([], {
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    ...(timeZone ? { timeZone, timeZoneName: "short" } : {}),
  });
}

// Classify a call from its transcript so important calls get a
// coloured dot + label instead of the default grey dot.
function callIntent(bubbles) {
  const text = (bubbles || [])
    .filter((b) => b.speaker === "caller")
    .map((b) => b.text || "").join(" ").toLowerCase();
  if (!text) return null;
  if (/khiếu nại|phàn nàn|complaint|refund|hoàn tiền|bực|tệ quá/.test(text))
    return { key: "intentComplaint", cls: "intent-complaint" };
  if (/nhân viên|gặp người|người thật|tư vấn viên|staff|human|agent please|representative/.test(text))
    return { key: "intentStaff", cls: "intent-staff" };
  if (/mua|đặt hàng|order|buy|purchase|thanh toán|pay|giá bao nhiêu|how much|price/.test(text))
    return { key: "intentBuy", cls: "intent-buy" };
  if (/đặt lịch|hẹn|booking|book|appointment|schedule|reservation/.test(text))
    return { key: "intentBooking", cls: "intent-booking" };
  if (/tư vấn|hỏi|advice|consult|help me|giúp|thông tin|information/.test(text))
    return { key: "intentConsult", cls: "intent-consult" };
  return null;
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
    const intent = callIntent(sessions.get(meta.callSid)?.bubbles);
    const dot = document.createElement("span");
    dot.className = "dot" + (intent ? " " + intent.cls : "");
    if (intent) dot.title = t(intent.key);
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
      fmtTime(meta.startedAt, meta.calledNumber || meta.from);
    main.append(title, sub);
    if (intent) {
      const chip = document.createElement("span");
      chip.className = "intent-chip " + intent.cls;
      chip.textContent = t(intent.key);
      main.append(" ", chip);
    }
    btn.append(dot, main);
    const fullNumber = meta.from || "";
    if (fullNumber) {
      const copyBtn = document.createElement("span");
      copyBtn.className = "copy-number-btn";
      copyBtn.setAttribute("role", "button");
      copyBtn.setAttribute("tabindex", "0");
      const svgIcon = (paths) => {
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("width", "16"); svg.setAttribute("height", "16");
        svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "2");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        for (const d of paths) {
          const el = document.createElementNS(ns, d.startsWith("rect") ? "rect" : "path");
          if (d.startsWith("rect")) {
            const [, x, y, w, h, r] = d.split(" ");
            el.setAttribute("x", x); el.setAttribute("y", y);
            el.setAttribute("width", w); el.setAttribute("height", h);
            el.setAttribute("rx", r);
          } else el.setAttribute("d", d);
          svg.append(el);
        }
        return svg;
      };
      const copyIcon = () => svgIcon(["rect 9 9 12 12 2",
        "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"]);
      const checkIcon = () => svgIcon(["M20 6 9 17l-5-5"]);
      copyBtn.replaceChildren(copyIcon());
      copyBtn.title = t("copyNumber") + " " + fullNumber;
      copyBtn.setAttribute("aria-label", t("copyNumber") + " " + fullNumber);
      const doCopy = async (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        try {
          await navigator.clipboard.writeText(fullNumber);
          copyBtn.replaceChildren(checkIcon());
        } catch {
          copyBtn.textContent = fullNumber;
        }
        setTimeout(() => {
          copyBtn.replaceChildren(copyIcon());
        }, 2000);
      };
      copyBtn.addEventListener("click", doCopy);
      copyBtn.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") doCopy(ev);
      });
      btn.append(copyBtn);
    }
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
  vi: "Xin chào, em là Romy từ RoamReady. Mình cần em hỗ trợ thông tin gì ạ?",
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
  "TxGEqnHWrfWFTfGW9XjX-v4", "foH7s9fX31wFFH2yqrFa-v4",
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
/* Role is only known after /api/bootstrap returns. Until then the
   restored tab/sections must not be role-guarded away (and the
   fallback persisted over the saved place): an admin reloading on
   Setting / Call / Knowledge inbox used to land on Live / Find /
   Profile and lose the saved page. Guards apply once this is true,
   and loadBootstrap re-applies the current place with the real role. */
let bootstrapRoleKnown = false;
let signedInUser = false;
let outboundForUsers = false;
function callTabVisible() {
  return isAdminUser || (signedInUser && outboundForUsers);
}
function applyCallTabVisibility() {
  document.body.classList.toggle("call-tab-visible", callTabVisible());
  if (typeof renderOutboundUserToggle === "function") {
    renderOutboundUserToggle();
  }
  if (!callTabVisible() && typeof phoneSection !== "undefined" &&
      phoneSection === "call" &&
      typeof selectPhoneSection === "function") {
    selectPhoneSection("find", false);
  }
  if (typeof syncMobileMenu === "function") syncMobileMenu();
}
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
  signedInUser = Boolean(data.signedIn);
  if (typeof data.outboundForUsers === "boolean") {
    outboundForUsers = data.outboundForUsers;
  }
  bootstrapRoleKnown = true;
  applyCallTabVisibility();
  /* Re-apply the restored place now the real role is known: this
     enforces admin-only guards for non-admins and loads the data
     for the exact sub-page the reload restored (Setting section,
     Email subtab, Call sub-tab, ...). Billing deep links still win:
     restoreBillingReturn() runs after this in loadBootstrap. */
  if (typeof selectKnowledgeSection === "function" &&
      typeof knowledgeSection !== "undefined") {
    selectKnowledgeSection(knowledgeSection, false, null, false);
  }
  if (typeof selectPhoneSection === "function" &&
      typeof phoneSection !== "undefined") {
    selectPhoneSection(phoneSection, false);
  }
  if (typeof selectOutboundSubTab === "function" &&
      typeof outboundSubTab !== "undefined") {
    selectOutboundSubTab(outboundSubTab, false);
  }
  if (typeof activateTab === "function") {
    const restoredTab = document.querySelector(
      '.tabbar [role=tab][aria-selected="true"]')?.dataset.tab;
    if (restoredTab) activateTab(restoredTab, false);
  }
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
    "Dashboard could not load your session (" +
    String(err && err.message || err).slice(0, 160) +
    "). Please reload or click Login again.");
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
  if (typeof teardownDirectWebDevice === "function") {
    teardownDirectWebDevice(true);
  }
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
  signedInUser = false;
  outboundForUsers = false;
  bootstrapRoleKnown = false;
  document.body.classList.remove("role-admin", "role-user", "call-tab-visible");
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
const SETTING_SECTIONS = ["users", "chat", "email", "logs", "whatsapp", "call", "payment", "telegram", "maintenance"];
let settingSection = SETTING_SECTIONS.includes(storageGet("localStorage", "roamreadySettingSection"))
  ? storageGet("localStorage", "roamreadySettingSection") : "users";
const KNOWLEDGE_SECTIONS = ["profile", "documents", "crawl", "summary", "test", "inbox", "export"];
let knowledgeSection = KNOWLEDGE_SECTIONS.includes(storageGet("localStorage", "roamreadyKnowledgeSection"))
  ? storageGet("localStorage", "roamreadyKnowledgeSection") : "profile";
function selectKnowledgeSection(name, focus, scope, sync = true) {
  if (!KNOWLEDGE_SECTIONS.includes(name)) name = "profile";
  const roleFallback = bootstrapRoleKnown && !isAdminUser &&
    (name === "inbox" || name === "export");
  if (roleFallback) name = "profile";
  knowledgeSection = name;
  // A role-forced fallback must not overwrite the saved place.
  if (!roleFallback) {
    storageSet("localStorage", "roamreadyKnowledgeSection", name);
  }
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
const PHONE_SECTIONS = ["overview", "owned", "find", "messages", "call", "forwarding", "hours", "limits", "spam", "test"];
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
  const roleFallback = bootstrapRoleKnown &&
    ((!isAdminUser && ["overview","hours","limits"].includes(name)) ||
     (name === "call" && !callTabVisible()));
  if (roleFallback) name = "find";
  phoneSection = name;
  if (!roleFallback) {
    storageSet("localStorage", "roamreadyPhoneSection", name);
  }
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
    // Forwarding save is per-user; hours/limits stay admin-only.
    saveRow.hidden = !(name === "forwarding" ||
      (phoneAdminVisible && PHONE_GLOBAL_SAVE_SECTIONS.includes(name)));
  }

  const current = $("phone-current-section");
  const activeItem = document.querySelector('[data-phone-section="' + name + '"]');
  if (current && activeItem) {
    current.dataset.i18n = activeItem.dataset.i18n;
    current.textContent = t(activeItem.dataset.i18n);
  }
  if (typeof syncMobileMenu === "function") syncMobileMenu();
  if (name === "call" && callTabVisible() && typeof initOutboundCall === "function") {
    initOutboundCall();
    loadOutboundState(false);
  }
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


/* --- Admin-only outbound AI calling: Phone setup > Call --- */
let outboundState = { campaigns: [], suppressionCount: 0, defaultFrom: "", creditsBalance: null, outboundCreditsPerMinute: 20 };
let outboundCsvText = "";
let outboundFileName = "";
let outboundPreview = null;
let outboundSelectedCampaignId = "";
let outboundSelectedContactId = "";
let outboundSummaryByContact = {};
let outboundCallFilter = "all";
let outboundCallsShown = 50;
let outboundCallsScrollTop = -1;
let outboundStatsScrollLeft = 0;
let outboundPollTimer = null;
let outboundPendingConfirm = null;
const OUTBOUND_SUBTABS = ["setup", "campaigns", "calls", "direct", "rule"];
let outboundSubTab = OUTBOUND_SUBTABS.includes(
  storageGet("localStorage", "roamreadyOutboundSubTab"))
  ? storageGet("localStorage", "roamreadyOutboundSubTab") : "setup";
let outboundCampaignSearch = "";
let outboundCampaignPage = 1;
let outboundEditingCampaignId = "";
const OUTBOUND_CAMPAIGNS_PER_PAGE = 5;
const OUTBOUND_SETUP_SUBTABS = ["main", "documents"];
let outboundSetupSubTab = OUTBOUND_SETUP_SUBTABS.includes(
  storageGet("localStorage", "roamreadyOutboundSetupSubTab"))
  ? storageGet("localStorage", "roamreadyOutboundSetupSubTab") : "main";
/* Instant sub-tab switch inside the Call panel: toggles hidden only,
   no reload/network, form + preview + consent + selection preserved. */
function selectOutboundSubTab(name, focus) {
  if (!OUTBOUND_SUBTABS.includes(name)) name = "setup";
  const roleFallback = name === "rule" && bootstrapRoleKnown && !isAdminUser;
  if (roleFallback) name = "setup";
  outboundSubTab = name;
  if (!roleFallback) {
    storageSet("localStorage", "roamreadyOutboundSubTab", name);
  }
  for (const btn of document.querySelectorAll("[data-outbound-subtab]")) {
    const selected = btn.dataset.outboundSubtab === name;
    btn.setAttribute("aria-selected", String(selected));
    btn.tabIndex = selected ? 0 : -1;
    if (selected && focus) btn.focus();
  }
  for (const panel of document.querySelectorAll("[data-outbound-subpanel]")) {
    panel.hidden = panel.dataset.outboundSubpanel !== name;
  }
  if (name === "rule") loadOutboundRuleFiles();
  if (name === "direct") initDirectWebPanel();
  else if (typeof teardownDirectWebDevice === "function") {
    // Leaving the Direct app subtab unregisters the browser
    // (deferred while a call is live, see directWebEndCall).
    teardownDirectWebDevice(false);
  }
}
async function loadOutboundRuleFiles() {
  const wrap = $("outbound-rule-files");
  if (!wrap || !isAdminUser) return;
  const data = await outboundApi("rules-list", {});
  if (data?.ruleFiles) renderOutboundRuleFiles(data.ruleFiles);
}
/* Envelope (✉) popup (Lee 23/12/2026): read the full rules/content
   of a campaign document or rule file without leaving the page.
   Plain text via textContent only (XSS-safe), scrollable body,
   close button + click-outside + Esc. */
function openOutboundDocsPopup(title) {
  document.querySelector(".outbound-docs-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.className = "outbound-results-overlay outbound-docs-overlay";
  const modal = document.createElement("div");
  modal.className = "outbound-results-modal outbound-docs-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", title);
  const head = document.createElement("div");
  head.className = "outbound-results-head";
  const heading = document.createElement("strong");
  heading.textContent = "✉ " + title;
  const close = document.createElement("button");
  close.type = "button"; close.className = "ghost-btn";
  close.textContent = "✕";
  close.title = t("outboundCancel");
  close.setAttribute("aria-label", t("outboundCancel"));
  const dismiss = () => {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
  };
  const onKey = (e) => { if (e.key === "Escape") dismiss(); };
  close.addEventListener("click", dismiss);
  document.addEventListener("keydown", onKey);
  head.append(heading, close);
  const body = document.createElement("div");
  body.className = "outbound-docs-popup-body";
  const loading = document.createElement("p");
  loading.className = "fineprint";
  loading.textContent = t("outboundDocsLoading");
  body.appendChild(loading);
  modal.append(head, body);
  overlay.appendChild(modal);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) dismiss();
  });
  document.body.appendChild(overlay);
  close.focus();
  return { overlay, body, dismiss };
}
function fillOutboundDocsPopup(body, documents) {
  body.replaceChildren();
  if (!documents || !documents.length) {
    const empty = document.createElement("p");
    empty.className = "fineprint";
    empty.textContent = t("outboundDocsEmpty");
    body.appendChild(empty);
    return;
  }
  for (const doc of documents) {
    const section = document.createElement("section");
    section.className = "outbound-docs-popup-doc";
    const name = document.createElement("h4");
    name.className = "outbound-docs-popup-name";
    name.textContent = doc.name;
    const meta = document.createElement("p");
    meta.className = "fineprint outbound-docs-popup-meta";
    meta.textContent = outboundText("outboundDocsChars",
      { n: Number(doc.chars ?? (doc.text || "").length)
        .toLocaleString() });
    const pre = document.createElement("pre");
    pre.className = "outbound-docs-popup-text";
    pre.textContent = doc.text || "";
    section.append(name, meta, pre);
    body.appendChild(section);
  }
}
/* Saved campaign: full text lives server-side, fetch on demand.
   docId set = one document; omitted = every document (card icon). */
async function viewOutboundCampaignDocuments(campaign, docId, docName) {
  const title = docName || campaign.name;
  const popup = openOutboundDocsPopup(title);
  const data = await outboundApi("docs-get",
    { campaignId: campaign.id, docId: docId || "" });
  if (!data) { popup.dismiss(); return; }
  fillOutboundDocsPopup(popup.body, data.documents);
}
async function viewOutboundRuleFile(file) {
  const popup = openOutboundDocsPopup(file.name);
  const data = await outboundApi("rules-get", { id: file.id });
  if (!data) { popup.dismiss(); return; }
  fillOutboundDocsPopup(popup.body, [data.ruleFile]);
}
function outboundEnvelopeButton(label, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "ghost-btn outbound-envelope-btn";
  btn.textContent = "✉";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.addEventListener("click", onClick);
  return btn;
}
function renderOutboundRuleFiles(files) {
  const wrap = $("outbound-rule-files");
  if (!wrap) return;
  wrap.replaceChildren();
  if (!files.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No rule files uploaded yet.";
    wrap.appendChild(empty);
    return;
  }
  for (const file of files) {
    const row = document.createElement("div");
    row.className = "outbound-rule-file";
    const label = document.createElement("span");
    label.textContent = `📄 ${file.name} · ${file.chars} chars · ` +
      new Date(file.addedAt).toLocaleDateString();
    const del = document.createElement("button");
    del.type = "button";
    del.className = "ghost-btn";
    del.textContent = "Delete";
    del.addEventListener("click", async () => {
      const data = await outboundApi("rules-delete", { id: file.id });
      if (data?.ruleFiles) renderOutboundRuleFiles(data.ruleFiles);
    });
    const view = outboundEnvelopeButton(
      t("outboundRuleView") + " — " + file.name,
      () => viewOutboundRuleFile(file));
    const actions = document.createElement("span");
    actions.className = "outbound-rule-file-actions";
    actions.append(view, del);
    row.append(label, actions);
    wrap.appendChild(row);
  }
}
/* Campaign setup has its own two sub-tabs: Main (form + CSV) and
   Documents (per-campaign advice documents). Same instant toggle. */
function selectOutboundSetupSubTab(name, focus) {
  if (!OUTBOUND_SETUP_SUBTABS.includes(name)) name = "main";
  outboundSetupSubTab = name;
  storageSet("localStorage", "roamreadyOutboundSetupSubTab", name);
  for (const btn of document.querySelectorAll(
    "[data-outbound-setup-subtab]")) {
    const selected = btn.dataset.outboundSetupSubtab === name;
    btn.setAttribute("aria-selected", String(selected));
    btn.tabIndex = selected ? 0 : -1;
    if (selected && focus) btn.focus();
  }
  for (const panel of document.querySelectorAll(
    "[data-outbound-setup-subpanel]")) {
    panel.hidden = panel.dataset.outboundSetupSubpanel !== name;
  }
}
function outboundText(key, vars = {}) {
  let text = t(key);
  for (const [name, value] of Object.entries(vars)) {
    text = text.split("{" + name + "}").join(String(value ?? ""));
  }
  return text;
}
/* " · 100/100 conversations today — daily limit reached" on the campaign
   card, so a running campaign that is only waiting for tomorrow
   does not look stuck. dialsToday only counts when its day key is
   still today in the campaign timezone. */
function outboundDailyDialNote(campaign) {
  const limit = Number(campaign.dailyCallLimit ?? 100);
  if (!limit) return "";
  let todayKey = "";
  try {
    todayKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: campaign.defaultTimezone || "Asia/Ho_Chi_Minh",
      year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date());
  } catch { todayKey = ""; }
  const dials = campaign.dialDayKey && campaign.dialDayKey === todayKey
    ? Number(campaign.dialsToday ?? 0) : 0;
  let note = " · " + outboundText("outboundDialsToday", { dials, limit });
  if (campaign.status === "running" && dials >= limit) {
    note += " — " + t("outboundDailyLimitReached");
  }
  return note;
}
/* Pending confirm stores only action/campaignId/phone; the message and
   label are rebuilt in the current UI language at render time. */
function outboundConfirmText(pending, campaign) {
  if (!pending) return { message: "", confirmLabel: "" };
  if (pending.action === "start") {
    return {
      message: outboundText("outboundConfirmStartMsg", {
        name: campaign.name,
        cost: outboundMoney(campaign.estimatedTwoMinuteCostUsd),
        credits: Number(campaign.estimatedTwoMinuteCredits ??
          campaign.totalContacts * 40).toLocaleString(),
      }),
      confirmLabel: t("outboundConfirmStart"),
    };
  }
  if (pending.action === "stop") {
    return {
      message: outboundText("outboundConfirmStopMsg", { name: campaign.name }),
      confirmLabel: t("outboundConfirmStop"),
    };
  }
  if (pending.action === "delete") {
    return {
      message: outboundText("outboundConfirmDeleteMsg", { name: campaign.name }),
      confirmLabel: t("outboundConfirmDelete"),
    };
  }
  return {
    message: outboundText("outboundConfirmOptOutMsg", { phone: pending.phone }),
    confirmLabel: t("outboundConfirmOptOut"),
  };
}
let outboundStatusRender = null;
function outboundSetStatus(text, render) {
  outboundStatusRender = typeof render === "function" ? render : null;
  const el = $("outbound-status");
  if (el) el.textContent = text || "";
}
function renderOutboundStatus() {
  if (!outboundStatusRender) return;
  const el = $("outbound-status");
  if (el) el.textContent = outboundStatusRender() || "";
}
function renderOutboundRate() {
  const el = $("outbound-rate");
  if (!el) return;
  el.textContent = t("outboundRate")
    .replace("{rate}", outboundState.outboundCreditsPerMinute ?? 20)
    .replace("{balance}", outboundState.creditsBalance == null
      ? "—" : Number(outboundState.creditsBalance).toLocaleString());
}
function outboundMoney(value) {
  return "$" + Number(value || 0).toFixed(4).replace(/0+$/, "").replace(/\.$/, ".00");
}
function outboundCounts(campaign) {
  return Object.entries(campaign.counts || {})
    .map(([k, v]) => k + ": " + v).join(" · ") || "queued: " + campaign.totalContacts;
}
function outboundTable(headers, rows) {
  const wrap = document.createElement("div");
  wrap.className = "outbound-table-wrap";
  const table = document.createElement("table");
  table.className = "outbound-table";
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  for (const h of headers) {
    const th = document.createElement("th"); th.textContent = h; hr.appendChild(th);
  }
  thead.appendChild(hr); table.appendChild(thead);
  const tbody = document.createElement("tbody");
  for (const row of rows) {
    const tr = document.createElement("tr");
    for (const value of row) {
      const td = document.createElement("td");
      if (value instanceof Node) td.appendChild(value);
      else td.textContent = value == null ? "" : String(value);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody); wrap.appendChild(table);
  return wrap;
}
let outboundFromNumbers = null; // null = not loaded yet
let outboundFromSelected = "";
function outboundFromValue() {
  const sel = $("outbound-from");
  return (sel && sel.value) ||
    outboundFromSelected || outboundState.defaultFrom || "";
}
function renderOutboundFromOptions() {
  const sel = $("outbound-from");
  if (!sel) return;
  const current = outboundFromValue();
  sel.replaceChildren();
  const placeholder = (text) => {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = text;
    opt.disabled = true;
    opt.selected = true;
    sel.appendChild(opt);
    sel.disabled = true;
  };
  if (outboundFromNumbers === null) {
    placeholder(t("outboundFromLoading"));
    return;
  }
  // Each account sees only its own purchased numbers: admin gets
  // admin-owned numbers only (never user numbers); a user only
  // their own (endpoint already scopes, filtered again defensively).
  const owned = isAdminUser
    ? outboundFromNumbers.filter((n) => n.ownerType !== "user")
    : outboundFromNumbers.filter((n) => n.mine === true ||
        n.ownerType === "user");
  const numbers = owned.length ? owned
    : (outboundState.defaultFrom
      ? [{ phoneNumber: outboundState.defaultFrom,
          ownerType: isAdminUser ? "admin" : "user" }] : []);
  if (!numbers.length) {
    placeholder(t("outboundFromEmpty"));
    return;
  }
  sel.disabled = false;
  const chosen = numbers.some((n) => n.phoneNumber === current)
    ? current : (numbers.some((n) => n.phoneNumber === outboundState.defaultFrom)
      ? outboundState.defaultFrom : numbers[0].phoneNumber);
  outboundFromSelected = chosen;
  for (const n of numbers) {
    const opt = document.createElement("option");
    opt.value = n.phoneNumber;
    opt.textContent = [n.phoneNumber,
      n.ownerType === "user"
        ? t("outboundFromUser") + (n.ownerEmail ? " · " + n.ownerEmail : "")
        : t("outboundFromAdmin"),
      n.country || "",
      n.phoneNumber === outboundState.defaultFrom
        ? t("outboundFromDefault") : "",
    ].filter(Boolean).join(" · ");
    sel.appendChild(opt);
  }
  sel.value = chosen;
}
async function loadOutboundFromOptions(force) {
  if (outboundFromNumbers !== null && !force) {
    renderOutboundFromOptions();
    return;
  }
  renderOutboundFromOptions();
  try {
    const { data } = await api("/api/phone-setup/numbers/owned", {
      method: "POST", token: userToken, body: {},
    });
    outboundFromNumbers = data && data.ok
      ? (data.numbers || []).filter((n) => n.voice !== false) : [];
  } catch { outboundFromNumbers = []; }
  renderOutboundFromOptions();
}
function buildOutboundTimezoneOptions() {
  const sel = $("outbound-timezone");
  if (!sel || sel.dataset.ready) return;
  sel.dataset.ready = "1";
  const current = sel.value || "Asia/Ho_Chi_Minh";
  const now = new Date();
  sel.replaceChildren();
  for (const [group, zones] of TIMEZONE_GROUPS) {
    const og = document.createElement("optgroup");
    og.label = group;
    for (const [zone, label] of zones) {
      const opt = document.createElement("option");
      opt.value = zone;
      opt.textContent = label + " (" + tzOffsetLabel(zone, now) + ") · " + zone;
      og.appendChild(opt);
    }
    sel.appendChild(og);
  }
  sel.value = current;
  if (sel.value !== current) sel.value = "Asia/Ho_Chi_Minh";
}
/* Per-campaign Documents: staged locally for the not-yet-saved
   campaign, persisted immediately for a saved campaign. Separate
   from the system Knowledge documents. */
let outboundStagedDocs = [];
let outboundDocsCampaignId = ""; // "" = new campaign (staged)
function outboundDocsTargetCampaign() {
  return outboundState.campaigns.find(
    (c) => c.id === outboundDocsCampaignId) || null;
}
function renderOutboundDocuments() {
  const sel = $("outbound-docs-campaign");
  const list = $("outbound-docs-list");
  if (!sel || !list) return;
  if (outboundDocsCampaignId && !outboundDocsTargetCampaign()) {
    outboundDocsCampaignId = "";
  }
  sel.replaceChildren();
  const newOpt = document.createElement("option");
  newOpt.value = "";
  newOpt.textContent = outboundText("outboundDocsNewCampaign",
    { n: outboundStagedDocs.length });
  sel.appendChild(newOpt);
  for (const campaign of outboundState.campaigns) {
    const opt = document.createElement("option");
    opt.value = campaign.id;
    opt.textContent = campaign.name + " — " +
      outboundText("outboundDocsCount",
        { n: campaign.documentCount ?? (campaign.documents || []).length });
    sel.appendChild(opt);
  }
  sel.value = outboundDocsCampaignId;
  const campaign = outboundDocsTargetCampaign();
  const note = $("outbound-docs-staged-note");
  if (note) note.hidden = Boolean(campaign);
  const docs = campaign ? (campaign.documents || []) : outboundStagedDocs;
  const badge = $("outbound-docs-badge");
  if (badge) {
    badge.hidden = !docs.length;
    badge.textContent = docs.length ? String(docs.length) : "";
  }
  list.replaceChildren();
  if (!docs.length) {
    const p = document.createElement("p");
    p.className = "fineprint";
    p.textContent = t("outboundDocsEmpty");
    list.appendChild(p);
    return;
  }
  for (const doc of docs) {
    const row = document.createElement("div");
    row.className = "outbound-doc-row";
    const main = document.createElement("span");
    main.className = "outbound-doc-main";
    const title = document.createElement("span");
    title.className = "outbound-doc-name";
    title.textContent = doc.name;
    const meta = document.createElement("span");
    meta.className = "outbound-doc-meta";
    const chars = doc.chars ?? (doc.text ? doc.text.length : 0);
    meta.textContent = outboundText("outboundDocsChars",
      { n: Number(chars).toLocaleString() }) +
      (doc.addedAt ? " · " + new Intl.DateTimeFormat(uiLang,
        { dateStyle: "medium" }).format(doc.addedAt) : "") +
      (doc.preview ? " · " + doc.preview : "");
    main.append(title, meta);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "ghost-btn outbound-doc-delete";
    del.textContent = "🗑";
    del.title = t("outboundDocsDelete");
    del.setAttribute("aria-label",
      t("outboundDocsDelete") + " — " + doc.name);
    del.addEventListener("click", () => deleteOutboundDocument(doc.id));
    const view = outboundEnvelopeButton(
      t("outboundDocsView") + " — " + doc.name, () => {
        if (campaign) {
          viewOutboundCampaignDocuments(campaign, doc.id, doc.name);
        } else {
          // Staged doc for a new campaign: text is already local.
          const popup = openOutboundDocsPopup(doc.name);
          fillOutboundDocsPopup(popup.body, [doc]);
        }
      });
    view.classList.add("outbound-doc-view");
    row.append(main, view, del);
    list.appendChild(row);
  }
}
function outboundDocsWithinCaps(docs) {
  return docs.length <= 10 &&
    docs.every((d) => d.text.length <= 100000) &&
    docs.reduce((sum, d) => sum + d.text.length, 0) <= 300000;
}
async function addOutboundDocument(name, text) {
  name = String(name || "").trim().slice(0, 120);
  text = String(text || "").trim();
  if (!name || !text) {
    outboundSetStatus(t("outboundDocsNeedNameText"),
      () => t("outboundDocsNeedNameText"));
    return false;
  }
  const campaign = outboundDocsTargetCampaign();
  if (!campaign) {
    const next = [...outboundStagedDocs, {
      id: "staged-" + Date.now() + "-" + outboundStagedDocs.length,
      name, text, addedAt: Date.now(),
    }];
    if (!outboundDocsWithinCaps(next)) {
      outboundSetStatus(t("outboundDocsLimit"),
        () => t("outboundDocsLimit"));
      return false;
    }
    outboundStagedDocs = next;
    renderOutboundDocuments();
    outboundSetStatus(t("outboundDocsAdded"),
      () => t("outboundDocsAdded"));
    return true;
  }
  const data = await outboundApi("docs-add",
    { campaignId: campaign.id, name, text });
  if (!data) return false;
  outboundSetStatus(t("outboundDocsAdded"),
    () => t("outboundDocsAdded"));
  return true;
}
async function deleteOutboundDocument(docId) {
  const campaign = outboundDocsTargetCampaign();
  if (!campaign) {
    outboundStagedDocs = outboundStagedDocs.filter((d) => d.id !== docId);
    renderOutboundDocuments();
    outboundSetStatus(t("outboundDocsDeleted"),
      () => t("outboundDocsDeleted"));
    return;
  }
  const data = await outboundApi("docs-delete",
    { campaignId: campaign.id, docId });
  if (data) {
    outboundSetStatus(t("outboundDocsDeleted"),
      () => t("outboundDocsDeleted"));
  }
}
function initOutboundDocuments() {
  const sel = $("outbound-docs-campaign");
  if (!sel || sel.dataset.ready) return;
  sel.dataset.ready = "1";
  sel.addEventListener("change", () => {
    outboundDocsCampaignId = sel.value;
    renderOutboundDocuments();
  });
  const file = $("outbound-docs-file");
  if (file) file.addEventListener("change", async () => {
    const chosen = file.files?.[0];
    file.value = "";
    if (!chosen) return;
    if (!/\.(md|txt)$/i.test(chosen.name)) {
      outboundSetStatus(t("outboundDocsBadType"),
        () => t("outboundDocsBadType"));
      return;
    }
    if (chosen.size > 512 * 1024) {
      outboundSetStatus(t("outboundDocsTooLarge"),
        () => t("outboundDocsTooLarge"));
      return;
    }
    await addOutboundDocument(chosen.name, await chosen.text());
  });
  const addBtn = $("outbound-docs-add");
  if (addBtn) addBtn.addEventListener("click", async () => {
    const ok = await addOutboundDocument(
      $("outbound-docs-name").value, $("outbound-docs-text").value);
    if (ok) {
      $("outbound-docs-name").value = "";
      $("outbound-docs-text").value = "";
    }
  });
  renderOutboundDocuments();
}
function renderOutboundCurrentFile(campaign) {
  const box = $("outbound-current-file");
  if (!box) return;
  if (!campaign) { box.hidden = true; box.textContent = ""; return; }
  box.hidden = false;
  box.textContent = "📄 " + (campaign.fileName || "CSV") + " · " +
    (campaign.totalContacts ?? campaign.contacts?.length ?? 0) + " " +
    t("outboundContactsWord") + " — " + t("outboundCurrentFileNote");
}
function renderOutboundPreview() {
  const box = $("outbound-preview");
  if (!box) return;
  box.replaceChildren();
  const saveBtn = $("outbound-save");
  saveBtn.disabled = false;
  saveBtn.textContent = outboundEditingCampaignId
    ? t("outboundSaveEdit") : t("outboundSaveCampaign");
  const cancelEdit = $("outbound-cancel-edit");
  if (cancelEdit) cancelEdit.hidden = !outboundEditingCampaignId;
  if (!outboundPreview) return;
  const p = document.createElement("p");
  p.className = "fineprint";
  p.textContent = outboundText("outboundPreviewSummary", {
    valid: outboundPreview.contacts.length,
    total: outboundPreview.totalRows,
    errors: outboundPreview.errors.length,
    duplicates: outboundPreview.duplicates.length,
    cost: outboundMoney(outboundPreview.estimatedTwoMinuteCostUsd),
    perMinute: outboundMoney(outboundPreview.estimatedCostPerMinuteUsd),
    credits: Number(outboundPreview.estimatedTwoMinuteCredits ??
      outboundPreview.contacts.length * 40).toLocaleString(),
  });
  box.appendChild(p);
  if (outboundPreview.contacts.length) {
    box.appendChild(outboundTable(
      [t("outboundColRow"), t("outboundColName"), t("outboundColPhone"),
        t("outboundColLanguage"), t("outboundColConsent"),
        t("outboundColTimezone"), t("outboundColPurposeNotes")],
      outboundPreview.contacts.slice(0, 50).map((c) => [
        c.row, c.name, c.phone, c.language || t("outboundAgentDefault"),
        c.consent === null ? t("outboundConsentBlank")
          : c.consent ? t("outboundYes") : t("outboundNo"),
        c.timezone || t("outboundInferredDefault"), c.purpose || c.notes,
      ]),
    ));
  }
  const problems = [...outboundPreview.errors, ...outboundPreview.duplicates];
  if (problems.length) {
    box.appendChild(outboundTable(
      [t("outboundColRow"), t("outboundColPhone"), t("outboundColProblem")],
      problems.slice(0, 100).map((e) => [e.row, e.phone, e.error])));
  }
}
function selectedOutboundCampaign() {
  return outboundState.campaigns.find((c) => c.id === outboundSelectedCampaignId) ||
    outboundState.campaigns[0] || null;
}
const outboundSummaryLoading = {};
function renderOutboundAutoSummary(campaign, contact) {
  const wrap = $("outbound-auto-summary");
  if (!wrap) return;
  wrap.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = "Call summary";
  const text = document.createElement("p");
  const known = contact?.callSummary ||
    (contact ? outboundSummaryByContact[contact.id] : "");
  const live = contact && ["dialing", "ringing", "in_progress"]
    .includes(contact.status);
  if (!contact || !contact.transcript?.length) {
    text.className = "empty";
    text.textContent = t("outboundNoTranscriptYet");
  } else if (live) {
    // Summary only after the call ends (Lee 21/12/2026).
    text.className = "empty";
    text.textContent = "Summary after the call ends…";
  } else if (known) {
    text.textContent = known;
  } else {
    text.className = "empty";
    text.textContent = "…";
    if (!outboundSummaryLoading[contact.id]) {
      outboundSummaryLoading[contact.id] = true;
      outboundApi("summary-only", {
        campaignId: campaign.id, contactId: contact.id,
      }).then((data) => {
        outboundSummaryLoading[contact.id] = false;
        if (data?.summary) {
          outboundSummaryByContact[contact.id] = data.summary;
          contact.callSummary = data.summary;
          renderOutboundAutoSummary(campaign, contact);
        }
      }).catch(() => {
        outboundSummaryLoading[contact.id] = false;
      });
    }
  }
  wrap.append(title, text);
}
function renderOutboundTranscript(campaign) {
  const box = $("outbound-transcript");
  if (!box) return;
  const wasNearBottom = box.scrollHeight - box.scrollTop -
    box.clientHeight < 120;
  const prevContactId = box.dataset.contactId || "";
  box.replaceChildren();
  const contact = campaign?.contacts?.find((c) => c.id === outboundSelectedContactId);
  if (!campaign || !contact) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = t("outboundSelectContact");
    box.appendChild(empty);
    renderOutboundAutoSummary(null, null);
    return;
  }
  const headRow = document.createElement("div");
  headRow.className = "outbound-transcript-head";
  const head = document.createElement("p");
  head.className = "fineprint";
  head.textContent = outboundText("outboundTranscriptHead", {
      name: contact.name || contact.phone, phone: contact.phone,
      status: contact.status, seconds: contact.durationSeconds || 0,
      attempts: contact.attempts,
    }) +
    (contact.answeredBy
      ? " · " + outboundText("outboundAnsweredBy", { value: contact.answeredBy })
      : "") +
    (contact.lastError ? ` · ${contact.lastError}` : "");
  const suppress = document.createElement("button");
  suppress.type = "button";
  suppress.className = "ghost-btn outbound-optout-btn";
  suppress.textContent = t("outboundOptOut");
  suppress.addEventListener("click", () => {
    outboundPendingConfirm = {
      action: "suppress",
      campaignId: campaign.id,
      phone: contact.phone,
    };
    outboundSetStatus(
      outboundConfirmText(outboundPendingConfirm, campaign).message,
      () => outboundConfirmText(outboundPendingConfirm, campaign).message);
    renderOutboundState();
  });
  const summaryBtn = document.createElement("button");
  summaryBtn.type = "button";
  summaryBtn.className = "ghost-btn outbound-summary-btn";
  summaryBtn.textContent = t("outboundCallSummaryBtn");
  summaryBtn.disabled = !contact.transcript?.length;
  summaryBtn.addEventListener("click", async () => {
    summaryBtn.disabled = true;
    const data = await outboundApi("summary-whatsapp", {
      campaignId: campaign.id, contactId: contact.id,
    });
    summaryBtn.disabled = false;
    if (data?.summary) {
      outboundSummaryByContact[contact.id] = data.summary;
      const msg = data.sent ? t("outboundSummarySent")
        : data.reason === "whatsapp_delivery_stopped_3_failures"
          ? t("outboundSummaryStopped")
          : t("outboundSummaryNoWhatsApp");
      outboundSetStatus(msg, () => msg);
      renderOutboundState();
    }
  });
  headRow.append(head, summaryBtn, suppress);
  box.appendChild(headRow);
  if (!contact.transcript?.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = t("outboundNoTranscriptYet");
    box.appendChild(empty);
    renderOutboundAutoSummary(campaign, contact);
    return;
  }
  for (const turn of contact.transcript) {
    const bubble = document.createElement("div");
    bubble.className = "bubble " +
      (turn.speaker === "agent" ? "agent" : "caller");
    const who = document.createElement("span");
    who.className = "who";
    who.textContent = turn.speaker === "agent"
      ? t("outboundSpeakerAgent") : t("outboundSpeakerContact");
    const text = document.createElement("span");
    text.textContent = turn.text;
    bubble.append(who, text);
    box.appendChild(bubble);
  }
  renderOutboundAutoSummary(campaign, contact);
  box.scrollTop = box.scrollHeight;
}
/* Inline edit form for a saved campaign (settings only; contacts
 * and documents unchanged). Caller/timezone options mirror the
 * Campaign setup dropdowns. */
function outboundCampaignEditForm(campaign) {
  const form = document.createElement("div");
  form.className = "outbound-edit-form";
  const grid = document.createElement("div");
  grid.className = "form-grid";
  const field = (labelKey, control) => {
    const wrap = document.createElement("div");
    const label = document.createElement("label");
    label.className = "field-label";
    label.textContent = t(labelKey);
    wrap.append(label, control);
    return wrap;
  };
  const text = (value, max) => {
    const input = document.createElement("input");
    input.type = "text"; input.maxLength = max; input.value = value || "";
    return input;
  };
  const num = (value, min, max) => {
    const input = document.createElement("input");
    input.type = "number"; input.min = min; input.max = max;
    input.value = value;
    return input;
  };
  const time = (value) => {
    const input = document.createElement("input");
    input.type = "time"; input.value = value || "";
    return input;
  };
  const cloneSelect = (sourceId, value) => {
    const sel = document.createElement("select");
    const source = $(sourceId);
    if (source) {
      for (const child of source.children) sel.appendChild(child.cloneNode(true));
    }
    sel.value = value || "";
    if (sel.value !== value && value) {
      const opt = document.createElement("option");
      opt.value = value; opt.textContent = value;
      sel.appendChild(opt);
      sel.value = value;
    }
    return sel;
  };
  const name = text(campaign.name, 120);
  const from = cloneSelect("outbound-from", campaign.fromNumber);
  const purpose = text(campaign.purpose, 1000);
  const timezone = cloneSelect("outbound-timezone", campaign.defaultTimezone);
  const voice = cloneSelect("outbound-voice", campaign.voice || "");
  const language = cloneSelect("outbound-language", "en-US");
  language.disabled = true;
  const concurrency = num(campaign.concurrency, 1, 3);
  const attempts = num(campaign.maxAttempts, 1, 3);
  const windowStart = time(campaign.windowStart);
  const windowEnd = time(campaign.windowEnd);
  grid.append(
    field("outboundCampaignName", name),
    field("outboundCallerNumber", from),
    field("outboundDefaultPurpose", purpose),
    field("outboundDefaultTimezone", timezone),
    field("outboundVoice", voice),
    field("outboundLanguage", language),
    field("outboundConcurrency", concurrency),
    field("outboundMaxAttempts", attempts),
    field("outboundWindowStart", windowStart),
    field("outboundWindowEnd", windowEnd),
  );
  const row = document.createElement("div");
  row.className = "btn-row";
  const save = document.createElement("button");
  save.type = "button"; save.className = "primary-btn";
  save.textContent = t("outboundSaveEdit");
  save.addEventListener("click", async () => {
    save.disabled = true;
    const data = await outboundApi("update", {
      campaignId: campaign.id,
      name: name.value, purpose: purpose.value,
      fromNumber: from.value, defaultTimezone: timezone.value, voice: voice.value, language: "en-US",
      concurrency: Number(concurrency.value),
      maxAttempts: Number(attempts.value),
      windowStart: windowStart.value, windowEnd: windowEnd.value,
    });
    if (data) {
      outboundEditingCampaignId = "";
      outboundSetStatus(t("outboundUpdated"), () => t("outboundUpdated"));
      renderOutboundState();
    } else {
      save.disabled = false;
    }
  });
  const cancel = document.createElement("button");
  cancel.type = "button"; cancel.className = "ghost-btn";
  cancel.textContent = t("outboundCancel");
  cancel.addEventListener("click", () => {
    outboundEditingCampaignId = "";
    renderOutboundState();
  });
  row.append(save, cancel);
  form.append(grid, row);
  return form;
}
function openOutboundTestCall(campaign) {
  document.querySelector(".outbound-test-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.className = "outbound-results-overlay outbound-test-overlay";
  const modal = document.createElement("div");
  modal.className = "outbound-results-modal outbound-test-modal";
  const head = document.createElement("div");
  head.className = "outbound-results-head";
  const title = document.createElement("strong");
  title.textContent = "📞 " + t("outboundTestCall") + " — " + campaign.name;
  const close = document.createElement("button");
  close.type = "button"; close.className = "ghost-btn";
  close.textContent = "✕";
  close.addEventListener("click", () => overlay.remove());
  head.append(title, close);
  const label = document.createElement("label");
  label.className = "field-label";
  label.textContent = t("outboundTestPhone");
  const input = document.createElement("input");
  input.type = "tel";
  input.placeholder = "+84976254731";
  input.className = "outbound-test-phone";
  const note = document.createElement("p");
  note.className = "fineprint";
  note.textContent = t("outboundTestNote");
  const row = document.createElement("div");
  row.className = "btn-row";
  const callBtn = document.createElement("button");
  callBtn.type = "button"; callBtn.className = "primary-btn";
  callBtn.textContent = t("outboundTestCallBtn");
  const status = document.createElement("p");
  status.className = "fineprint";
  callBtn.addEventListener("click", async () => {
    const phone = input.value.trim();
    if (!phone) { input.focus(); return; }
    callBtn.disabled = true;
    status.textContent = t("outboundTestCalling");
    const data = await outboundApi("test-call",
      { campaignId: campaign.id, phone });
    callBtn.disabled = false;
    if (data?.ok) {
      status.textContent = t("outboundTestStarted") + " " + phone;
      outboundSelectedCampaignId = campaign.id;
      const fresh = (data.campaigns || []).find((c) => c.id === campaign.id);
      const testContact = (fresh?.contacts || []).find((c) =>
        c.name === "Test" && c.phone === phone) ||
        (fresh?.contacts || []).find((c) => c.name === "Test");
      if (testContact) outboundSelectedContactId = testContact.id;
      outboundCallFilter = "all";
      renderOutboundState();
      selectOutboundSubTab("calls", false);
      setTimeout(() => overlay.remove(), 1200);
    } else {
      status.textContent = "";
    }
  });
  row.appendChild(callBtn);
  modal.append(head, label, input, note, row, status);
  overlay.appendChild(modal);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.remove();
  });
  document.body.appendChild(overlay);
  input.focus();
}
function renderOutboundState() {
  renderOutboundRate();
  const list = $("outbound-campaigns");
  const detail = $("outbound-detail");
  if (!list || !detail) return;
  renderOutboundFromOptions();
  renderOutboundDocuments();
  const searchInput = $("outbound-campaigns-search");
  if (searchInput && !searchInput.dataset.ready) {
    searchInput.dataset.ready = "1";
    searchInput.addEventListener("input", () => {
      outboundCampaignSearch = searchInput.value;
      outboundCampaignPage = 1;
      renderOutboundState();
    });
  }
  if (searchInput && searchInput.value !== outboundCampaignSearch) {
    searchInput.value = outboundCampaignSearch;
  }
  const query = outboundCampaignSearch.trim().toLowerCase();
  const filteredCampaigns = outboundState.campaigns.filter((c) =>
    !query || [c.name, c.status, c.fromNumber, c.purpose]
      .some((v) => String(v || "").toLowerCase().includes(query)));
  const totalPages = Math.max(1,
    Math.ceil(filteredCampaigns.length / OUTBOUND_CAMPAIGNS_PER_PAGE));
  if (outboundCampaignPage > totalPages) outboundCampaignPage = totalPages;
  if (outboundCampaignPage < 1) outboundCampaignPage = 1;
  const pageCampaigns = filteredCampaigns.slice(
    (outboundCampaignPage - 1) * OUTBOUND_CAMPAIGNS_PER_PAGE,
    outboundCampaignPage * OUTBOUND_CAMPAIGNS_PER_PAGE);
  list.replaceChildren();
  if (!outboundState.campaigns.length) {
    list.textContent = t("outboundNoCampaigns");
  } else if (!filteredCampaigns.length) {
    list.textContent = t("outboundNoSearchResults");
  }
  for (const campaign of pageCampaigns) {
    const card = document.createElement("div");
    card.className = "outbound-campaign" +
      (campaign.id === outboundSelectedCampaignId ? " selected" : "");
    const title = document.createElement("strong");
    title.textContent = campaign.name;
    const meta = document.createElement("p");
    meta.className = "fineprint";
    meta.textContent = outboundText("outboundCampaignMeta", {
      status: campaign.status, total: campaign.totalContacts,
      from: campaign.fromNumber, concurrency: campaign.concurrency,
      attempts: campaign.maxAttempts,
      window: campaign.windowStart + "–" + campaign.windowEnd,
      timezone: campaign.defaultTimezone || "",
      counts: outboundCounts(campaign),
      cost: outboundMoney(campaign.estimatedTwoMinuteCostUsd),
      credits: Number(campaign.estimatedTwoMinuteCredits ??
        campaign.totalContacts * 40).toLocaleString(),
    }) + (campaign.documentCount
      ? " · " + outboundText("outboundDocsCount",
          { n: campaign.documentCount }) : "") +
      outboundDailyDialNote(campaign);
    const doneStatuses = ["completed", "no_answer", "busy", "failed",
      "canceled", "voicemail", "opted_out", "suppressed", "skipped"];
    const doneCount = doneStatuses.reduce(
      (sum, key) => sum + (campaign.counts?.[key] || 0), 0);
    const totalCount = campaign.totalContacts || 0;
    const pct = totalCount
      ? Math.min(100, Math.round(doneCount / totalCount * 100)) : 0;
    const progress = document.createElement("div");
    progress.className = "outbound-progress" + (pct >= 100 ? " done" : "");
    const progressLabel = document.createElement("div");
    progressLabel.className = "outbound-progress-label";
    progressLabel.textContent = outboundText("outboundProgress", {
      done: doneCount, total: totalCount, pct,
    }) + (pct >= 100 ? " · " + t("outboundProgressDone") : "");
    const progressTrack = document.createElement("div");
    progressTrack.className = "outbound-progress-track";
    progressTrack.setAttribute("role", "progressbar");
    progressTrack.setAttribute("aria-valuenow", String(pct));
    progressTrack.setAttribute("aria-valuemin", "0");
    progressTrack.setAttribute("aria-valuemax", "100");
    const progressFill = document.createElement("div");
    progressFill.className = "outbound-progress-fill";
    progressFill.style.width = pct + "%";
    progressTrack.appendChild(progressFill);
    progress.append(progressLabel, progressTrack);
    const actions = document.createElement("div");
    actions.className = "outbound-actions";
    const add = (label, action, primary) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = primary ? "primary-btn" : "ghost-btn";
      btn.textContent = label;
      btn.addEventListener("click", () => {
        if (!["edit", "results", "test", "lookup-types", "docs"].includes(action)) outboundCampaignAction(action, campaign);
      });
      actions.appendChild(btn);
      return btn;
    };
    add(t("outboundViewCalls"), "view");
    const docsBtn = add("✉", "docs");
    docsBtn.classList.add("outbound-envelope-btn");
    docsBtn.title = t("outboundDocsViewAll") +
      (campaign.documentCount ? " (" + campaign.documentCount + ")" : "");
    docsBtn.setAttribute("aria-label",
      t("outboundDocsViewAll") + " — " + campaign.name);
    docsBtn.addEventListener("click", () =>
      viewOutboundCampaignDocuments(campaign));
    const resultsBtn = add("📊", "results");
    resultsBtn.title = t("outboundResults");
    resultsBtn.setAttribute("aria-label", t("outboundResults"));
    resultsBtn.addEventListener("click", () =>
      openOutboundResults(campaign));
    const testBtn = add("📞 " + t("outboundTestCall"), "test");
    testBtn.addEventListener("click", () => openOutboundTestCall(campaign));
    {
      const lookupBtn = add("🔎 Line types", "lookup-types");
      lookupBtn.title = "Check mobile/landline via Twilio Lookup";
      lookupBtn.addEventListener("click", () =>
        openOutboundLineTypes(campaign, lookupBtn));
    }
    const editBtn = add(t("outboundEdit"), "edit");
    editBtn.disabled = campaign.status === "running";
    editBtn.addEventListener("click", () => {
      outboundEditingCampaignId = campaign.id;
      outboundSelectedCampaignId = campaign.id;
      outboundDocsCampaignId = campaign.id;
      $("outbound-name").value = campaign.name || "";
      $("outbound-purpose").value = campaign.purpose || "";
      const fromSel = $("outbound-from");
      if (fromSel) fromSel.value = campaign.fromNumber || "";
      const tzSel = $("outbound-timezone");
      if (tzSel) tzSel.value = campaign.defaultTimezone || tzSel.value;
      const voiceSel = $("outbound-voice");
      if (voiceSel) voiceSel.value = campaign.voice || "";
      const langSel = $("outbound-language");
      if (langSel) { langSel.value = "en-US"; langSel.disabled = true; }
      const agentNameInput = $("outbound-agent-name");
      if (agentNameInput) agentNameInput.value = campaign.agentName || "";
      const greetingInput = $("outbound-greeting");
      if (greetingInput) greetingInput.value = campaign.greeting || "";
      $("outbound-concurrency").value = campaign.concurrency || 1;
      $("outbound-delay-min").value = campaign.delayMinSeconds || 0;
      $("outbound-delay-max").value = campaign.delayMaxSeconds || 0;
      $("outbound-daily-limit").value = campaign.dailyCallLimit ?? 100;
      $("outbound-attempts").value = campaign.maxAttempts || 2;
      $("outbound-window-start").value = campaign.windowStart || "08:00";
      $("outbound-window-end").value = campaign.windowEnd || "17:00";
      outboundCsvText = ""; outboundFileName = ""; outboundPreview = null;
      const fileInput = $("outbound-file");
      if (fileInput) fileInput.value = "";
      renderOutboundCurrentFile(campaign);
      renderOutboundPreview();
      renderOutboundDocuments();
      selectOutboundSetupSubTab("main", false);
      selectOutboundSubTab("setup", false);
      const msg = outboundText("outboundEditing", { name: campaign.name });
      outboundSetStatus(msg, () => msg);
    });
    const startBtn = add(campaign.status === "paused"
      ? t("outboundResumeStart") : t("outboundStart"), "start", false);
    const anotherRunning = outboundState.campaigns.some(
      (c) => c.id !== campaign.id && c.status === "running");
    // Start is off/dim by default; it only lights up while the
    // campaign is running. Clickable only with consent ticked.
    const consentChecked = $("outbound-consent")?.checked === true;
    startBtn.classList.toggle("outbound-start-running",
      campaign.status === "running");
    startBtn.disabled = ["running", "completed", "stopped"]
      .includes(campaign.status) || anotherRunning || !consentChecked;
    if (anotherRunning && campaign.status !== "running") {
      startBtn.title = t("outboundOneRunning");
    }
    add(t("outboundPause"), "pause").disabled = campaign.status !== "running";
    add(t("outboundStop"), "stop")
      .disabled = ["stopped", "completed"].includes(campaign.status);
    add(t("outboundExportCsv"), "export");
    add(t("outboundDelete"), "delete").disabled = campaign.status === "running";
    card.append(title, meta, progress, actions);
    if (outboundPendingConfirm?.campaignId === campaign.id) {
      const outboundConfirmBox = document.createElement("div");
      outboundConfirmBox.className = "outbound-actions";
      const confirmText = outboundConfirmText(outboundPendingConfirm, campaign);
      const warning = document.createElement("span");
      warning.textContent = confirmText.message;
      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "primary-btn";
      confirmBtn.textContent = confirmText.confirmLabel;
      confirmBtn.addEventListener("click", () =>
        outboundCampaignAction(outboundPendingConfirm.action, campaign, true));
      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "ghost-btn";
      cancelBtn.textContent = t("outboundCancel");
      cancelBtn.addEventListener("click", () => {
        outboundPendingConfirm = null;
        outboundSetStatus(t("outboundCanceled"), () => t("outboundCanceled"));
        renderOutboundState();
      });
      outboundConfirmBox.append(warning, confirmBtn, cancelBtn);
      card.appendChild(outboundConfirmBox);
    }
    list.appendChild(card);
  }
  const pager = $("outbound-campaigns-pager");
  if (pager) {
    pager.replaceChildren();
    if (filteredCampaigns.length > OUTBOUND_CAMPAIGNS_PER_PAGE) {
      const mkBtn = (label, page, disabled, current) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ghost-btn outbound-pager-btn" +
          (current ? " current" : "");
        btn.textContent = label;
        btn.disabled = disabled;
        if (current) btn.setAttribute("aria-current", "page");
        btn.addEventListener("click", () => {
          outboundCampaignPage = page;
          renderOutboundState();
        });
        return btn;
      };
      pager.appendChild(mkBtn(t("prevPage"),
        outboundCampaignPage - 1, outboundCampaignPage <= 1, false));
      for (let page = 1; page <= totalPages; page++) {
        pager.appendChild(mkBtn(String(page), page,
          page === outboundCampaignPage, page === outboundCampaignPage));
      }
      pager.appendChild(mkBtn(t("nextPage"),
        outboundCampaignPage + 1, outboundCampaignPage >= totalPages, false));
      const info = document.createElement("span");
      info.className = "fineprint outbound-pager-info";
      info.textContent = outboundText("outboundPageInfo", {
        page: outboundCampaignPage, pages: totalPages,
        total: filteredCampaigns.length,
      });
      pager.appendChild(info);
    }
  }
  const campaign = selectedOutboundCampaign();
  if (campaign) outboundSelectedCampaignId = campaign.id;
  const campaignSel = $("outbound-calls-campaign");
  if (campaignSel) {
    campaignSel.replaceChildren();
    for (const c of outboundState.campaigns) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.name + " · " + c.status;
      campaignSel.appendChild(opt);
    }
    campaignSel.value = campaign ? campaign.id : "";
    campaignSel.disabled = !outboundState.campaigns.length;
    if (!campaignSel.dataset.ready) {
      campaignSel.dataset.ready = "1";
      campaignSel.addEventListener("change", () => {
        outboundSelectedCampaignId = campaignSel.value;
        outboundSelectedContactId = "";
        outboundCallsShown = 50;
        renderOutboundState();
      });
    }
  }
  const prevCallsScroll = detail.scrollTop;
  detail.replaceChildren();
  if (!campaign) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = t("outboundNoCampaignSelected");
    detail.appendChild(empty);
    renderOutboundTranscript(null);
  } else {
    const liveStatuses = ["dialing", "ringing", "in_progress"];
    const contacts = [...campaign.contacts].sort((a, b) => {
      const rank = (c) => liveStatuses.includes(c.status) ? 0
        : c.attempts > 0 ? 1 : 2;
      return rank(a) - rank(b) ||
        (b.startedAt || 0) - (a.startedAt || 0) || a.row - b.row;
    });
    if (!contacts.some((c) => c.id === outboundSelectedContactId)) {
      outboundSelectedContactId = contacts[0]?.id || "";
    }
    if (!contacts.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = t("outboundNoCalledNumbers");
      detail.appendChild(empty);
    }
    const colorGroup = (status) => status === "completed" ? "advised"
      : ["no_answer", "busy", "voicemail", "retry"].includes(status) ? "noanswer"
      : ["failed", "canceled", "opted_out", "suppressed", "skipped"]
          .includes(status) ? "wrong"
      : liveStatuses.includes(status) ? "live" : "queued";
    const groupCounts = { advised: 0, noanswer: 0, wrong: 0, live: 0, queued: 0 };
    for (const c of contacts) groupCounts[colorGroup(c.status)] += 1;
    const legend = document.createElement("div");
    legend.className = "outbound-legend outbound-call-stats";
    const statChip = (group, key, count) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "outbound-legend-item outbound-stat-chip" +
        (outboundCallFilter === group ? " selected" : "");
      const swatch = document.createElement("span");
      swatch.className = "dot status-" + group;
      const label = document.createElement("span");
      label.textContent = t(key);
      const total = document.createElement("strong");
      total.textContent = String(count);
      item.append(swatch, label, total);
      item.addEventListener("click", () => {
        outboundCallFilter = outboundCallFilter === group ? "all" : group;
        outboundCallsShown = 50;
        renderOutboundState();
      });
      legend.appendChild(item);
    };
    statChip("all", "outboundOutcomeAll", contacts.length);
    for (const [group, key] of [["advised", "outboundLegendAdvised"],
      ["noanswer", "outboundLegendNoAnswer"],
      ["wrong", "outboundLegendWrong"],
      ["live", "outboundLegendLive"],
      ["queued", "outboundLegendQueued"]]) {
      statChip(group, key, groupCounts[group]);
    }
    const exportBtn = document.createElement("button");
    exportBtn.type = "button";
    exportBtn.className = "ghost-btn outbound-stat-export";
    exportBtn.textContent = "⬇ CSV";
    exportBtn.title = t("outboundExportCsv");
    exportBtn.addEventListener("click", () => {
      const rows = contacts.filter((c) =>
        outboundCallFilter === "all" ||
        colorGroup(c.status) === outboundCallFilter);
      const esc = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
      const csv = ["name,phone,status,attempts,duration_seconds",
        ...rows.map((c) => [esc(c.name), esc(c.phone), esc(c.status),
          c.attempts, c.durationSeconds || 0].join(","))].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = (campaign.name || "campaign").replace(/[^\w-]+/g, "-") +
        "-" + outboundCallFilter + ".csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
    const statsWrap = document.createElement("div");
    statsWrap.className = "outbound-stats-wrap";
    const statsArrow = document.createElement("button");
    statsArrow.type = "button";
    statsArrow.className = "outbound-stats-arrow";
    const syncStatsArrow = () => {
      const atEnd = legend.scrollLeft + legend.clientWidth >=
        legend.scrollWidth - 4;
      statsArrow.textContent = atEnd && legend.scrollLeft > 4 ? "‹" : "›";
      statsArrow.setAttribute("aria-label", statsArrow.textContent);
    };
    statsArrow.addEventListener("click", () => {
      const atEnd = legend.scrollLeft + legend.clientWidth >=
        legend.scrollWidth - 4;
      if (atEnd && legend.scrollLeft > 4) {
        legend.scrollTo({ left: 0, behavior: "smooth" });
      } else {
        legend.scrollBy({ left: 220, behavior: "smooth" });
      }
    });
    legend.addEventListener("scroll", () => {
      outboundStatsScrollLeft = legend.scrollLeft;
      syncStatsArrow();
    }, { passive: true });
    statsWrap.append(legend, statsArrow, exportBtn);
    detail.appendChild(statsWrap);
    // Line-type selection row under the stats row (Lee 21/12/2026):
    // tick a category to call those numbers, untick to skip them.
    const lineRow = document.createElement("div");
    lineRow.className = "outbound-line-types-row";
    for (const type of ["landline", "fixedVoip", "mobile",
      "nonFixedVoip"]) {
      const rows = contacts.filter((c) => !c.isTest &&
        c.lineType === type);
      const label = document.createElement("label");
      label.className = "outbound-line-type-chip";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = rows.length > 0 &&
        rows.every((c) => c.selectedForCall !== false);
      box.indeterminate = rows.some((c) =>
        c.selectedForCall !== false) && !box.checked;
      box.disabled = !rows.length;
      box.addEventListener("change", async () => {
        const checked = box.checked;
        // Optimistic local update so polling re-renders cannot
        // revert the checkbox before the save returns.
        for (const c of contacts) {
          if (!c.isTest && c.lineType === type) {
            c.selectedForCall = checked;
          }
        }
        const selectedIds = contacts
          .filter((c) => !c.isTest && c.selectedForCall !== false)
          .map((c) => c.id);
        renderOutboundState();
        const data = await outboundApi("line-selection", {
          campaignId: campaign.id, selectedIds,
        });
        if (data?.ok) {
          const msg = `Selected ${data.selectedCount} number(s) to call.`;
          outboundSetStatus(msg, () => msg);
        } else {
          for (const c of contacts) {
            if (!c.isTest && c.lineType === type) {
              c.selectedForCall = !checked;
            }
          }
        }
        renderOutboundState();
      });
      const text = document.createElement("span");
      text.textContent = `${type} ${rows.length}`;
      label.append(box, text);
      lineRow.appendChild(label);
    }
    detail.appendChild(lineRow);
    legend.scrollLeft = outboundStatsScrollLeft;
    syncStatsArrow();
    const visibleContacts = contacts.filter((c) =>
      outboundCallFilter === "all" ||
      colorGroup(c.status) === outboundCallFilter);
    if (!visibleContacts.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = t("outboundNoCalledNumbers");
      detail.appendChild(empty);
    }
    for (const contact of visibleContacts.slice(0, outboundCallsShown)) {
      const group = colorGroup(contact.status);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "session-btn status-" + group +
        (liveStatuses.includes(contact.status) ? " live" : "") +
        (contact.id === outboundSelectedContactId ? " selected" : "");
      const dot = document.createElement("span");
      dot.className = "dot status-" + group;
      const main = document.createElement("span");
      main.className = "outbound-call-main";
      const title = document.createElement("span");
      title.textContent = contact.name
        ? contact.name + " · " + contact.phone : contact.phone;
      const sub = document.createElement("span");
      sub.className = "meta";
      const statusWord = document.createElement("span");
      statusWord.className = "outbound-status-word status-" + group;
      statusWord.textContent = contact.status;
      if (contact.lineType) {
        sub.append(document.createTextNode(
          (contact.selectedForCall === false ? "☐ " : "☑ ") +
          contact.lineType + " · "));
      }
      sub.append(statusWord, document.createTextNode(
        (contact.durationSeconds
          ? " · " + contact.durationSeconds + "s" : "") +
        " · " + outboundText("outboundAttemptsMeta",
          { attempts: contact.attempts }) +
        (contact.startedAt
          ? " · " + fmtTime(contact.startedAt, contact.phone) : "")));
      main.append(title, document.createElement("br"), sub);
      btn.append(dot, main);
      btn.addEventListener("click", () => {
        outboundSelectedContactId = contact.id;
        renderOutboundState();
      });
      detail.appendChild(btn);
    }
    if (visibleContacts.length > outboundCallsShown) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "ghost-btn outbound-load-more";
      more.textContent = t("outboundLoadMore") + " (" +
        outboundCallsShown + "/" + visibleContacts.length + ")";
      more.addEventListener("click", () => {
        outboundCallsScrollTop = detail.scrollTop;
        outboundCallsShown += 50;
        renderOutboundState();
      });
      detail.appendChild(more);
    }
    detail.scrollTop = outboundCallsScrollTop >= 0 ? outboundCallsScrollTop : prevCallsScroll;
    outboundCallsScrollTop = -1;
    renderOutboundTranscript(campaign);
  }
  const running = outboundState.campaigns.some((c) => c.status === "running");
  const anyLive = outboundState.campaigns.some((c) =>
    (c.contacts || []).some((x) =>
      ["dialing", "ringing", "in_progress"].includes(x.status)));
  if (outboundPollTimer) clearTimeout(outboundPollTimer);
  outboundPollTimer = (running || anyLive) && phoneSection === "call"
    ? setTimeout(() => loadOutboundState(true), anyLive ? 5000 : 10000)
    : null;
}
async function outboundApi(action, body = {}) {
  const { status, data } = await api("/api/admin/outbound/" + action, {
    method: "POST", token: userToken, body,
  });
  if (!data?.ok) {
    outboundSetStatus(data?.error ||
      outboundText("outboundRequestFailed", { status }));
    if (status === 403 && !callTabVisible()) outboundSetStatus(t("outboundAdminOnly"), () => t("outboundAdminOnly"));
    return null;
  }
  if (typeof data.outboundForUsers === "boolean") {
    outboundForUsers = data.outboundForUsers;
    applyCallTabVisibility();
  }
  if (Array.isArray(data.campaigns)) {
    outboundState = {
      campaigns: data.campaigns,
      suppressionCount: data.suppressionCount || 0,
      defaultFrom: typeof data.defaultFrom === "string"
        ? data.defaultFrom : outboundState.defaultFrom,
      creditsBalance: data.creditsBalance ?? outboundState.creditsBalance,
      outboundCreditsPerMinute:
        data.outboundCreditsPerMinute ?? outboundState.outboundCreditsPerMinute ?? 20,
    };
    renderOutboundRate();
    renderOutboundState();
  }
  return data;
}
async function loadOutboundState(silent) {
  if (!callTabVisible()) return;
  loadOutboundFromOptions(false);
  if (!silent) outboundSetStatus(t("outboundLoading"), () => t("outboundLoading"));
  const data = await outboundApi("state");
  if (data && !silent) {
    outboundSetStatus(outboundText("outboundLoaded", {
      n: data.campaigns.length, suppression: data.suppressionCount,
    }), () => outboundText("outboundLoaded", {
      n: data.campaigns.length, suppression: data.suppressionCount,
    }));
  }
}

/* Results popup: classify every customer (closed / needs advice /
 * refused / no answer / wrong number / voicemail / pending). */


function confirmLineTypeCharge(campaign, count) {
  return new Promise((resolve) => {
    document.querySelector(".outbound-results-overlay")?.remove();
    const overlay = document.createElement("div");
    overlay.className = "outbound-results-overlay";
    const modal = document.createElement("div");
    modal.className = "outbound-results-modal";
    const head = document.createElement("div");
    head.className = "outbound-results-head";
    const title = document.createElement("strong");
    title.textContent = "🔎 Line types — " + campaign.name;
    head.appendChild(title);
    const body = document.createElement("p");
    body.textContent = `${count} number(s) not checked yet. ` +
      `Checking costs 1 credit per number = ${count} credits, ` +
      `charged once per number. Numbers already checked are free. ` +
      `Your balance: ${outboundState.creditsBalance ?? "—"} credits.`;
    const footer = document.createElement("div");
    footer.className = "outbound-results-head";
    const cancel = document.createElement("button");
    cancel.type = "button"; cancel.className = "ghost-btn";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => {
      overlay.remove(); resolve(false);
    });
    const confirm = document.createElement("button");
    confirm.type = "button"; confirm.className = "primary-btn";
    confirm.textContent = `Check ${count} number(s) · ${count} credits`;
    confirm.addEventListener("click", () => {
      overlay.remove(); resolve(true);
    });
    footer.append(cancel, confirm);
    modal.append(head, body, footer);
    overlay.appendChild(modal);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) { overlay.remove(); resolve(false); }
    });
    document.body.appendChild(overlay);
  });
}


function showLineTypeProgress(campaign, total) {
  document.querySelector(".outbound-results-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.className = "outbound-results-overlay";
  const modal = document.createElement("div");
  modal.className = "outbound-results-modal";
  const head = document.createElement("div");
  head.className = "outbound-results-head";
  const title = document.createElement("strong");
  title.textContent = "🔎 Checking line types — " + campaign.name;
  head.appendChild(title);
  const label = document.createElement("p");
  const barWrap = document.createElement("div");
  barWrap.className = "outbound-progress-track";
  const bar = document.createElement("div");
  bar.className = "outbound-progress-fill";
  barWrap.appendChild(bar);
  modal.append(head, label, barWrap);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  const update = (done) => {
    const pct = total ? Math.round(done / total * 100) : 100;
    label.textContent = `Checked ${done}/${total} number(s) · ${pct}%`;
    bar.style.width = pct + "%";
  };
  update(0);
  return { update, close: () => overlay.remove() };
}

async function openOutboundLineTypes(campaign, btn) {
  const uncheckedCount = campaign.contacts.filter((c) =>
    !c.isTest && !c.lineType).length;
  if (uncheckedCount) {
    const ok = await confirmLineTypeCharge(campaign, uncheckedCount);
    if (!ok) return;
  }
  if (uncheckedCount) {
    if (btn) { btn.disabled = true; btn.textContent = "🔎 Checking…"; }
    // Progress popup while classifying, then result popup opens.
    const progress = showLineTypeProgress(campaign, uncheckedCount);
    let done = 0;
    for (let i = 0; i < 20; i++) {
      const data = await outboundApi("lookup-types",
        { campaignId: campaign.id });
      if (!data) break;
      done += data.checked || 0;
      progress.update(Math.min(done, uncheckedCount));
      if (!data.counts?.unchecked) break;
    }
    progress.update(uncheckedCount);
    progress.close();
    if (btn) { btn.disabled = false; btn.textContent = "🔎 Line types"; }
    campaign = outboundState.campaigns.find((c) => c.id === campaign.id) ||
      campaign;
  }
  document.querySelector(".outbound-results-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.className = "outbound-results-overlay";
  const modal = document.createElement("div");
  modal.className = "outbound-results-modal";
  const head = document.createElement("div");
  head.className = "outbound-results-head";
  const title = document.createElement("strong");
  title.textContent = "🔎 Line types — " + campaign.name;
  const close = document.createElement("button");
  close.type = "button"; close.className = "ghost-btn";
  close.textContent = "✕";
  close.addEventListener("click", () => overlay.remove());
  head.append(title, close);
  const types = ["landline", "fixedVoip", "mobile", "nonFixedVoip"];
  const contacts = campaign.contacts.filter((c) => !c.isTest);
  const selected = new Set(contacts
    .filter((c) => c.selectedForCall !== false).map((c) => c.id));
  const tabs = document.createElement("div");
  tabs.className = "outbound-subtabs";
  const list = document.createElement("div");
  list.className = "outbound-results-list";
  const footer = document.createElement("div");
  footer.className = "outbound-results-head";
  const countLabel = document.createElement("span");
  const save = document.createElement("button");
  save.type = "button"; save.className = "primary-btn";
  save.textContent = "Save selection";
  const updateCount = () => {
    countLabel.textContent = `Selected to call: ${selected.size}/${contacts.length}`;
  };
  save.addEventListener("click", async () => {
    save.disabled = true;
    const data = await outboundApi("line-selection", {
      campaignId: campaign.id, selectedIds: [...selected],
    });
    save.disabled = false;
    if (data?.ok) {
      const msg = `Selected ${data.selectedCount} number(s) to call.`;
      outboundSetStatus(msg, () => msg);
      overlay.remove();
      renderOutboundState();
    }
  });
  footer.append(countLabel, save);
  let activeType = "landline";
  const renderList = () => {
    list.replaceChildren();
    const rows = contacts.filter((c) =>
      (c.lineType || "unknown") === activeType);
    const allRow = document.createElement("label");
    allRow.className = "outbound-line-row";
    const allBox = document.createElement("input");
    allBox.type = "checkbox";
    allBox.checked = rows.length > 0 &&
      rows.every((c) => selected.has(c.id));
    allBox.addEventListener("change", () => {
      for (const c of rows) {
        if (allBox.checked) selected.add(c.id);
        else selected.delete(c.id);
      }
      updateCount(); renderList();
    });
    const allLabel = document.createElement("span");
    allLabel.textContent = `Select all ${activeType} (${rows.length})`;
    allRow.append(allBox, allLabel);
    list.appendChild(allRow);
    for (const contact of rows) {
      const row = document.createElement("label");
      row.className = "outbound-line-row";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = selected.has(contact.id);
      box.addEventListener("change", () => {
        if (box.checked) selected.add(contact.id);
        else selected.delete(contact.id);
        updateCount();
      });
      const label = document.createElement("span");
      label.textContent = `${contact.name || ""} · ${contact.phone} · ${contact.status}`;
      row.append(box, label);
      list.appendChild(row);
    }
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No numbers in this group.";
      list.appendChild(empty);
    }
  };
  for (const type of types) {
    const count = contacts.filter((c) => c.lineType === type).length;
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "outbound-subtab";
    tab.textContent = `${type} ${count}`;
    tab.setAttribute("aria-selected", String(type === activeType));
    tab.addEventListener("click", () => {
      activeType = type;
      for (const b of tabs.children) {
        b.setAttribute("aria-selected",
          String(b.textContent.startsWith(type + " ")));
      }
      renderList();
    });
    tabs.appendChild(tab);
  }
  updateCount();
  renderList();
  modal.append(head, tabs, list, footer);
  overlay.appendChild(modal);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) overlay.remove();
  });
  document.body.appendChild(overlay);
}

async function openOutboundResults(campaign) {
  document.querySelector(".outbound-results-overlay")?.remove();
  const overlay = document.createElement("div");
  overlay.className = "outbound-results-overlay";
  const modal = document.createElement("div");
  modal.className = "outbound-results-modal";
  const head = document.createElement("div");
  head.className = "outbound-results-head";
  const title = document.createElement("strong");
  title.textContent = "📊 " + t("outboundResults") + " — " + campaign.name;
  const close = document.createElement("button");
  close.type = "button"; close.className = "ghost-btn";
  close.textContent = "✕";
  close.addEventListener("click", () => overlay.remove());
  head.append(title, close);
  const body = document.createElement("div");
  body.className = "outbound-results-body";
  body.textContent = "…";
  modal.append(head, body);
  overlay.appendChild(modal);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) overlay.remove();
  });
  document.body.appendChild(overlay);
  const data = await outboundApi("results", { campaignId: campaign.id });
  if (!data?.results) { body.textContent = "—"; return; }
  const outcomeKeys = {
    closed: "outboundOutcomeClosed",
    needs_advice: "outboundOutcomeNeedsAdvice",
    refused: "outboundOutcomeRefused",
    no_answer: "outboundOutcomeNoAnswer",
    wrong_number: "outboundOutcomeWrong",
    voicemail: "outboundOutcomeVoicemail",
    pending: "outboundOutcomePending",
    other: "outboundOutcomeOther",
  };
  const order = Object.keys(outcomeKeys);
  let filter = "all";
  const render = () => {
    body.replaceChildren();
    const chips = document.createElement("div");
    chips.className = "outbound-results-chips";
    const chip = (value, label, count) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "outbound-results-chip outcome-" + value +
        (filter === value ? " selected" : "");
      btn.textContent = label + " · " + count;
      btn.addEventListener("click", () => { filter = value; render(); });
      chips.appendChild(btn);
    };
    chip("all", t("outboundOutcomeAll"), data.total);
    for (const outcome of order) {
      if (data.counts[outcome]) {
        chip(outcome, t(outcomeKeys[outcome]), data.counts[outcome]);
      }
    }
    body.appendChild(chips);
    const list = document.createElement("div");
    list.className = "outbound-results-list";
    for (const r of data.results) {
      if (filter !== "all" && r.outcome !== filter) continue;
      const row = document.createElement("div");
      row.className = "outbound-results-row outcome-" + r.outcome;
      const main = document.createElement("span");
      main.textContent = (r.name ? r.name + " · " : "") + r.phone +
        (r.note ? " — " + r.note : "");
      const badge = document.createElement("span");
      badge.className = "outbound-outcome-badge outcome-" + r.outcome;
      badge.textContent = t(outcomeKeys[r.outcome] || "outboundOutcomeOther");
      row.append(main, badge);
      list.appendChild(row);
    }
    body.appendChild(list);
  };
  render();
}
async function outboundCampaignAction(action, campaign, confirmed = false) {
  outboundSelectedCampaignId = campaign.id;
  if (!confirmed && !["start", "stop", "delete", "suppress"].includes(action)) {
    outboundPendingConfirm = null;
  }
  if (action === "view") {
    renderOutboundState();
    selectOutboundSubTab("calls", false);
    return;
  }
  if (action === "suppress") {
    if (!confirmed) return;
    const phone = outboundPendingConfirm?.phone;
    outboundPendingConfirm = null;
    const data = await outboundApi("suppress", { phone });
    if (data) outboundSetStatus(outboundText("outboundSuppressed", { phone }), () => outboundText("outboundSuppressed", { phone }));
    return;
  }
  if (action === "export") {
    const data = await outboundApi("export", { campaignId: campaign.id });
    if (!data) return;
    const blob = new Blob([data.csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = data.fileName || "outbound-results.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    outboundSetStatus(t("outboundExported"), () => t("outboundExported"));
    return;
  }
  if (action === "start") {
    if (!$("outbound-consent").checked) {
      outboundSetStatus(t("outboundConsentRequired"), () => t("outboundConsentRequired"));
      $("outbound-consent").focus();
      return;
    }
    if (!confirmed) {
      outboundPendingConfirm = { action: "start", campaignId: campaign.id };
      outboundSetStatus(outboundConfirmText(outboundPendingConfirm, campaign).message, () => outboundConfirmText(outboundPendingConfirm, campaign).message);
      renderOutboundState();
      return;
    }
    outboundPendingConfirm = null;
    const data = await outboundApi("start", {
      campaignId: campaign.id, consentConfirmed: true,
    });
    if (data) outboundSetStatus(t("outboundStarted"), () => t("outboundStarted"));
    return;
  }
  if ((action === "stop" || action === "delete") && !confirmed) {
    outboundPendingConfirm = { action, campaignId: campaign.id };
    outboundSetStatus(outboundConfirmText(outboundPendingConfirm, campaign).message, () => outboundConfirmText(outboundPendingConfirm, campaign).message);
    renderOutboundState();
    return;
  }
  outboundPendingConfirm = null;
  const data = await outboundApi(action, { campaignId: campaign.id });
  if (data) {
    const verbKey = { pause: "outboundVerbPause", stop: "outboundVerbStop",
      delete: "outboundVerbDelete" }[action];
    outboundSetStatus(outboundText("outboundActionDone",
      { action: verbKey ? t(verbKey) : action }), () => outboundText("outboundActionDone",
      { action: verbKey ? t(verbKey) : action }));
  }
}
function outboundDownloadSample() {
  const csv = "name,phone,language,purpose,notes,consent,timezone,scheduled_at\n" +
    "\"Example Customer\",\"+14155550123\",\"en-US\",\"confirm tomorrow's appointment\",\"Existing customer\",\"yes\",\"America/Los_Angeles\",\"\"\n" +
    "\"Sample Customer 2\",\"+84912345678\",\"vi-VN\",\"remind about tomorrow's appointment\",\"Customer consented\",\"yes\",\"Asia/Ho_Chi_Minh\",\"\"\n";
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "roamready-outbound-sample.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/* Admin toggle beside the Call title: show/hide the Call tab for
 * regular users. Users never see the toggle; the title drops
 * "(admin only)" while it is on. */
function renderOutboundUserToggle() {
  const title = $("outbound-call-title");
  if (title) {
    title.dataset.i18n = outboundForUsers
      ? "outboundCallTitleUsers" : "outboundCallTitle";
    title.textContent = t(title.dataset.i18n);
  }
  const ruleTab = $("outbound-subtab-rule");
  if (ruleTab) ruleTab.hidden = !isAdminUser;
  const wrap = $("outbound-user-toggle-wrap");
  if (!wrap) return;
  wrap.hidden = !isAdminUser;
  const btn = $("outbound-user-toggle");
  const label = $("outbound-user-toggle-label");
  const state = $("outbound-user-toggle-state");
  if (label) label.textContent = t("outboundShowForUsers");
  if (state) {
    state.textContent = t(outboundForUsers
      ? "outboundUsersOn" : "outboundUsersOff");
  }
  if (btn) {
    btn.setAttribute("aria-checked", String(outboundForUsers));
    btn.setAttribute("aria-label", t("outboundShowForUsers"));
    btn.title = t("outboundShowForUsers") + " — " +
      t(outboundForUsers ? "outboundUsersOn" : "outboundUsersOff");
  }
}
async function toggleOutboundForUsers() {
  if (!isAdminUser) return;
  const next = !outboundForUsers;
  const btn = $("outbound-user-toggle");
  if (btn) btn.disabled = true;
  const data = await outboundApi("user-access", { enabled: next });
  if (btn) btn.disabled = false;
  if (!data) { renderOutboundUserToggle(); return; }
  outboundForUsers = data.outboundForUsers === true;
  applyCallTabVisibility();
  const key = outboundForUsers
    ? "outboundUsersOnSaved" : "outboundUsersOffSaved";
  outboundSetStatus(t(key), () => t(key));
}
/* --- Call > Direct app: browser microphone -> own Android app ---
 * Twilio Voice JS SDK 2.19.2 self-hosted at /vendor/ (official
 * npm dist, lazy-loaded only when this subtab opens). The browser
 * identity is separate from Android, so calling the app never
 * rings this browser. Metering: 5 credits/minute, answered only
 * (server-side, exactly-once per CallSid). */
let directWeb = {
  bound: false, loading: false, token: "", expiresAt: 0,
  numbers: [], ownNumbers: [], check: null, checking: false,
  checkSeq: 0, debounce: null, enabling: false,
  device: null, call: null, muted: false,
  timer: null, startedAt: 0, sdkPromise: null,
  panelActive: false, registered: false, registering: false,
  ensurePromise: null, lastErrorCode: "",
  calling: false, callSeq: 0, callTimeoutMs: 15_000, boundEl: null,
  incomingCall: null, incomingFrom: "",
  titleTimer: null, savedTitle: "", ringTimer: null,
  audioCtx: null,
};
function directWebText(key, vars = {}) {
  let s = t(key);
  for (const [k, v] of Object.entries(vars)) {
    s = s.replaceAll("{" + k + "}", String(v));
  }
  return s;
}
function directWebSetStatus(key, vars) {
  const el = $("direct-web-status");
  if (el) el.textContent = key ? directWebText(key, vars) : "";
}
function directWebNormalize(raw) {
  let cleaned = String(raw ?? "").replace(/[\s().-]/g, "");
  if (cleaned.startsWith("00")) cleaned = "+" + cleaned.slice(2);
  return /^\+[1-9]\d{7,14}$/.test(cleaned) ? cleaned : "";
}
function directWebInputNumber() {
  return directWebNormalize($("direct-web-number")?.value ?? "");
}
function directWebCheckStatus() {
  // While a call is being set up the status line belongs to
  // "Calling…" — a preflight repaint must not overwrite it.
  if (directWeb.calling) return;
  const number = directWebInputNumber();
  const raw = ($("direct-web-number")?.value ?? "").trim();
  if (!raw) return directWebSetStatus("directWebEnter");
  if (!number) return directWebSetStatus("directWebInvalid");
  const c = directWeb.check;
  if (directWeb.checking || !c || c.phoneNumber !== number) {
    return directWebSetStatus("directWebChecking", { number });
  }
  const key = {
    ok: "directWebReady",
    invalid_number: "directWebInvalid",
    not_found: "directWebNotFound",
    excluded_number: "directWebExcluded",
    direct_app_off: c.mine
      ? "directWebOffMine" : "directWebOffOther",
    not_your_number: "directWebNotYours",
    insufficient_credits: "directWebCredits",
    numbers_disabled: "directWebNotActivated",
    kyc_required: "directWebNotActivated",
    target_not_activated: "directWebNotActivated",
  }[c.reason] || "directWebError";
  directWebSetStatus(key, { number });
}
function directWebRenderReceive() {
  const el = $("direct-web-receive-status");
  if (el) {
    el.textContent = directWebText(directWeb.registered
      ? "directWebReceiveReady"
      : directWeb.registering
        ? "directWebReceiveRegistering" : "directWebReceiveOff");
  }
  const banner = $("direct-web-incoming");
  if (banner) {
    banner.hidden = !directWeb.incomingCall;
    const text = $("direct-web-incoming-text");
    if (text && directWeb.incomingCall) {
      text.textContent = directWebText("directWebIncoming", {
        number: directWeb.incomingFrom || "Android app",
      });
    }
  }
}
function directWebRender() {
  const input = $("direct-web-number");
  const callBtn = $("direct-web-call");
  if (!input || !callBtn) return;
  const list = $("direct-web-suggestions");
  if (list) {
    const suggestions = [...new Set([
      ...directWeb.numbers, ...directWeb.ownNumbers])];
    list.replaceChildren(...suggestions.map((n) => {
      const opt = document.createElement("option");
      opt.value = n;
      return opt;
    }));
  }
  const number = directWebInputNumber();
  const busy = Boolean(directWeb.call) || directWeb.calling ||
    directWeb.loading;
  // The number field is ALWAYS typeable (except mid-call): an
  // admin with no Direct number of their own can type a user
  // number like +17822976262 and preflight it.
  input.disabled = Boolean(directWeb.call) || directWeb.calling;
  callBtn.disabled = busy || directWeb.checking || !number ||
    !directWeb.check || directWeb.check.phoneNumber !== number ||
    !directWeb.check.canCall;
  const enableBtn = $("direct-web-enable");
  if (enableBtn) {
    const show = !directWeb.call && !directWeb.calling && number &&
      directWeb.check?.phoneNumber === number &&
      directWeb.check.mine && !directWeb.check.directApp &&
      directWeb.check.canEnable;
    enableBtn.hidden = !show;
    enableBtn.disabled = directWeb.enabling || directWeb.loading;
  }
  const muteBtn = $("direct-web-mute");
  const hangBtn = $("direct-web-hangup");
  if (muteBtn) {
    muteBtn.disabled = !directWeb.call;
    muteBtn.textContent = t(directWeb.muted
      ? "directWebUnmute" : "directWebMute");
  }
  // Hang up is live during call setup too, so a stuck
  // "Calling…" can always be cancelled by Lee.
  if (hangBtn) hangBtn.disabled = !directWeb.call && !directWeb.calling;
  directWebRenderReceive();
}
function directWebStopTimer() {
  if (directWeb.timer) clearInterval(directWeb.timer);
  directWeb.timer = null;
}
function directWebStartTimer() {
  directWebStopTimer();
  directWeb.startedAt = Date.now();
  const el = $("direct-web-timer");
  const tick = () => {
    const s = Math.floor((Date.now() - directWeb.startedAt) / 1000);
    if (el) {
      el.textContent = String(Math.floor(s / 60)).padStart(2, "0") +
        ":" + String(s % 60).padStart(2, "0");
    }
  };
  tick();
  directWeb.timer = setInterval(tick, 1000);
}
async function fetchDirectWebToken() {
  const { status, data } = await api(
    "/api/direct-call/token?device=web",
    { token: userToken, timeoutMs: 10000 });
  directWeb.numbers = Array.isArray(data?.directAppNumbers)
    ? data.directAppNumbers : [];
  directWeb.ownNumbers = Array.isArray(data?.numbers)
    ? data.numbers : [];
  if (data?.ok && data.token) {
    directWeb.token = data.token;
    directWeb.expiresAt = Number(data.expiresAt ?? 0);
    return { ok: true };
  }
  directWeb.token = ""; directWeb.expiresAt = 0;
  return { ok: false, status, code: data?.code ?? "" };
}
async function directWebPreflight() {
  const number = directWebInputNumber();
  if (!number || directWeb.call) {
    directWeb.check = null;
    directWebRender();
    if (!directWeb.call) directWebCheckStatus();
    return null;
  }
  const seq = ++directWeb.checkSeq;
  directWeb.checking = true;
  directWebRender();
  directWebCheckStatus();
  try {
    const { status, data } = await api("/api/direct-call/web-check", {
      method: "POST", token: userToken, body: { phoneNumber: number },
      timeoutMs: 10000,
    });
    if (seq !== directWeb.checkSeq) return null; // stale typing
    // Clear `checking` BEFORE painting the final status:
    // directWebCheckStatus() shows "Checking…" while the flag
    // is on, which used to stick forever after a good check.
    directWeb.checking = false;
    if (status === 401) {
      directWeb.check = null;
      directWebSetStatus("directWebSignIn");
      return null;
    }
    directWeb.check = data?.ok ? data : null;
    if (!directWeb.check) {
      directWebSetStatus(status === 0
        ? "directWebCheckTimeout" : "directWebError", { number });
    } else {
      directWebCheckStatus();
    }
    return directWeb.check;
  } catch {
    if (seq === directWeb.checkSeq) {
      directWeb.checking = false;
      directWeb.check = null;
      directWebSetStatus("directWebCheckTimeout", { number });
    }
    return null;
  } finally {
    if (seq === directWeb.checkSeq) {
      directWeb.checking = false;
      directWebRender();
      // Re-paint final status now that checking is off, unless
      // a call status is on screen.
      if (!directWeb.call && !directWeb.calling && directWeb.check) {
        directWebCheckStatus();
      }
    }
  }
}
function directWebSchedulePreflight() {
  if (directWeb.calling || directWeb.call) return;
  if (directWeb.debounce) clearTimeout(directWeb.debounce);
  directWeb.checkSeq += 1; // invalidate any in-flight check
  directWeb.checking = false;
  directWeb.check = null;
  directWebRender();
  directWebCheckStatus();
  if (!directWebInputNumber()) return;
  directWeb.debounce = setTimeout(() => {
    directWeb.debounce = null;
    directWebPreflight();
  }, 500);
}
async function loadDirectWebPanel(force) {
  directWeb.panelActive = true;
  if (directWeb.loading || directWeb.call || directWeb.calling) return;
  directWeb.loading = true;
  directWebRender();
  try {
    const r = await fetchDirectWebToken();
    const input = $("direct-web-number");
    if (input && !input.value.trim() && directWeb.numbers.length) {
      input.value = directWeb.numbers[0];
    }
    if (r.status === 401) {
      directWeb.registered = false;
      directWebSetStatus("directWebSignIn");
      directWebRenderReceive();
    } else if (!r.ok) {
      // Cannot register to receive (no number/credits/KYC), but
      // still preflight so the status line says exactly why.
      directWeb.registered = false;
      directWebRenderReceive();
      if (directWebInputNumber()) {
        await directWebPreflight();
      } else {
        directWebSetStatus("directWebEnter");
      }
    } else {
      // Register to RECEIVE app calls as soon as the tab opens
      // (no mic/notification request), in parallel with the
      // number preflight so neither blocks the other.
      const registering = ensureDirectWebDevice();
      if (directWebInputNumber()) {
        await directWebPreflight();
      } else {
        directWebSetStatus("directWebEnter");
      }
      await registering;
    }
  } catch {
    directWebSetStatus("directWebError");
  } finally {
    directWeb.loading = false;
    directWebRender();
  }
  void force;
}
async function directWebEnable() {
  const number = directWebInputNumber();
  if (!number || directWeb.enabling || directWeb.call ||
      directWeb.calling ||
      !directWeb.check?.mine || directWeb.check.directApp) return;
  directWeb.enabling = true;
  directWebSetStatus("directWebEnabling", { number });
  directWebRender();
  try {
    const { data } = await api("/api/direct-call/settings", {
      method: "POST", token: userToken,
      body: { phoneNumber: number, directApp: true },
    });
    if (!data?.ok) throw new Error(data?.code || "settings");
    if (!directWeb.numbers.includes(number)) {
      directWeb.numbers.push(number);
    }
    await directWebPreflight();
    if (directWeb.check?.canCall) {
      directWebSetStatus("directWebEnabled", { number });
    }
  } catch {
    directWebSetStatus("directWebError");
  } finally {
    directWeb.enabling = false;
    directWebRender();
  }
}
function loadDirectWebSdk() {
  if (window.Twilio?.Device) return Promise.resolve(window.Twilio);
  if (!directWeb.sdkPromise) {
    directWeb.sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/vendor/twilio-voice-2.19.2.min.js";
      script.onload = () => window.Twilio?.Device
        ? resolve(window.Twilio) : reject(new Error("sdk"));
      script.onerror = () => reject(new Error("sdk"));
      document.head.appendChild(script);
    }).catch((e) => { directWeb.sdkPromise = null; throw e; });
  }
  return directWeb.sdkPromise;
}
function directWebStopRing() {
  if (directWeb.titleTimer) clearInterval(directWeb.titleTimer);
  directWeb.titleTimer = null;
  if (directWeb.savedTitle) {
    document.title = directWeb.savedTitle;
    directWeb.savedTitle = "";
  }
  if (directWeb.ringTimer) clearInterval(directWeb.ringTimer);
  directWeb.ringTimer = null;
  if (directWeb.audioCtx) {
    directWeb.audioCtx.close().catch(() => {});
    directWeb.audioCtx = null;
  }
}
function directWebStartRing(from) {
  directWebStopRing();
  directWeb.savedTitle = document.title;
  let flip = false;
  directWeb.titleTimer = setInterval(() => {
    flip = !flip;
    document.title = flip
      ? "📞 " + directWebText("directWebIncoming", { number: from })
      : directWeb.savedTitle;
  }, 1000);
  // Best-effort ring beep; browsers may keep audio suspended
  // until a user gesture — never request notification/mic here.
  const beep = () => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!directWeb.audioCtx) directWeb.audioCtx = new Ctx();
      const ctx = directWeb.audioCtx;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.04;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch { /* title flash still signals the call */ }
  };
  beep();
  directWeb.ringTimer = setInterval(beep, 2000);
  if (navigator.vibrate) navigator.vibrate([300, 200, 300]);
}
function directWebClearIncoming(statusKey) {
  directWeb.incomingCall = null;
  directWeb.incomingFrom = "";
  directWebStopRing();
  if (statusKey) directWebSetStatus(statusKey);
  directWebRender();
}
function directWebOnIncoming(call) {
  // Busy: already talking or already ringing — refuse safely.
  if (directWeb.call || directWeb.calling || directWeb.incomingCall) {
    try { call.reject(); } catch { /* already gone */ }
    return;
  }
  directWeb.incomingCall = call;
  directWeb.incomingFrom =
    String(call.parameters?.From ?? "").trim() || "Android app";
  directWebStartRing(directWeb.incomingFrom);
  directWebSetStatus("directWebIncoming",
    { number: directWeb.incomingFrom });
  directWebRender();
  call.on("cancel", () => {
    if (directWeb.incomingCall === call) {
      directWebClearIncoming("directWebMissed");
    }
  });
  call.on("disconnect", () => {
    if (directWeb.incomingCall === call) {
      directWebClearIncoming("directWebMissed");
    }
  });
  call.on("reject", () => {
    if (directWeb.incomingCall === call) {
      directWebClearIncoming("directWebMissed");
    }
  });
  call.on("error", () => {
    if (directWeb.incomingCall === call) {
      directWebClearIncoming("directWebError");
    }
  });
}
async function directWebAnswerIncoming() {
  const call = directWeb.incomingCall;
  if (!call || directWeb.call) return;
  try {
    // Microphone is requested only on Lee's Answer click.
    const stream = await navigator.mediaDevices.getUserMedia(
      { audio: true });
    for (const track of stream.getTracks()) track.stop();
  } catch (e) {
    const name = e?.name ?? "";
    try { call.reject(); } catch { /* already gone */ }
    directWebClearIncoming(
      name === "NotAllowedError" || name === "SecurityError"
        ? "directWebMicBlocked" : "directWebError");
    return;
  }
  directWeb.incomingCall = null;
  directWeb.incomingFrom = "";
  directWebStopRing();
  directWeb.call = call;
  directWeb.muted = false;
  let answered = false;
  call.on("accept", () => {
    answered = true;
    directWebSetStatus("directWebConnected");
    directWebStartTimer();
    directWebRender();
  });
  call.on("disconnect", () => directWebEndCall(
    answered ? "directWebEnded" : "directWebMissed"));
  call.on("error", (e) => {
    directWebEndCall(null);
    directWebSetErrorStatus(e);
  });
  try {
    call.accept();
  } catch {
    directWebEndCall("directWebError");
    return;
  }
  directWebRender();
}
function directWebRejectIncoming() {
  const call = directWeb.incomingCall;
  if (!call) return;
  try { call.reject(); } catch { /* already gone */ }
  directWebClearIncoming("directWebMissed");
}
function directWebErrorCodeOf(e) {
  const code = e?.code ?? e?.errorCode ?? "";
  if (/^[A-Za-z0-9_-]{1,32}$/.test(String(code))) return String(code);
  const name = e?.name ?? "";
  return /^[A-Za-z]{1,32}$/.test(String(name)) ? String(name) : "";
}
function directWebSetErrorStatus(e) {
  const code = directWebErrorCodeOf(e);
  directWeb.lastErrorCode = code;
  // Safe diagnostics only: Twilio error code/name, never token.
  console.error("[roamready] direct-web error", code || "unknown");
  if (code) directWebSetStatus("directWebErrorCode", { code });
  else directWebSetStatus("directWebError");
}
function directWebDeviceState() {
  return String(directWeb.device?.state ?? "").toLowerCase();
}
function ensureDirectWebDevice() {
  // Dedupe concurrent ensures (tab open + Refresh + Call click):
  // every caller waits for the SAME registration instead of a
  // second caller seeing "not ready" or re-registering.
  if (directWeb.ensurePromise) return directWeb.ensurePromise;
  directWeb.ensurePromise = (async () => {
    directWeb.registering = true;
    directWebRenderReceive();
    try {
      if (!directWeb.token ||
          directWeb.expiresAt - Date.now() < 120_000) {
        const r = await fetchDirectWebToken();
        if (!r.ok) throw new Error(r.code || "token");
      }
      const Twilio = await loadDirectWebSdk();
      if (!directWeb.device) {
        directWeb.device = new Twilio.Device(directWeb.token, {
          codecPreferences: ["opus", "pcmu"],
          logLevel: "error",
          tokenRefreshMs: 120_000,
        });
        directWeb.device.on("tokenWillExpire", async () => {
          const r = await fetchDirectWebToken();
          if (r.ok && directWeb.device &&
              directWeb.device.token !== directWeb.token) {
            directWeb.device.updateToken(directWeb.token);
          }
        });
        directWeb.device.on("registered", () => {
          directWeb.registered = true;
          directWebRenderReceive();
          // Left the subtab while registering: unregister now
          // that the SDK allows it (state Registered).
          if (!directWeb.panelActive && !directWeb.call &&
              !directWeb.incomingCall) {
            teardownDirectWebDevice(false);
          }
        });
        directWeb.device.on("unregistered", () => {
          directWeb.registered = false;
          directWebRenderReceive();
        });
        directWeb.device.on("error", (e) => {
          // A Device error does not always drop registration;
          // trust the SDK state instead of forcing offline.
          directWeb.registered =
            directWebDeviceState() === "registered";
          directWebRenderReceive();
          if (!directWeb.call && !directWeb.incomingCall) {
            directWebSetErrorStatus(e);
          } else {
            directWeb.lastErrorCode = directWebErrorCodeOf(e);
            console.error("[roamready] direct-web device error",
              directWeb.lastErrorCode || "unknown");
          }
        });
        // App -> web: Android calling hotline 8686 / own number
        // rings this browser; Answer/Reject in the banner.
        directWeb.device.on("incoming", directWebOnIncoming);
      } else if (directWeb.device.token !== directWeb.token) {
        directWeb.device.updateToken(directWeb.token);
      }
      // ROOT CAUSE of the 24/12 both-directions failure: the
      // Twilio SDK register() THROWS InvalidStateError unless
      // state is Unregistered. The tab-open registration made
      // the Device Registered, then Call app / Refresh called
      // register() again and broke the ready Device before
      // connect(). One shared Device: already Registered ->
      // use it as-is; Registering -> wait; only Unregistered
      // may register().
      const state = directWebDeviceState();
      if (state === "registered") {
        directWeb.registered = true;
        return true;
      }
      if (state === "registering") {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error("register_timeout")), 15_000);
          directWeb.device.once("registered", () => {
            clearTimeout(timer); resolve();
          });
          directWeb.device.once("unregistered", () => {
            clearTimeout(timer);
            reject(new Error("register_failed"));
          });
        });
        directWeb.registered = true;
        return true;
      }
      await directWeb.device.register();
      directWeb.registered = true;
      return true;
    } catch (e) {
      directWeb.registered =
        directWebDeviceState() === "registered";
      if (!directWeb.registered) directWebSetErrorStatus(e);
      return directWeb.registered;
    } finally {
      directWeb.registering = false;
      directWeb.ensurePromise = null;
      directWebRenderReceive();
    }
  })();
  return directWeb.ensurePromise;
}
function teardownDirectWebDevice(force) {
  directWeb.panelActive = false;
  if ((directWeb.call || directWeb.incomingCall) && !force) {
    return; // deferred until the call ends (see EndCall)
  }
  directWebStopRing();
  if (force) {
    try { directWeb.incomingCall?.reject(); } catch { /* gone */ }
    try { directWeb.call?.disconnect(); } catch { /* gone */ }
    directWeb.incomingCall = null;
    directWeb.call = null;
  }
  if (directWeb.device) {
    const device = directWeb.device;
    if (force) {
      try { device.destroy(); } catch { /* gone */ }
      directWeb.device = null;
    } else if (String(device.state ?? "").toLowerCase() ===
        "registered") {
      // SDK unregister() throws unless state is Registered;
      // while Registering, the registered handler tears down.
      device.unregister().catch(() => {});
    }
  }
  directWeb.registered = false;
  directWebRenderReceive();
}
function directWebEndCall(statusKey) {
  directWeb.call = null;
  directWeb.calling = false;
  directWeb.muted = false;
  directWebStopTimer();
  directWebStopRing();
  if (statusKey) directWebSetStatus(statusKey);
  directWebRender();
  if (!directWeb.panelActive) teardownDirectWebDevice(false);
}
function directWebWithTimeout(promise, ms, code) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const e = new Error(code);
      e.code = code;
      reject(e);
    }, ms);
  });
  return Promise.race([promise, timeout])
    .finally(() => clearTimeout(timer));
}
async function directWebCallApp() {
  if (directWeb.call || directWeb.incomingCall ||
      directWeb.calling) return; // double-click / busy guard
  const number = directWebInputNumber();
  if (!number) {
    directWebCheckStatus();
    return;
  }
  // Paint "Calling…" SYNCHRONOUSLY, before any await, disable
  // Call and enable Hang up: a click must never look dead.
  // (24/12: the click appeared to do nothing at all — see the
  // blur handler in initDirectWebPanel for the root cause.)
  const seq = ++directWeb.callSeq;
  const cancelled = () => seq !== directWeb.callSeq;
  directWeb.calling = true;
  directWebSetStatus("directWebCalling");
  directWebRender();
  try {
    // Fresh server preflight right before calling: toggle,
    // ownership/admin and credits may have changed.
    const check = await directWebPreflight();
    if (cancelled()) return;
    if (!check?.canCall) {
      directWeb.calling = false;
      if (check) directWebCheckStatus();
      else if (!$("direct-web-status")?.textContent) {
        directWebSetStatus("directWebError");
      }
      return;
    }
    directWebSetStatus("directWebCalling");
    // Ask for the microphone first so a blocked mic fails fast
    // with a clear message instead of a silent Twilio error.
    const stream = await navigator.mediaDevices.getUserMedia(
      { audio: true });
    for (const track of stream.getTracks()) track.stop();
    if (cancelled()) return;
    const ready = await directWebWithTimeout(
      ensureDirectWebDevice(), directWeb.callTimeoutMs,
      "ensure_timeout");
    if (cancelled()) return;
    if (!ready || !directWeb.device) {
      // ensure normally already showed the error code status;
      // never leave a bare "Calling…" behind.
      if ($("direct-web-status")?.textContent ===
          directWebText("directWebCalling")) {
        directWebSetStatus("directWebError");
      }
      return;
    }
    const connectPromise = directWeb.device.connect({
      params: { directTarget: "app", callerNumber: number },
    });
    // If setup times out or Lee hangs up while connect() is
    // still pending, kill the late call instead of ringing on.
    let setupDone = false;
    connectPromise.then((late) => {
      if (!setupDone && cancelled()) {
        try { late.disconnect(); } catch { /* gone */ }
      }
    }, () => {});
    let call;
    try {
      call = await directWebWithTimeout(
        connectPromise, directWeb.callTimeoutMs, "connect_timeout");
    } catch (e) {
      if (e?.code === "connect_timeout") {
        connectPromise.then((late) => {
          try { late.disconnect(); } catch { /* gone */ }
        }, () => {});
      }
      throw e;
    }
    setupDone = true;
    if (cancelled()) {
      try { call.disconnect(); } catch { /* gone */ }
      return;
    }
    directWeb.call = call;
    directWeb.calling = false;
    let answered = false;
    call.on("ringing", () => directWebSetStatus("directWebRinging"));
    call.on("accept", () => {
      answered = true;
      directWebSetStatus("directWebConnected");
      directWebStartTimer();
      directWebRender();
    });
    call.on("disconnect", () => directWebEndCall(
      answered ? "directWebEnded" : "directWebNoAnswer"));
    call.on("cancel", () => directWebEndCall("directWebNoAnswer"));
    call.on("reject", () => directWebEndCall("directWebNoAnswer"));
    call.on("error", (e) => {
      directWebEndCall(null);
      directWebSetErrorStatus(e);
    });
    directWebRender();
  } catch (e) {
    if (cancelled()) return;
    const name = e?.name ?? "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      directWebSetStatus("directWebMicBlocked");
    } else {
      directWebSetErrorStatus(e);
    }
  } finally {
    if (!cancelled()) {
      directWeb.calling = false;
      directWebRender();
    }
  }
}
function initDirectWebPanel() {
  const callBtn = $("direct-web-call");
  if (!callBtn) return;
  if (!directWeb.bound || directWeb.boundEl !== callBtn) {
    directWeb.bound = true;
    directWeb.boundEl = callBtn;
    callBtn.addEventListener("click", directWebCallApp);
    $("direct-web-refresh")?.addEventListener("click",
      () => loadDirectWebPanel(true));
    $("direct-web-enable")?.addEventListener("click", directWebEnable);
    const input = $("direct-web-number");
    input?.addEventListener("input", directWebSchedulePreflight);
    input?.addEventListener("blur", () => {
      if (directWeb.debounce) clearTimeout(directWeb.debounce);
      directWeb.debounce = null;
      // ROOT CAUSE of the 24/12 dead click: clicking Call app
      // blurs the number input FIRST; this handler started a
      // fresh preflight whose render disabled the Call button
      // between mousedown and mouseup, so the click event
      // never fired and nothing visibly happened. A completed
      // check for the same number needs no blur re-check —
      // Call app itself re-preflights before dialing.
      const number = directWebInputNumber();
      if (directWeb.checking || directWeb.calling ||
          (number && directWeb.check?.phoneNumber === number)) {
        return;
      }
      directWebPreflight();
    });
    $("direct-web-mute")?.addEventListener("click", () => {
      if (!directWeb.call) return;
      directWeb.muted = !directWeb.muted;
      directWeb.call.mute(directWeb.muted);
      directWebRender();
    });
    $("direct-web-hangup")?.addEventListener("click", () => {
      if (directWeb.call) {
        directWeb.call.disconnect();
      } else if (directWeb.calling) {
        // Cancel call setup: invalidate the in-flight attempt
        // so a late connect() is disconnected, never rings on.
        directWeb.callSeq += 1;
        directWeb.calling = false;
        directWebSetStatus("directWebEnded");
        directWebRender();
      }
    });
    $("direct-web-answer")?.addEventListener("click",
      directWebAnswerIncoming);
    $("direct-web-reject")?.addEventListener("click",
      directWebRejectIncoming);
  }
  directWeb.panelActive = true;
  loadDirectWebPanel(false);
}
function initOutboundCall() {
  const file = $("outbound-file");
  buildOutboundTimezoneOptions();
  renderOutboundUserToggle();
  initOutboundDocuments();
  const ruleUpload = $("outbound-rule-upload");
  if (ruleUpload && !ruleUpload.dataset.ready) {
    ruleUpload.dataset.ready = "1";
    ruleUpload.addEventListener("change", async () => {
      const chosen = ruleUpload.files?.[0];
      const status = $("outbound-rule-status");
      if (!chosen) return;
      if (!/\.md$/i.test(chosen.name)) {
        if (status) status.textContent = "Only .md files are allowed.";
        ruleUpload.value = "";
        return;
      }
      if (chosen.size > 100_000) {
        if (status) status.textContent = "Rule file is over 100 KB.";
        ruleUpload.value = "";
        return;
      }
      const text = await chosen.text();
      const data = await outboundApi("rules-upload",
        { name: chosen.name, text });
      ruleUpload.value = "";
      if (data?.ruleFiles) {
        renderOutboundRuleFiles(data.ruleFiles);
        if (status) status.textContent = `Uploaded ${chosen.name}.`;
      } else if (status) {
        status.textContent = "Upload failed.";
      }
    });
  }
  const toggleBtn = $("outbound-user-toggle");
  if (toggleBtn && !toggleBtn.dataset.ready) {
    toggleBtn.dataset.ready = "1";
    toggleBtn.addEventListener("click", toggleOutboundForUsers);
  }
  const fromSel = $("outbound-from");
  if (fromSel && !fromSel.dataset.ready) {
    fromSel.dataset.ready = "1";
    fromSel.addEventListener("change", () => {
      outboundFromSelected = fromSel.value;
    });
  }
  const voiceSel = $("outbound-voice");
  const voicePreview = $("outbound-voice-preview");
  if (voicePreview && !voicePreview.dataset.ready) {
    voicePreview.dataset.ready = "1";
    const play = () => {
      const src = voiceSel && VOICE_PREVIEWS[voiceSel.value];
      if (!src) return;
      if (voicePreviewAudio) {
        voicePreviewAudio.pause(); voicePreviewAudio.currentTime = 0;
      }
      voicePreviewAudio = new Audio(src);
      voicePreviewAudio.play().catch(() => {});
    };
    voicePreview.addEventListener("click", play);
    if (voiceSel) voiceSel.addEventListener("change", play);
  }
  if (!file || file.dataset.ready) return;
  file.dataset.ready = "1";
  for (const btn of document.querySelectorAll("[data-outbound-subtab]")) {
    btn.addEventListener("click", () =>
      selectOutboundSubTab(btn.dataset.outboundSubtab, false));
    btn.addEventListener("keydown", (e) => {
      const idx = OUTBOUND_SUBTABS.indexOf(btn.dataset.outboundSubtab);
      let next = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        next = OUTBOUND_SUBTABS[(idx + 1) % OUTBOUND_SUBTABS.length];
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        next = OUTBOUND_SUBTABS[
          (idx - 1 + OUTBOUND_SUBTABS.length) % OUTBOUND_SUBTABS.length];
      } else if (e.key === "Home") next = OUTBOUND_SUBTABS[0];
      else if (e.key === "End") {
        next = OUTBOUND_SUBTABS[OUTBOUND_SUBTABS.length - 1];
      }
      if (next) { e.preventDefault(); selectOutboundSubTab(next, true); }
    });
  }
  for (const btn of document.querySelectorAll(
    "[data-outbound-setup-subtab]")) {
    btn.addEventListener("click", () =>
      selectOutboundSetupSubTab(btn.dataset.outboundSetupSubtab, false));
    btn.addEventListener("keydown", (e) => {
      const idx = OUTBOUND_SETUP_SUBTABS.indexOf(
        btn.dataset.outboundSetupSubtab);
      let next = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        next = OUTBOUND_SETUP_SUBTABS[(idx + 1) % OUTBOUND_SETUP_SUBTABS.length];
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        next = OUTBOUND_SETUP_SUBTABS[
          (idx - 1 + OUTBOUND_SETUP_SUBTABS.length) %
            OUTBOUND_SETUP_SUBTABS.length];
      } else if (e.key === "Home") next = OUTBOUND_SETUP_SUBTABS[0];
      else if (e.key === "End") {
        next = OUTBOUND_SETUP_SUBTABS[OUTBOUND_SETUP_SUBTABS.length - 1];
      }
      if (next) { e.preventDefault(); selectOutboundSetupSubTab(next, true); }
    });
  }
  selectOutboundSubTab(outboundSubTab, false);
  selectOutboundSetupSubTab(outboundSetupSubTab, false);
  file.addEventListener("change", async () => {
    const chosen = file.files?.[0];
    outboundPreview = null;
    renderOutboundPreview();
    if (!chosen) return;
    if (chosen.size > 512 * 1024) {
      outboundSetStatus(t("outboundFileTooLarge"), () => t("outboundFileTooLarge"));
      return;
    }
    outboundFileName = chosen.name;
    outboundCsvText = await chosen.text();
    if (!$("outbound-name").value) {
      $("outbound-name").value = chosen.name.replace(/\.csv$/i, "").slice(0, 120);
    }
    outboundSetStatus(outboundText("outboundLoadedFile", { name: chosen.name }), () => outboundText("outboundLoadedFile", { name: chosen.name }));
  });
  $("outbound-sample").addEventListener("click", outboundDownloadSample);
  $("outbound-refresh").addEventListener("click", () => { loadOutboundFromOptions(true); loadOutboundState(false); });
  const outboundConsentBox = $("outbound-consent");
  if (outboundConsentBox) {
    outboundConsentBox.checked = storageGet("localStorage", "roamready-outbound-consent") === "1";
    outboundConsentBox.addEventListener("change", () => {
      storageSet("localStorage", "roamready-outbound-consent", outboundConsentBox.checked ? "1" : "0");
      renderOutboundState();
    });
  }
  $("outbound-preview-btn").addEventListener("click", async () => {
    if (!outboundCsvText) { outboundSetStatus(t("outboundChooseCsv"), () => t("outboundChooseCsv")); return; }
    const data = await outboundApi("preview", { csvText: outboundCsvText });
    if (!data) return;
    outboundPreview = data.preview;
    if (data.defaultFrom) { outboundState.defaultFrom = data.defaultFrom; renderOutboundFromOptions(); }
    renderOutboundPreview();
    outboundSetStatus(t("outboundPreviewReady"), () => t("outboundPreviewReady"));
  });
  $("outbound-cancel-edit")?.addEventListener("click", () => {
    outboundEditingCampaignId = "";
    outboundCsvText = ""; outboundFileName = ""; outboundPreview = null;
    renderOutboundCurrentFile(null);
    renderOutboundPreview();
    outboundSetStatus("", () => "");
    selectOutboundSubTab("campaigns", false);
  });
  $("outbound-save").addEventListener("click", async () => {
    if (outboundEditingCampaignId) {
      const data = await outboundApi("update", {
        campaignId: outboundEditingCampaignId,
        csvText: outboundPreview ? outboundCsvText : "",
        fileName: outboundFileName,
        name: $("outbound-name").value,
        fromNumber: outboundFromValue(),
        purpose: $("outbound-purpose").value,
        defaultTimezone: $("outbound-timezone").value,
        voice: $("outbound-voice")?.value || "",
        language: "en-US",
        agentName: $("outbound-agent-name")?.value || "",
        greeting: $("outbound-greeting")?.value || "",
        concurrency: Number($("outbound-concurrency").value),
        delayMinSeconds: Number($("outbound-delay-min").value),
        delayMaxSeconds: Number($("outbound-delay-max").value),
        dailyCallLimit: Number($("outbound-daily-limit").value),
        maxAttempts: Number($("outbound-attempts").value),
        windowStart: $("outbound-window-start").value,
        windowEnd: $("outbound-window-end").value,
      });
      if (!data) return;
      outboundEditingCampaignId = "";
      outboundCsvText = ""; outboundFileName = ""; outboundPreview = null;
      renderOutboundPreview();
      outboundSetStatus(t("outboundUpdated"), () => t("outboundUpdated"));
      selectOutboundSubTab("campaigns", false);
      return;
    }
    if (!outboundCsvText || !outboundPreview) {
      outboundSetStatus(t("outboundNeedCsv"), () => t("outboundNeedCsv"));
      $("outbound-file")?.focus();
      return;
    }
    const data = await outboundApi("create", {
      csvText: outboundCsvText,
      fileName: outboundFileName,
      name: $("outbound-name").value,
      fromNumber: outboundFromValue(),
      purpose: $("outbound-purpose").value,
      defaultTimezone: $("outbound-timezone").value,
      voice: $("outbound-voice")?.value || "",
      language: "en-US",
        agentName: $("outbound-agent-name")?.value || "",
        greeting: $("outbound-greeting")?.value || "",
      concurrency: Number($("outbound-concurrency").value),
        delayMinSeconds: Number($("outbound-delay-min").value),
        delayMaxSeconds: Number($("outbound-delay-max").value),
        dailyCallLimit: Number($("outbound-daily-limit").value),
      maxAttempts: Number($("outbound-attempts").value),
      windowStart: $("outbound-window-start").value,
      windowEnd: $("outbound-window-end").value,
      documents: outboundStagedDocs.map((d) => ({
        name: d.name, text: d.text, addedAt: d.addedAt,
      })),
    });
    if (!data) return;
    outboundSelectedCampaignId = data.campaign?.id || outboundSelectedCampaignId;
    if (data.campaign?.id) {
      outboundStagedDocs = [];
      outboundDocsCampaignId = data.campaign.id;
    }
    renderOutboundState();
    outboundSetStatus(t("outboundSaved"), () => t("outboundSaved"));
    selectOutboundSubTab("campaigns", false);
  });
}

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
    const uf = (data.setup && data.setup.forwarding) || {};
    $("fwd-enabled").checked = Boolean(uf.enabled);
    $("fwd-number").value = uf.number || "";
    $("fwd-dtmf").checked = uf.onDtmfZero !== false;
    $("fwd-human").checked = uf.onHumanRequest !== false;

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
const OWNED_OWNER_TABS = ["admin", "user"];
let ownedOwnerTab = OWNED_OWNER_TABS.includes(
  storageGet("localStorage", "roamreadyOwnedOwnerTab"))
  ? storageGet("localStorage", "roamreadyOwnedOwnerTab") : "admin";
async function loadOwnedNumbers(force, statusMessage) {
  if (!force && ownedLoadedAt && Date.now() - ownedLoadedAt < 60_000) return;
  ownedLoadedAt = Date.now();
  const box = $("owned-results");
  if (!box) return;
  if (!statusMessage) $("owned-status").textContent = t("ownedLoading");
  box.replaceChildren();
  const { data } = await api("/api/phone-setup/numbers/owned", {
    method: "POST", token: userToken, body: {},
  });
  if (!data.ok) {
    $("owned-status").textContent = localizedError(data, "saveFailed");
    return;
  }
  $("owned-status").textContent = statusMessage ||
    (data.numbers.length ? "" : t("noOwnedNumbers"));
  ownedNumbersCache = data.numbers || [];
  updateKycButton();
  /* Restored owner sub-tab, unless that side has no numbers at all
     (e.g. a plain user whose numbers are all "user" side). */
  const ownedTabCounts = {
    admin: ownedNumbersCache.filter(
      (n) => (n.ownerType || "admin") === "admin").length,
    user: ownedNumbersCache.filter(
      (n) => (n.ownerType || "admin") === "user").length,
  };
  const effectiveOwnedTab = ownedTabCounts[ownedOwnerTab] > 0
    ? ownedOwnerTab
    : (ownedTabCounts.admin > 0 ? "admin" : "user");
  if (isAdminUser || ownedNumbersCache.some((n) => n.ownerType)) {
    const tabs = document.createElement("div");
    tabs.className = "owned-subtabs";
    tabs.setAttribute("role", "tablist");
    const mkTab = (type, label) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "owned-subtab";
      b.dataset.ownerTab = type;
      const count = ownedNumbersCache.filter(
        (n) => (n.ownerType || "admin") === type).length;
      b.textContent = label + " (" + count + ")";
      b.setAttribute("aria-selected",
        type === effectiveOwnedTab ? "true" : "false");
      b.addEventListener("click", () => {
        ownedOwnerTab = type;
        storageSet("localStorage", "roamreadyOwnedOwnerTab", type);
        tabs.querySelectorAll(".owned-subtab").forEach((x) =>
          x.setAttribute("aria-selected",
            x.dataset.ownerTab === type ? "true" : "false"));
        box.querySelectorAll(".number-row").forEach((r) => {
          r.hidden = r.dataset.ownerType !== type;
        });
      });
      return b;
    };
    tabs.append(mkTab("admin", t("ownedTabAdmin")),
      mkTab("user", t("ownedTabUser")));
    box.append(tabs);
  }
  renderSmsFromOptions();
  loadSmsInbox();
  for (const n of data.numbers) {
    const isSelected = Boolean(selectedInboundNumber) && n.phoneNumber === selectedInboundNumber;
    const row = document.createElement("div");
    row.className = "number-row" + (isSelected ? " number-row-selected" : "");
    row.dataset.ownerType = n.ownerType || "admin";
    const pick = document.createElement("label");
    pick.className = "inbound-pick";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "inbound-number";
    radio.checked = isSelected;
    radio.setAttribute("aria-label", t("selectInbound") + " " + n.phoneNumber);
    const pickText = document.createElement("span");
    pickText.textContent = isSelected ? t("receivingCalls") : t("selectInbound");
    // User-bought numbers never become the webapp hotline:
    // no select radio for them in admin view.
    if (isAdminUser && n.ownerType !== "user") pick.append(radio, pickText);
    else if (isAdminUser && n.ownerType === "user") {
      pickText.textContent = t("ownedUserHotlineNote") +
        (n.ownerEmail ? " (" + n.ownerEmail + ")" : "");
      pick.append(pickText);
    }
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
      if (n.paidThrough) {
        addDetail(t("paidThrough"), fmtDate(n.paidThrough) +
          " · " + paidThroughRemainingText(n));
      } else {
        const renewal = new Date(boughtMs);
        renewal.setMonth(renewal.getMonth() + 1);
        while (renewal.getTime() <= Date.now()) renewal.setMonth(renewal.getMonth() + 1);
        addDetail(t("ownedRenewal"), fmtDate(renewal.getTime()));
      }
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
    if (isAdminUser) {
      addDetail(t("autoRenewToggle"),
        n.autoRenew === false ? t("autoRenewOff").replace("{date}",
          n.renewalAnniversary ? fmtDate(n.renewalAnniversary)
            : Number.isFinite(boughtMs)
              ? fmtDate(new Date(boughtMs).setMonth(new Date(boughtMs).getMonth() + 1))
              : "")
          : t("autoRenewOn"));
      addDetail(n.ownerType === "user" ? t("ownedTabUser") : t("ownedTabAdmin"),
        n.ownerEmail || "—");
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
    const disclosure = document.createElement("details");
    disclosure.className = "owned-disclosure";
    const summary = document.createElement("summary");
    summary.className = "owned-summary";
    summary.setAttribute("aria-label", n.phoneNumber);
    const chevron = document.createElement("span");
    chevron.className = "owned-chevron";
    chevron.textContent = "▾";
    summary.append(num, meta, chevron);
    const body = document.createElement("div");
    body.className = "owned-body";
    disclosure.append(summary, body);
    row.append(disclosure);
    radio.addEventListener("change", async () => {
      if (!radio.checked || isSelected) return;
      // No window.confirm here (Lee 22/12/2026): the dialog never
      // appeared in his Chrome, so the selection silently never
      // saved. Clicking the radio is the explicit choice; save
      // immediately and show the result in the status line.
      radio.disabled = true;
      $("owned-status").textContent = t("saving") || "Saving…";
      let res;
      try {
        res = await api("/api/phone-setup/numbers/select", {
          method: "POST", token: userToken,
          body: { numberSid: n.sid, phoneNumber: n.phoneNumber, confirm: true },
        });
      } catch (err) {
        res = { data: { ok: false, error: String(err && err.message || err) } };
      }
      $("owned-status").textContent = res.data.ok
        ? t("receivingCalls") + ": " + res.data.phoneNumber + "."
        : localizedError(res.data, "saveFailed");
      if (res.data.ok) {
        selectedInboundNumber = res.data.phoneNumber;
        if (res.data.setup && lastPhoneData) {
          renderPhoneSetup({ ...lastPhoneData, setup: res.data.setup });
        }
      }
      // Keep the result message visible across the list reload
      // (it used to be wiped, hiding select errors — Lee 22/12/2026).
      loadOwnedNumbers(true, $("owned-status").textContent);
    });
    if (n.mine && !isAdminUser) {
      // Auto-renew toggle switch: ON charges credits monthly to
      // keep the number; OFF deletes it at the end of the paid
      // month (purchase anniversary) with no further charge.
      const wrap = document.createElement("div");
      wrap.className = "renew-toggle-wrap";
      const label = document.createElement("label");
      label.className = "switch";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = n.autoRenew !== false;
      input.setAttribute("role", "switch");
      input.setAttribute("aria-label",
        t("autoRenewToggle") + " " + n.phoneNumber);
      const track = document.createElement("span");
      track.className = "switch-track";
      label.append(input, track);
      const text = document.createElement("span");
      text.className = "renew-toggle-text";
      const title = document.createElement("strong");
      title.textContent = t("autoRenewToggle");
      const hint = document.createElement("small");
      const renderHint = () => {
        hint.textContent = input.checked
          ? t("autoRenewOnHint")
          : t("autoRenewOffHint").replace("{date}",
              n.renewalAnniversary ? fmtDate(n.renewalAnniversary) : "");
      };
      renderHint();
      text.append(title, hint);
      input.addEventListener("change", async () => {
        input.disabled = true;
        const res = await api("/api/phone-setup/numbers/renewal", {
          method: "POST", token: userToken,
          body: { phoneNumber: n.phoneNumber, autoRenew: input.checked },
        });
        input.disabled = false;
        if (res.data.ok) {
          n.autoRenew = input.checked;
          renderHint();
        } else {
          input.checked = !input.checked;
          renderHint();
          $("owned-status").textContent = localizedError(res.data, "saveFailed");
        }
      });
      wrap.append(label, text);
      body.append(pick, details, wrap);
    } else {
      body.append(pick, details);
    }
    if (n.mine || (isAdminUser && n.ownerType === "admin")) {
      const extWrap = document.createElement("div");
      extWrap.className = "term-wrap extend-wrap";
      const extSel = termSelectEl();
      const extBtn = document.createElement("button");
      extBtn.type = "button";
      extBtn.className = "ghost-btn";
      extBtn.textContent = t("extendNumber");
      const extTotal = document.createElement("span");
      extTotal.className = "fineprint term-total";
      const monthlyCredits = Number(n.monthlyCredits ?? n.renewalCredits ?? 0);
      const renderExt = () => {
        const months = Number(extSel.value) || 1;
        const base = Math.max(Number(n.paidThrough || 0), Date.now());
        const date = new Intl.DateTimeFormat(uiLang, { dateStyle: "medium" })
          .format(paidThroughDate(months, base));
        extTotal.textContent = termTotalText(monthlyCredits, months, date,
          isAdminUser && n.ownerType === "admin");
      };
      extSel.addEventListener("change", renderExt);
      renderExt();
      extBtn.addEventListener("click", async () => {
        const months = Number(extSel.value) || 1;
        const total = monthlyCredits * termChargedMonths(months);
        if (!window.confirm(t("extendConfirm")
          .replace("{number}", n.phoneNumber).replace("{months}", months)
          .replace("{total}", total.toLocaleString()))) return;
        extBtn.disabled = true;
        const res = await api("/api/phone-setup/numbers/extend", {
          method: "POST", token: userToken,
          body: { phoneNumber: n.phoneNumber, termMonths: months,
            idempotencyKey: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())) },
        });
        extBtn.disabled = false;
        if (res.data.ok) {
          $("owned-status").textContent = t("extendedOk").replace("{date}",
            new Intl.DateTimeFormat(uiLang, { dateStyle: "medium" })
              .format(res.data.paidThrough));
          loadOwnedNumbers(true);
        } else {
          $("owned-status").textContent = localizedError(res.data, "saveFailed");
        }
      });
      extWrap.append(extSel, extBtn, extTotal);
      body.append(extWrap);
    }
    if ((n.mine || (isAdminUser && n.ownerType === "admin")) &&
        !["+17473468686", "+19302006868"].includes(n.phoneNumber)) {
      // Direct app (Android): ON rings the owner's app instead of
      // the AI agent. Hotline/consult lines never get this toggle.
      const wrap = document.createElement("div");
      wrap.className = "renew-toggle-wrap direct-app-wrap";
      const label = document.createElement("label");
      label.className = "switch";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = n.directApp === true;
      input.setAttribute("role", "switch");
      input.setAttribute("aria-label",
        t("directAppToggle") + " " + n.phoneNumber);
      const track = document.createElement("span");
      track.className = "switch-track";
      label.append(input, track);
      const text = document.createElement("span");
      text.className = "renew-toggle-text";
      const title = document.createElement("strong");
      title.textContent = t("directAppToggle");
      const hint = document.createElement("small");
      const renderHint = () => {
        hint.textContent = input.checked
          ? t("directAppOnHint") : t("directAppOffHint");
      };
      renderHint();
      text.append(title, hint);
      input.addEventListener("change", async () => {
        input.disabled = true;
        const res = await api("/api/direct-call/settings", {
          method: "POST", token: userToken,
          body: { phoneNumber: n.phoneNumber, directApp: input.checked },
        });
        input.disabled = false;
        if (res.data.ok) {
          n.directApp = input.checked;
          renderHint();
        } else {
          input.checked = !input.checked;
          renderHint();
          $("owned-status").textContent = localizedError(res.data, "saveFailed");
        }
      });
      wrap.append(label, text);
      body.append(wrap);
    }
    if (n.mine || isAdminUser) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "ghost-btn danger-btn";
      delBtn.textContent = t("deleteNumber");
      delBtn.addEventListener("click", async () => {
        if (!window.confirm(
          t("confirmDeleteNumber").replace("{number}", n.phoneNumber))) return;
        delBtn.disabled = true;
        const res = await api("/api/phone-setup/numbers/delete", {
          method: "POST", token: userToken,
          body: { phoneNumber: n.phoneNumber, confirm: true },
        });
        if (res.data.ok) {
          if (selectedInboundNumber === n.phoneNumber) selectedInboundNumber = "";
          $("owned-status").textContent =
            t("numberDeleted").replace("{number}", n.phoneNumber);
          loadOwnedNumbers(true);
        } else {
          delBtn.disabled = false;
          $("owned-status").textContent = localizedError(res.data, "saveFailed");
        }
      });
      body.append(delBtn);
    }
    if ((isAdminUser || n.ownerType) &&
        row.dataset.ownerType !== effectiveOwnedTab) row.hidden = true;
    box.appendChild(row);
  }
}
$("owned-refresh").addEventListener("click", () => loadOwnedNumbers(true));

/* --- SMS: send form + inbox in Purchased numbers.
   Segment counting mirrors src/billing.ts countSmsSegments. --- */
let smsInboxCache = [];
let waInboxCache = [];
let messagesFilter = ["all", "sms", "whatsapp"].includes(
  storageGet("localStorage", "roamreadyMsgFilter"))
  ? storageGet("localStorage", "roamreadyMsgFilter") : "all";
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
let messagesPage = 1;
const MESSAGES_PER_PAGE = 10;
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
  const totalPages = Math.max(1, Math.ceil(list.length / MESSAGES_PER_PAGE));
  if (messagesPage > totalPages) messagesPage = totalPages;
  const pageItems = list.slice(
    (messagesPage - 1) * MESSAGES_PER_PAGE, messagesPage * MESSAGES_PER_PAGE);
  for (const m of pageItems) {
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
  if (totalPages > 1) {
    const nav = document.createElement("div");
    nav.className = "msg-pagination";
    const prev = document.createElement("button");
    prev.type = "button"; prev.className = "ghost-btn";
    prev.textContent = t("prevPage");
    prev.disabled = messagesPage <= 1;
    prev.addEventListener("click", () => { messagesPage--; renderUnifiedInbox(); });
    const info = document.createElement("span");
    info.className = "fineprint";
    info.textContent = (uiLang === "vi"
      ? "Trang " + messagesPage + "/" + totalPages + " · " + list.length + " tin nhắn"
      : "Page " + messagesPage + "/" + totalPages + " · " + list.length + " messages");
    const next = document.createElement("button");
    next.type = "button"; next.className = "ghost-btn";
    next.textContent = t("nextPage");
    next.disabled = messagesPage >= totalPages;
    next.addEventListener("click", () => { messagesPage++; renderUnifiedInbox(); });
    nav.append(prev, info, next);
    box.appendChild(nav);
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
let msgTab = MSG_TABS.includes(storageGet("localStorage", "roamreadyMsgTab"))
  ? storageGet("localStorage", "roamreadyMsgTab") : "inbox";
function selectMsgTab(name, focus) {
  if (!MSG_TABS.includes(name)) name = "inbox";
  msgTab = name;
  storageSet("localStorage", "roamreadyMsgTab", name);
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
selectMsgTab(msgTab, false);
for (const chip of document.querySelectorAll("[data-msg-filter]")) {
  chip.classList.toggle("active", chip.dataset.msgFilter === messagesFilter);
  chip.addEventListener("click", () => {
    messagesFilter = chip.dataset.msgFilter;
    storageSet("localStorage", "roamreadyMsgFilter", messagesFilter);
    messagesPage = 1;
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
/* Export WhatsApp customer contacts (name + number + country) as
   CSV. Server dedupes by number and scopes to the account (admin:
   every sender); country name is localised here from the ISO code. */
$("wa-export-contacts").addEventListener("click", async () => {
  const btn = $("wa-export-contacts");
  const status = $("wa-export-status");
  btn.disabled = true;
  try {
    const { data } = await api("/api/phone-setup/whatsapp/contacts", {
      method: "POST", token: userToken, body: {},
    });
    if (!data.ok) {
      status.textContent = localizedError(data, "saveFailed");
      return;
    }
    const contacts = Array.isArray(data.contacts) ? data.contacts : [];
    if (!contacts.length) {
      status.textContent = t("waExportEmpty");
      return;
    }
    let regionNames = null;
    try {
      regionNames = new Intl.DisplayNames([uiLang], { type: "region" });
    } catch { /* ISO code alone still exports */ }
    const csvCell = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const isoDate = (at) => at ? new Date(at).toISOString() : "";
    const rows = [[
      "name", "phone", "country", "country_code", "calling_code",
      "first_message_at", "last_message_at", "message_count",
      "messaged_line",
    ]];
    for (const c of contacts) {
      rows.push([
        c.name || "", c.phone || "",
        (c.country && regionNames && regionNames.of(c.country)) || c.country || "",
        c.country || "", c.callingCode ? "+" + c.callingCode : "",
        isoDate(c.firstAt), isoDate(c.lastAt),
        c.messageCount ?? 1, (c.lines || []).join(" "),
      ]);
    }
    const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "roamready-whatsapp-contacts-" +
      new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    status.textContent = t("waExportDone")
      .replace("{count}", contacts.length.toLocaleString());
  } finally {
    btn.disabled = false;
  }
});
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
function termSelectEl() {
  const sel = document.createElement("select");
  sel.className = "term-select";
  sel.setAttribute("aria-label", t("termLabel"));
  for (const m of [1, 3, 6, 12]) {
    const o = document.createElement("option");
    o.value = String(m);
    o.textContent = m === 12 ? t("termYearOption")
      : t("termMonthsOption").replace("{n}", m);
    sel.appendChild(o);
  }
  return sel;
}
function termChargedMonths(months) { return months === 12 ? 10 : months; }
function termTotalText(monthly, months, date, isAdmin) {
  const m = Number(monthly) || 0;
  const list = m * months;
  const total = m * termChargedMonths(months);
  const saved = list - total;
  if (months === 12) {
    if (isAdmin && !m) return t("termTotalAdmin").replace("{months}", months)
      .replace("{date}", date) + " · " + t("termYearDiscountNote");
    return t(isAdmin ? "termTotalAdminYear" : "termTotalYear")
      .replace("{monthly}", m.toLocaleString())
      .replace("{list}", list.toLocaleString())
      .replace("{total}", total.toLocaleString())
      .replace("{saved}", saved.toLocaleString())
      .replace("{date}", date);
  }
  if (isAdmin) return t("termTotalAdmin").replace("{months}", months).replace("{date}", date);
  if (!m) return "";
  return t("termTotal").replace("{monthly}", m.toLocaleString())
    .replace("{months}", months).replace("{total}", total.toLocaleString())
    .replace("{date}", date);
}
function paidThroughRemainingText(n) {
  let r = n.paidThroughRemaining;
  if (!r || typeof r !== "object") {
    const until = Number(n.paidThrough || 0);
    const now = Date.now();
    if (!until || until <= now) r = { expired: true, months: 0, days: 0 };
    else {
      let months = 0;
      while (months < 120 && paidThroughDate(months + 1, now) <= until) months += 1;
      const days = Math.max(0, Math.ceil(
        (until - paidThroughDate(months, now)) / 86400000));
      r = { expired: false, months, days };
    }
  }
  if (r.expired) return t("paidThroughExpired");
  const months = Math.max(0, Math.floor(Number(r.months) || 0));
  const days = Math.max(0, Math.floor(Number(r.days) || 0));
  if (months > 0 && days > 0) return t("monthsDaysRemaining")
    .replace("{months}", months).replace("{days}", days);
  if (months > 0) return t("monthsRemaining").replace("{n}", months);
  return t("daysRemaining").replace("{n}", Math.max(1, days));
}
function paidThroughDate(months, fromMs) {
  const d = new Date(fromMs || Date.now());
  const day = d.getUTCDate();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1,
    d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return target.getTime();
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
    const termWrap = document.createElement("label");
    termWrap.className = "term-wrap";
    const termLabel = document.createElement("span");
    termLabel.textContent = t("termLabel");
    const termSel = termSelectEl();
    const termTotal = document.createElement("span");
    termTotal.className = "fineprint term-total";
    const renderTermTotal = () => {
      const months = Number(termSel.value) || 1;
      const date = new Intl.DateTimeFormat(uiLang, { dateStyle: "medium" })
        .format(paidThroughDate(months));
      termTotal.textContent = termTotalText(
        Number(n.creditsPrice) || 0, months, date, isAdminUser);
    };
    termSel.addEventListener("change", renderTermTotal);
    renderTermTotal();
    termWrap.append(termLabel, termSel, termTotal);
    // Terms acceptance note with a real /terms link (opens in a new
    // tab so the buy confirmation state is not lost).
    const termsNote = document.createElement("span");
    termsNote.className = "fineprint buy-terms-note";
    const [termsBefore, termsAfter] = t("buyTermsNote").split("{terms}");
    const termsLink = document.createElement("a");
    termsLink.href = "/terms";
    termsLink.target = "_blank";
    termsLink.rel = "noopener";
    termsLink.textContent = t("buyTermsLink");
    termsNote.append(termsBefore || "", termsLink, termsAfter || "");
    confirmBox.append(confirmText, termWrap, termsNote, confirmBtn, cancelBtn);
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
          body: { phoneNumber: n.phoneNumber, confirm: true, expectedMonthlyPrice: monthlyPrice, termMonths: Number(termSel.value) || 1 },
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
        if (!res.data.ok && res.data.error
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
  if (!isAdminUser && phoneSection === "forwarding") {
    const { data } = await api("/api/phone-setup/forwarding", {
      method: "POST",
      token: userToken,
      body: { forwarding: {
        enabled: $("fwd-enabled").checked,
        number: $("fwd-number").value,
        onDtmfZero: $("fwd-dtmf").checked,
        onHumanRequest: $("fwd-human").checked,
      } },
    });
    $("phone-save-status").textContent = data.ok
      ? t("saved") || "Saved."
      : localizedError(data, "saveFailed");
    if (data.ok) loadPhoneSetup();
    return;
  }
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
let tursoSyncedOnce = false;
/* Inline stroke icons for compact icon-only user actions; the action
   name stays available via title + aria-label in the UI language. */
function userActionIcon(paths) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "19"); svg.setAttribute("height", "19");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of paths) {
    let el;
    if (d.startsWith("circle ")) {
      const [, cx, cy, r] = d.split(" ");
      el = document.createElementNS(ns, "circle");
      el.setAttribute("cx", cx); el.setAttribute("cy", cy);
      el.setAttribute("r", r);
    } else {
      el = document.createElementNS(ns, "path");
      el.setAttribute("d", d);
    }
    svg.append(el);
  }
  return svg;
}
const USER_ICONS = {
  topUp: ["circle 12 12 9", "M12 8v8", "M8 12h8"],
  reset: ["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5"],
  disable: ["circle 12 12 9", "m5.64 5.64 12.72 12.72"],
  enable: ["circle 12 12 9", "m8.5 12.2 2.4 2.4 4.6-5"],
  admin: ["M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6z",
    "m9 11.8 2.2 2.2 4-4.2"],
  phone: ["M5 4h4l1.5 4.5L8 10a12 12 0 0 0 6 6l1.5-2.5L20 15v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"],
  prev: ["m14.5 5.5-6.5 6.5 6.5 6.5"],
  next: ["m9.5 5.5 6.5 6.5-6.5 6.5"],
};
function makeUserIconButton(extraClass, icon, label) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ghost-btn icon-btn" + (extraClass ? " " + extraClass : "");
  b.appendChild(userActionIcon(icon));
  b.title = label;
  b.setAttribute("aria-label", label);
  return b;
}
async function loadUsersTab(force) {
  if (!isAdminUser) return;
  if (!tursoSyncedOnce) {
    tursoSyncedOnce = true;
    api("/api/admin/turso-sync", { method: "POST", token: userToken, body: {} })
      .then(({ data }) => {
        if (data?.ok && data.counts) {
          $("transfer-status").textContent = "Turso sync: " +
            Object.entries(data.counts).map(([k, v]) => k + " " + v).join(" · ");
        }
      }).catch(() => {});
  }
  const key = usersQuery + "|" + usersPage + "|" + usersSubTab;
  if (!force && usersLoadedKey === key) return;
  usersLoadedKey = key;
  $("users-status").textContent = t("usersLoading");
  const params = new URLSearchParams({
    q: usersQuery, page: String(usersPage), pageSize: "10",
  });
  if (usersSubTab === "kyc") params.set("kyc", "1");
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
    : t(usersSubTab === "kyc" ? "kycEmpty" : "usersEmpty");
  for (const user of data.users) {
    const row = document.createElement("div");
    row.className = "number-row user-row";
    const main = document.createElement("span");
    main.className = "doc-main";
    const title = document.createElement("span");
    title.className = "doc-title user-title-row";
    const nameEl = document.createElement("span");
    nameEl.className = "user-name";
    nameEl.textContent = user.name || user.email;
    title.appendChild(nameEl);
    const badge = (text, cls) => {
      const b = document.createElement("span");
      b.className = "user-badge" + (cls ? " " + cls : "");
      b.textContent = text;
      title.appendChild(b);
      return b;
    };
    badge(user.isAdmin ? t("roleAdmin") : t("roleUser"),
      user.isAdmin ? "is-admin" : "");
    badge(user.disabled ? t("statusDisabled") : t("statusActive"),
      user.disabled ? "is-disabled" : "is-active");
    if (user.verification && user.verification.status === "approved") {
      const kycBadge = badge("✓ " + t("kycVerifiedAt"), "is-kyc");
      if (user.verification.verifiedAt) {
        kycBadge.title = t("kycVerifiedAt") + ": " +
          new Date(user.verification.verifiedAt).toLocaleDateString();
      }
    }
    const meta = document.createElement("span");
    meta.className = "doc-meta";
    meta.textContent = user.email + " · " +
      Number(user.balance ?? 0).toLocaleString() + " credits · " +
      t("lastLogin") + ": " +
      new Date(user.lastLoginAt).toLocaleString() + " · " +
      t("loginCount").replace("{n}", user.loginCount ?? 1);
    main.append(title, meta);
    const btn = makeUserIconButton("",
      user.isAdmin ? USER_ICONS.admin
        : user.disabled ? USER_ICONS.enable : USER_ICONS.disable,
      user.isAdmin ? t("roleAdmin")
        : user.disabled ? t("enableUser") : t("disableUser"));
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
    const numbersWrap = document.createElement("span");
    numbersWrap.className = "user-numbers-toggle";
    const renderNumbersToggle = () => {
      const on = user.numbersEnabled !== false;
      const stateText = user.isAdmin
        ? t("usePurchasedNumbersAdmin")
        : t(on ? "usePurchasedNumbersOn" : "usePurchasedNumbersOff");
      numbersToggle.setAttribute("aria-checked", on ? "true" : "false");
      numbersToggle.setAttribute("aria-label",
        t("usePurchasedNumbers") + " — " + (user.email || "") +
        ": " + stateText);
      numbersToggle.title = t("usePurchasedNumbers") + ": " + stateText;
      numbersWrap.title = numbersToggle.title;
    };
    const numbersToggle = document.createElement("button");
    numbersToggle.type = "button";
    numbersToggle.className = "toggle-switch user-numbers-switch";
    numbersToggle.setAttribute("role", "switch");
    const numbersKnob = document.createElement("span");
    numbersKnob.className = "toggle-knob";
    numbersToggle.appendChild(numbersKnob);
    numbersToggle.disabled = Boolean(user.isAdmin);
    renderNumbersToggle();
    numbersToggle.addEventListener("click", async () => {
      const previous = user.numbersEnabled !== false;
      const next = !previous;
      user.numbersEnabled = next;
      numbersToggle.disabled = true;
      renderNumbersToggle();
      const { status, data } = await api("/api/admin/users/numbers-toggle", {
        method: "POST", token: userToken,
        body: { sub: user.sub, enabled: next },
      }).catch(() => ({ status: 0, data: null }));
      if (status === 200 && data?.ok) {
        user.numbersEnabled = data.numbersEnabled !== false;
        renderNumbersToggle();
        $("users-status").textContent = t("usePurchasedNumbersSaved");
      } else {
        user.numbersEnabled = previous;
        renderNumbersToggle();
        $("users-status").textContent =
          (data && data.error) || t("usePurchasedNumbersFailed");
      }
      numbersToggle.disabled = Boolean(user.isAdmin);
    });
    const numbersIcon = document.createElement("span");
    numbersIcon.className = "user-numbers-icon";
    numbersIcon.setAttribute("aria-hidden", "true");
    numbersIcon.appendChild(userActionIcon(USER_ICONS.phone));
    numbersWrap.append(numbersIcon, numbersToggle);
    actions.appendChild(numbersWrap);
    const topUpBtn = makeUserIconButton("", USER_ICONS.topUp,
      t("topUpUserBtn"));
    topUpBtn.addEventListener("click", () => openTopUpUserPopup(user, topUpBtn));
    actions.appendChild(topUpBtn);
    if (!user.isAdmin) {
      const resetBtn = makeUserIconButton("danger-btn", USER_ICONS.reset,
        t("resetCreditsBtn"));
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
    const mk = (label, page, disabled, current, icon) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ghost-btn page-btn" + (current ? " current" : "") +
        (icon ? " icon-btn" : "");
      if (icon) {
        b.appendChild(userActionIcon(icon));
        b.title = label;
        b.setAttribute("aria-label", label);
      } else {
        b.textContent = label;
      }
      b.disabled = disabled;
      b.addEventListener("click", () => { usersPage = page; loadUsersTab(); });
      return b;
    };
    pager.appendChild(mk(t("prevPage"), usersPage - 1, usersPage <= 1, false,
      USER_ICONS.prev));
    for (let pg = 1; pg <= data.pages; pg++) {
      pager.appendChild(mk(String(pg), pg, false, pg === usersPage));
    }
    pager.appendChild(mk(t("nextPage"), usersPage + 1, usersPage >= data.pages,
      false, USER_ICONS.next));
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
const USERS_SUBTABS = ["all", "kyc"];
let usersSubTab = USERS_SUBTABS.includes(
  storageGet("localStorage", "roamreadyUsersSubTab"))
  ? storageGet("localStorage", "roamreadyUsersSubTab") : "all";
function selectUsersSubTab(tab) {
  if (!USERS_SUBTABS.includes(tab)) tab = "all";
  usersSubTab = tab;
  storageSet("localStorage", "roamreadyUsersSubTab", tab);
  $("users-subtab-all").setAttribute("aria-selected", String(tab === "all"));
  $("users-subtab-kyc").setAttribute("aria-selected", String(tab === "kyc"));
}
selectUsersSubTab(usersSubTab);
for (const [id, tab] of [["users-subtab-all", "all"], ["users-subtab-kyc", "kyc"]]) {
  $(id).addEventListener("click", () => {
    selectUsersSubTab(tab);
    usersPage = 1;
    loadUsersTab(true);
  });
}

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
let resetPendingId = "";
let resetUserReturnFocus = null;
function openResetUserPopup(user, opener) {
  resetUserTarget = user;
  resetUserReturnFocus = opener || null;
  $("reset-user-body").textContent = t("resetCreditsBody")
    .replace("{email}", user.email)
    .replace("{balance}", Number(user.balance ?? 0).toLocaleString());
  $("reset-user-status").textContent = "";
  resetPendingId = "";
  $("reset-code-row").hidden = true;
  $("reset-code").value = "";
  $("reset-user-confirm").textContent = t("resetSendCode");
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
    if (!resetPendingId) {
      const { data } = await api("/api/admin/credits/reset/request-code", {
        method: "POST", token: userToken,
        body: { email: resetUserTarget.email },
      });
      if (!data.ok) {
        $("reset-user-status").textContent = data.error || t("saveFailed");
        return;
      }
      resetPendingId = data.pendingId;
      $("reset-code-row").hidden = false;
      $("reset-user-status").textContent = t("resetCodeSent")
        .replace("{email}", data.email || "");
      btn.textContent = t("resetCreditsConfirm");
      $("reset-code").focus();
      return;
    }
    const { data } = await api("/api/admin/credits/reset/confirm", {
      method: "POST", token: userToken,
      body: { pendingId: resetPendingId, code: $("reset-code").value.trim() },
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
    if (doc.content) {
      const view = document.createElement("button");
      view.type = "button";
      view.className = "ghost-btn doc-btn";
      view.textContent = "View";
      const pre = document.createElement("pre");
      pre.className = "doc-preview";
      pre.hidden = true;
      pre.textContent = String(doc.content).slice(0, 4000);
      view.addEventListener("click", () => { pre.hidden = !pre.hidden; });
      row.append(view, pre);
    }
    if (doc.sourceType === "url" && doc.sourceUrl) {
      const recrawl = document.createElement("button");
      recrawl.type = "button";
      recrawl.className = "ghost-btn doc-btn";
      recrawl.textContent = "Re-crawl";
      recrawl.addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
        const data = await chatPost("/docs/recrawl", { id: doc.id }, "doc-status", "added");
        if (data) renderChatKnowledge(data.knowledge);
      }));
      row.appendChild(recrawl);
    }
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
  const totalChars = (knowledge.docs || [])
    .reduce((sum, d) => sum + (Number(d.chars) || 0), 0);
  $("chat-knowledge-meta").textContent =
    t("tabChat") + " · " + t("version") + " " + (knowledge.version ?? "—") +
    " · " + ((knowledge.docs || []).length) + "/20 " + t("documents").toLowerCase() +
    " · " + totalChars.toLocaleString() + "/240,000 " + t("chars") +
    " · synced: homepage chat + WhatsApp 19302006868";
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
$("chat-doc-crawl").addEventListener("click", (e) => withBusy(e.currentTarget, async () => {
  const url = $("chat-doc-url").value.trim();
  if (!url) { setChatStatus("doc-status", "Paste a website URL first.", true); return; }
  const data = await chatPost("/docs/url", { url }, "doc-status", "added");
  if (data) { $("chat-doc-url").value = ""; }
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

/* --- Setting > Chat sub-tabs (Lee 23/12/2026): Tab 1 Setup is the
   existing main content; Tab 2 lists WhatsApp 6868 consult
   customers (left sidebar) with chat history (right pane). --- */
const CHAT_SUBTABS = ["setup", "whatsapp"];
let chatSubTab = CHAT_SUBTABS.includes(
  storageGet("localStorage", "roamreadyChatSubTab"))
  ? storageGet("localStorage", "roamreadyChatSubTab") : "setup";
let wa6868Customers = [];
let wa6868Selected = "";
let wa6868Turns = null;
/* Day-based lazy history: only today's turns render first; older
   chunks prepend on scroll-up (server chunked by VN day). */
let wa6868Start = 0;
let wa6868Total = 0;
let wa6868HasOlder = false;
let wa6868LoadingOlder = false;
let wa6868TodayStart = 0;
function selectChatSubtab(name) {
  if (!CHAT_SUBTABS.includes(name)) name = "setup";
  chatSubTab = name;
  storageSet("localStorage", "roamreadyChatSubTab", name);
  for (const tab of document.querySelectorAll("[data-chat-subtab]")) {
    tab.setAttribute("aria-selected",
      String(tab.dataset.chatSubtab === name));
  }
  for (const panel of document.querySelectorAll("[data-chat-panel]")) {
    panel.hidden = panel.dataset.chatPanel !== name;
  }
  if (name === "setup") loadChatKnowledge();
  if (name === "whatsapp") loadWa6868Customers();
}
for (const tab of document.querySelectorAll("[data-chat-subtab]")) {
  tab.addEventListener("click", () => selectChatSubtab(tab.dataset.chatSubtab));
}
for (const tab of document.querySelectorAll("[data-chat-subtab]")) {
  tab.setAttribute("aria-selected",
    String(tab.dataset.chatSubtab === chatSubTab));
}
for (const panel of document.querySelectorAll("[data-chat-panel]")) {
  panel.hidden = panel.dataset.chatPanel !== chatSubTab;
}
function wa6868Time(at) {
  if (!at) return "";
  return new Intl.DateTimeFormat(uiLang, {
    dateStyle: "short", timeStyle: "short",
  }).format(at);
}
async function loadWa6868Customers() {
  if (!isAdminUser) return;
  $("wa6868-status").textContent = t("wa6868Loading");
  try {
    const { status, data } = await api(
      "/api/admin/whatsapp-consult/customers", { token: userToken });
    if (status !== 200 || !data.ok) throw new Error("load failed");
    wa6868Customers = Array.isArray(data.customers) ? data.customers : [];
  } catch {
    wa6868Customers = [];
    $("wa6868-status").textContent = t("wa6868Failed");
    renderWa6868List();
    return;
  }
  renderWa6868List();
  if (wa6868Selected &&
      wa6868Customers.some((c) => c.phone === wa6868Selected)) {
    loadWa6868History(wa6868Selected);
  } else if (wa6868Customers.length) {
    loadWa6868History(wa6868Customers[0].phone);
  } else {
    wa6868Selected = "";
    wa6868Turns = null;
    wa6868Start = 0;
    wa6868Total = 0;
    wa6868HasOlder = false;
    renderWa6868History();
  }
}
function renderWa6868List() {
  const list = $("wa6868-list");
  if (!list) return;
  const q = ($("wa6868-search").value || "").trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  const shown = wa6868Customers.filter((c) => !q ||
    (c.name || "").toLowerCase().includes(q) ||
    (digits && c.phone.replace(/\D/g, "").includes(digits)));
  $("wa6868-status").textContent = wa6868Customers.length
    ? t("wa6868Total").replace("{n}", wa6868Customers.length) : "";
  list.replaceChildren();
  if (!shown.length) {
    const empty = document.createElement("p");
    empty.className = "wa6868-empty";
    empty.textContent = t(wa6868Customers.length
      ? "wa6868NoMatch" : "wa6868Empty");
    list.appendChild(empty);
    return;
  }
  for (const c of shown) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wa6868-customer";
    btn.setAttribute("aria-selected", String(c.phone === wa6868Selected));
    const top = document.createElement("span");
    top.className = "wa6868-customer-top";
    const name = document.createElement("span");
    name.className = "wa6868-customer-name";
    name.textContent = c.name || c.phone;
    const count = document.createElement("span");
    count.className = "wa6868-count";
    count.textContent = String(c.messageCount ?? 0);
    count.title = t("wa6868Messages").replace("{n}", c.messageCount ?? 0);
    top.append(name, count);
    const meta = document.createElement("span");
    meta.className = "wa6868-customer-meta";
    meta.textContent = (c.name ? c.phone + " · " : "") +
      wa6868Time(c.lastAt);
    const preview = document.createElement("span");
    preview.className = "wa6868-customer-preview";
    preview.textContent = c.lastPreview || "";
    btn.append(top, meta, preview);
    btn.addEventListener("click", () => loadWa6868History(c.phone));
    list.appendChild(btn);
  }
}
async function loadWa6868History(phone) {
  // Switching customer (or Refresh) resets to today-only view.
  wa6868Selected = phone;
  wa6868Turns = null;
  wa6868Start = 0;
  wa6868Total = 0;
  wa6868HasOlder = false;
  wa6868LoadingOlder = false;
  renderWa6868List();
  renderWa6868History();
  try {
    const { status, data } = await api(
      "/api/admin/whatsapp-consult/history?phone=" +
        encodeURIComponent(phone), { token: userToken });
    if (status !== 200 || !data.ok) throw new Error("load failed");
    if (wa6868Selected !== phone) return;
    wa6868Turns = Array.isArray(data.turns) ? data.turns : [];
    wa6868Start = Number(data.start) || 0;
    wa6868Total = Number(data.total) || wa6868Turns.length;
    wa6868HasOlder = data.hasOlder === true;
    wa6868TodayStart = Number(data.todayStart) || 0;
  } catch {
    if (wa6868Selected !== phone) return;
    wa6868Turns = [];
    wa6868Total = 0;
    wa6868HasOlder = false;
    $("wa6868-status").textContent = t("wa6868Failed");
  }
  renderWa6868History();
}
async function loadWa6868Older() {
  if (!wa6868Selected || !wa6868HasOlder || wa6868LoadingOlder ||
      wa6868Turns === null) return;
  const phone = wa6868Selected;
  const box = $("wa6868-history");
  wa6868LoadingOlder = true;
  try {
    const { status, data } = await api(
      "/api/admin/whatsapp-consult/history?phone=" +
        encodeURIComponent(phone) + "&before=" + wa6868Start,
      { token: userToken });
    if (status !== 200 || !data.ok) throw new Error("load failed");
    if (wa6868Selected !== phone) return;
    const older = Array.isArray(data.turns) ? data.turns : [];
    const prevHeight = box ? box.scrollHeight : 0;
    const prevTop = box ? box.scrollTop : 0;
    wa6868Turns = [...older, ...wa6868Turns];
    wa6868Start = Number(data.start) || 0;
    wa6868Total = Number(data.total) || wa6868Total;
    wa6868HasOlder = data.hasOlder === true;
    renderWa6868History(true);
    // Prepending must not jump: shift scroll by the added height.
    if (box) box.scrollTop = prevTop + (box.scrollHeight - prevHeight);
  } catch {
    if (wa6868Selected === phone) {
      $("wa6868-status").textContent = t("wa6868Failed");
    }
  } finally {
    wa6868LoadingOlder = false;
  }
}
function wa6868DayKey(at) {
  return at > 0 ? Math.floor((at + 7 * 3600_000) / 86400_000) : 0;
}
function wa6868DayLabel(at) {
  if (!at) return t("wa6868Earlier");
  const todayKey = wa6868DayKey(wa6868TodayStart || Date.now());
  const key = wa6868DayKey(at);
  if (key === todayKey) return t("wa6868Today");
  if (key === todayKey - 1) return t("wa6868Yesterday");
  return new Intl.DateTimeFormat(uiLang, {
    dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh",
  }).format(at);
}
function wa6868Clock(at) {
  return new Intl.DateTimeFormat(uiLang, {
    timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
  }).format(at);
}
function renderWa6868History(keepScroll) {
  const head = $("wa6868-history-head");
  const box = $("wa6868-history");
  if (!head || !box) return;
  const customer = wa6868Customers.find((c) => c.phone === wa6868Selected);
  head.textContent = customer
    ? (customer.name ? customer.name + " \u00b7 " : "") + customer.phone : "";
  box.replaceChildren();
  if (!wa6868Selected || wa6868Turns === null) {
    const empty = document.createElement("p");
    empty.className = "wa6868-empty";
    empty.textContent = t(wa6868Customers.length
      ? "wa6868Select" : "wa6868Empty");
    box.appendChild(empty);
    return;
  }
  if (!wa6868Total) {
    const empty = document.createElement("p");
    empty.className = "wa6868-empty";
    empty.textContent = t("wa6868NoHistory");
    box.appendChild(empty);
    return;
  }
  if (wa6868HasOlder) {
    const hint = document.createElement("button");
    hint.type = "button";
    hint.className = "wa6868-older";
    hint.textContent = t("wa6868ScrollOlder") + " \u00b7 " +
      t("wa6868LoadOlder");
    hint.addEventListener("click", loadWa6868Older);
    box.appendChild(hint);
  } else {
    const start = document.createElement("p");
    start.className = "wa6868-day";
    start.textContent = t("wa6868StartOfChat");
    box.appendChild(start);
  }
  if (!wa6868Turns.length) {
    const empty = document.createElement("p");
    empty.className = "wa6868-empty";
    empty.textContent = t("wa6868NoToday");
    box.appendChild(empty);
    return;
  }
  let lastDay = null;
  for (const turn of wa6868Turns) {
    const day = wa6868DayKey(turn.at);
    if (day !== lastDay) {
      lastDay = day;
      const sep = document.createElement("p");
      sep.className = "wa6868-day";
      sep.textContent = wa6868DayLabel(turn.at);
      box.appendChild(sep);
    }
    const bubble = document.createElement("div");
    bubble.className = "wa6868-bubble " +
      (turn.role === "assistant" ? "assistant" : "user");
    bubble.textContent = turn.content;
    if (turn.at) {
      const time = document.createElement("span");
      time.className = "wa6868-bubble-time";
      time.textContent = wa6868Clock(turn.at);
      bubble.appendChild(time);
    }
    box.appendChild(bubble);
  }
  if (!keepScroll) box.scrollTop = box.scrollHeight;
}
$("wa6868-search").addEventListener("input", renderWa6868List);
$("wa6868-refresh").addEventListener("click", loadWa6868Customers);
$("wa6868-history").addEventListener("scroll", (event) => {
  if (event.currentTarget.scrollTop < 60) loadWa6868Older();
});

/* --- Setting > Email: homepage popup chat email leads (admin only).
   Guests get 3 free messages, then leave an email to keep chatting;
   those emails (with their first questions) are listed here. --- */
let emailLeads = [];
let emailLeadsTotal = null;
let emailLeadsQuery = "";
let emailLeadsTimer = null;
async function loadEmailLeads() {
  if (!isAdminUser) return;
  $("email-leads-status").textContent = t("emailLeadsLoading");
  const params = new URLSearchParams({ q: emailLeadsQuery });
  const { status, data } = await api("/api/admin/chat-leads?" + params, { token: userToken });
  if (status !== 200 || !data.ok) {
    $("email-leads-list").replaceChildren();
    $("email-leads-status").textContent = localizedError(data, "saveFailed");
    emailLeads = [];
    emailLeadsTotal = null;
    return;
  }
  emailLeads = Array.isArray(data.leads) ? data.leads : [];
  emailLeadsTotal = data.total ?? emailLeads.length;
  renderEmailLeads();
}
/* Re-rendered from cache on language switch (no refetch), so Copy/
   Delete buttons and the status line follow the selected language. */
function renderEmailLeads() {
  if (emailLeadsTotal === null) return;
  const box = $("email-leads-list");
  box.replaceChildren();
  $("email-leads-status").textContent =
    t("emailLeadsTotal").replace("{n}", emailLeadsTotal);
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
    copy.setAttribute("aria-label", t("emailCopy") + " " + lead.email);
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(lead.email); } catch { /* clipboard blocked */ }
      $("email-leads-status").textContent = t("emailCopied") + " " + lead.email;
    });
    const del = document.createElement("button");
    del.type = "button";
    del.className = "ghost-btn doc-btn";
    del.textContent = t("emailDelete");
    del.setAttribute("aria-label", t("emailDelete") + " " + lead.email);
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


/* --- Setting > Email > Sender (Lee 22/12/2026): admin bulk email
   via Twilio Email from the verified roamready.cv domain. CSV is
   parsed client-side for preview; the Worker re-validates, dedupes
   by campaignId (exactly-once) and sends in chunks via the proxy. --- */
let senderCsvRecipients = [];
let senderCsvStats = { invalid: 0, duplicates: 0 };
let senderBusy = false;
let senderQuota = null;
let senderConfirming = false;
function senderValidEmail(raw) {
  const email = String(raw || "").trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : "";
}
function senderCleanName(raw) {
  return String(raw || "").replace(/[\r\n<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}
function senderSplitCsv(text) {
  const rows = []; let row = []; let field = ""; let quoted = false;
  const src = String(text || "").replace(/^﻿/, "");
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === "," || ch === ";" || ch === "\t") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}
function senderParseCsv(text) {
  const rows = senderSplitCsv(text);
  const found = []; let invalid = 0;
  if (!rows.length) return { recipients: [], invalid: 0, duplicates: 0 };
  const header = rows[0].map((c) => c.trim().toLowerCase());
  const emailCol = header.findIndex((h) =>
    ["email", "e-mail", "mail", "email address", "dia chi email", "địa chỉ email"].includes(h));
  const nameCol = header.findIndex((h) =>
    ["name", "full name", "fullname", "customer", "ten", "tên", "họ tên", "ho ten"].includes(h));
  for (let r = emailCol >= 0 ? 1 : 0; r < rows.length; r += 1) {
    const cells = rows[r];
    let email = ""; let name = "";
    if (emailCol >= 0) {
      email = senderValidEmail(cells[emailCol]);
      name = nameCol >= 0 ? senderCleanName(cells[nameCol]) : "";
    } else {
      for (const cell of cells) {
        const candidate = senderValidEmail(cell);
        if (candidate) { email = candidate; break; }
      }
      name = senderCleanName(cells.find((c) => c.trim() && !senderValidEmail(c)) || "");
    }
    if (!email) { invalid += 1; continue; }
    found.push({ email, name });
  }
  return { ...senderDedupe(found), invalid };
}
function senderParsePaste(text) {
  const found = []; let invalid = 0;
  for (const part of String(text || "").split(/[\n;]+/)) {
    const line = part.trim().replace(/,$/, "");
    if (!line) continue;
    const angle = line.match(/^(.*?)<([^>]+)>$/);
    const email = senderValidEmail(angle ? angle[2] : line.split(",")[0]);
    if (!email) { invalid += 1; continue; }
    found.push({
      email,
      name: senderCleanName(angle ? angle[1] : line.split(",").slice(1).join(",")),
    });
  }
  return { ...senderDedupe(found), invalid };
}
function senderDedupe(list) {
  const seen = new Map(); let duplicates = 0;
  for (const item of list) {
    const existing = seen.get(item.email);
    if (existing) {
      duplicates += 1;
      if (!existing.name) existing.name = item.name;
    } else seen.set(item.email, { ...item });
  }
  return { recipients: [...seen.values()], duplicates };
}
function senderRecipients() {
  const pasted = senderParsePaste($("sender-paste").value);
  const merged = senderDedupe([...senderCsvRecipients, ...pasted.recipients]);
  return {
    recipients: merged.recipients,
    invalid: senderCsvStats.invalid + pasted.invalid,
    duplicates: senderCsvStats.duplicates + pasted.duplicates + merged.duplicates,
  };
}
function renderSenderPreview() {
  const { recipients, invalid, duplicates } = senderRecipients();
  $("sender-counts").textContent = recipients.length || invalid || duplicates
    ? t("senderCounts").replace("{valid}", recipients.length)
        .replace("{invalid}", invalid).replace("{dup}", duplicates)
    : "";
  const box = $("sender-preview");
  box.replaceChildren();
  for (const rec of recipients.slice(0, 20)) {
    const card = document.createElement("div");
    card.className = "sender-card";
    const name = document.createElement("span");
    name.className = "sender-card-name";
    name.textContent = rec.name || rec.email;
    const email = document.createElement("span");
    email.className = "sender-card-email";
    email.textContent = rec.email;
    card.append(name, email);
    box.appendChild(card);
  }
  if (recipients.length > 20) {
    const more = document.createElement("p");
    more.className = "fineprint";
    more.textContent = "+" + (recipients.length - 20) + " …";
    box.appendChild(more);
  }
  return recipients;
}
const EMAIL_SUBTABS = ["leads", "sender", "reports"];
let emailSubTab = EMAIL_SUBTABS.includes(
  storageGet("localStorage", "roamreadyEmailSubTab"))
  ? storageGet("localStorage", "roamreadyEmailSubTab") : "leads";
function selectEmailSubtab(name) {
  if (!EMAIL_SUBTABS.includes(name)) name = "leads";
  emailSubTab = name;
  storageSet("localStorage", "roamreadyEmailSubTab", name);
  for (const tab of document.querySelectorAll("[data-email-subtab]")) {
    tab.setAttribute("aria-selected", String(tab.dataset.emailSubtab === name));
  }
  for (const panel of document.querySelectorAll("[data-email-panel]")) {
    panel.hidden = panel.dataset.emailPanel !== name;
  }
  if (name === "leads") loadEmailLeads();
  if (name === "reports") loadEmailReports();
  if (name === "sender") { loadSenderSettings(); refreshSenderActiveStates(); }
}
for (const tab of document.querySelectorAll("[data-email-subtab]")) {
  tab.addEventListener("click", () => selectEmailSubtab(tab.dataset.emailSubtab));
}
/* Restore the Email sub-page (Leads/Sender/Reports) on reload.
   selectSettingSection("email") re-runs this with the restored
   subtab so its data loads; here we only paint the right panel. */
for (const tab of document.querySelectorAll("[data-email-subtab]")) {
  tab.setAttribute("aria-selected", String(tab.dataset.emailSubtab === emailSubTab));
}
for (const panel of document.querySelectorAll("[data-email-panel]")) {
  panel.hidden = panel.dataset.emailPanel !== emailSubTab;
}
function refreshSenderActiveStates() {
  const auto = $("sender-auto");
  const autoLabel = auto.closest(".sender-auto");
  if (autoLabel) autoLabel.classList.toggle("is-active", auto.checked);
  auto.setAttribute("aria-checked", String(auto.checked));
  const schedule = $("sender-schedule");
  const scheduleCell = schedule.closest(".sender-cell");
  const scheduleSet = Boolean(schedule.value);
  if (scheduleCell) scheduleCell.classList.toggle("is-active", scheduleSet);
  schedule.classList.toggle("is-active", scheduleSet);
}
$("sender-auto").addEventListener("change", refreshSenderActiveStates);
$("sender-schedule").addEventListener("input", refreshSenderActiveStates);
$("sender-schedule").addEventListener("change", refreshSenderActiveStates);
refreshSenderActiveStates();
$("sender-csv-file").addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  $("sender-csv-name").textContent = file.name;
  const parsed = senderParseCsv(await file.text());
  senderCsvRecipients = parsed.recipients;
  senderCsvStats = { invalid: parsed.invalid, duplicates: parsed.duplicates };
  renderSenderPreview();
});
$("sender-paste").addEventListener("input", renderSenderPreview);
function senderCampaignId() {
  const rand = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()))
    .replace(/[^A-Za-z0-9_-]/g, "");
  return "sender-" + rand.slice(0, 40);
}
async function senderPost(payload) {
  return api("/api/admin/email-sender/send", {
    method: "POST", token: userToken, timeoutMs: 180000, body: payload,
  });
}
function senderSettingsPayload() {
  return {
    batchSize: Number($("sender-batch").value) || 50,
    delaySeconds: Number($("sender-delay").value) || 0,
    dailyLimit: Number($("sender-daily").value) || 100,
    hourlyLimit: 0,
  };
}
async function loadSenderSettings() {
  try {
    const { status, data } = await api("/api/admin/email-sender/settings",
      { token: userToken });
    if (status !== 200 || !data) return;
    if (data.settings) {
      $("sender-batch").value = data.settings.batchSize;
      $("sender-delay").value = data.settings.delaySeconds;
      $("sender-daily").value = data.settings.dailyLimit;
    }
    if (data.quota) renderSenderQuota(data.quota);
  } catch { /* defaults stay */ }
}
function renderSenderQuota(quota) {
  senderQuota = quota;
  $("sender-quota").textContent = t("senderQuota")
    .replace("{sent}", quota.sentToday)
    .replace("{limit}", quota.dailyLimit)
    .replace("{remaining}", quota.remaining);
}
/* Refresh quota only (never overwrites batch/delay/daily inputs the
   admin may have just edited) so the confirm dialog shows today's
   real remainder. Best effort: dialog falls back to the limit. */
async function refreshSenderQuota() {
  try {
    const { status, data } = await api("/api/admin/email-sender/settings",
      { token: userToken });
    if (status === 200 && data && data.quota) renderSenderQuota(data.quota);
  } catch { /* keep last known quota */ }
}
/* In-page send confirmation. The native confirm dialog is auto-
   dismissed by Chrome/automation, so bulk Send looked dead and the
   campaign never sent (22/12/2026). Resolves true only on the
   Confirm button; Esc, backdrop and Cancel resolve false. The
   campaignId is still minted after confirmation, exactly once. */
let senderConfirmState = null;
function fillSenderConfirm() {
  if (!senderConfirmState) return;
  const { recipientCount, cost } = senderConfirmState;
  const dailyLimit = Number($("sender-daily").value) || 100;
  $("sender-confirm-text").textContent = t("senderConfirm")
    .replace("{n}", recipientCount).replace("{cost}", cost);
  $("sender-confirm-quota").textContent = senderQuota
    ? t("senderConfirmQuota")
        .replace("{remaining}",
          Math.max(0, dailyLimit - (Number(senderQuota.sentToday) || 0)))
        .replace("{limit}", dailyLimit)
    : t("senderConfirmLimitOnly").replace("{limit}", dailyLimit);
  const auto = $("sender-auto").checked;
  const scheduleValue = $("sender-schedule").value;
  const scheduledAt = auto && scheduleValue
    ? Date.parse(scheduleValue) : 0;
  $("sender-confirm-auto").textContent = scheduledAt
    ? t("senderConfirmSchedule").replace("{when}",
        new Date(scheduledAt).toLocaleString())
    : t(auto ? "senderConfirmAutoOn" : "senderConfirmAutoOff");
}
function senderConfirmDialog(recipientCount, cost) {
  return new Promise((resolve) => {
    const box = $("sender-confirm");
    const confirmBtn = $("sender-confirm-send");
    const cancelBtn = $("sender-confirm-cancel");
    senderConfirmState = { recipientCount, cost };
    fillSenderConfirm();
    const previouslyFocused = document.activeElement;
    let settled = false;
    const close = (ok) => {
      if (settled) return;
      settled = true;
      senderConfirmState = null;
      box.hidden = true;
      document.removeEventListener("keydown", onKey, true);
      confirmBtn.removeEventListener("click", onConfirm);
      cancelBtn.removeEventListener("click", onCancel);
      box.removeEventListener("click", onBackdrop);
      if (!ok) {
        $("sender-send").disabled = false;
        $("sender-test").disabled = false;
        if (previouslyFocused && previouslyFocused.focus) {
          previouslyFocused.focus();
        }
      }
      resolve(ok);
    };
    const onConfirm = () => close(true);
    const onCancel = () => close(false);
    const onBackdrop = (e) => {
      if (e.target === box || e.target.classList.contains(
        "sender-confirm-backdrop")) close(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); close(false); }
    };
    confirmBtn.addEventListener("click", onConfirm);
    cancelBtn.addEventListener("click", onCancel);
    box.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKey, true);
    $("sender-send").disabled = true;
    $("sender-test").disabled = true;
    box.hidden = false;
    confirmBtn.focus();
  });
}
function senderBasePayload() {
  return {
    fromName: $("sender-from-name").value.trim() || "RoamReady",
    fromAddress: $("sender-from-address").value.trim().toLowerCase(),
    subject: $("sender-subject").value.trim(),
    bodyText: $("sender-body").value.trim(),
  };
}
function senderValidateBase(base) {
  if (!base.fromAddress.endsWith("@roamready.cv") || !senderValidEmail(base.fromAddress)) {
    $("sender-status").textContent = t("senderFromDomain");
    return false;
  }
  if (!base.subject || !base.bodyText) {
    $("sender-status").textContent = t("senderNeedSubjectBody");
    return false;
  }
  return true;
}
async function senderRun(testOnly) {
  if (senderBusy || senderConfirming) return;
  const base = senderBasePayload();
  if (!senderValidateBase(base)) return;
  let recipients;
  if (testOnly) {
    const email = senderValidEmail($("sender-test-address").value);
    if (!email) {
      $("sender-status").textContent = t("senderNoRecipients");
      return;
    }
    recipients = [{ email, name: "" }];
  } else {
    recipients = renderSenderPreview();
    if (!recipients.length) {
      $("sender-status").textContent = t("senderNoRecipients");
      return;
    }
    const cost = (recipients.length * 0.0013).toFixed(2);
    senderConfirming = true;
    try {
      await refreshSenderQuota();
      if (!await senderConfirmDialog(recipients.length, cost)) return;
    } finally {
      senderConfirming = false;
    }
  }
  senderBusy = true;
  $("sender-send").disabled = true;
  $("sender-test").disabled = true;
  $("sender-status").textContent = t("senderSending");
  try {
    let scheduledAt = 0;
    const autoContinue = $("sender-auto").checked;
    if (!testOnly && autoContinue && $("sender-schedule").value) {
      scheduledAt = Date.parse($("sender-schedule").value || "");
      if (!scheduledAt || scheduledAt <= Date.now()) {
        $("sender-status").textContent = t("senderNeedSchedule");
        return;
      }
    }
    const { status, data } = await senderPost({
      campaignId: senderCampaignId(), ...base, recipients, testOnly,
      autoContinue,
      settings: senderSettingsPayload(),
      ...(scheduledAt ? { scheduledAt } : {}),
    });
    const campaign = data && data.campaign;
    if (status === 200 && campaign && campaign.status === "scheduled") {
      $("sender-status").textContent = t("senderScheduled").replace(
        "{when}", new Date(campaign.scheduledAt).toLocaleString());
    } else if (status === 200 && campaign && campaign.sent > 0 && !campaign.failed) {
      $("sender-status").textContent = testOnly
        ? t("senderTestSent").replace("{email}", recipients[0].email)
        : t("senderSent").replace("{sent}", campaign.sent)
            .replace("{total}", campaign.count);
      if (campaign.suppressedSkipped) {
        $("sender-status").textContent += t("senderSuppressedSkipped")
          .replace("{n}", campaign.suppressedSkipped);
      }
    } else if (campaign && campaign.sent > 0) {
      $("sender-status").textContent = t("senderPartial")
        .replace("{sent}", campaign.sent).replace("{failed}", campaign.failed)
        .replace("{total}", campaign.count) +
        ((data && data.error) || campaign.lastError
          ? " " + ((data && data.error) || campaign.lastError) : "");
    } else {
      $("sender-status").textContent =
        (data && data.error) || (campaign && campaign.lastError) ||
        t("senderFailed");
    }
  } catch {
    $("sender-status").textContent = t("senderFailed");
  } finally {
    senderBusy = false;
    $("sender-send").disabled = false;
    $("sender-test").disabled = false;
  }
}
const REPORTS_PAGE_SIZE = 10;
let reportsAll = [];
let reportsPage = 1;
let reportsQuotaRemaining = null;
let reportsLoaded = false;
let reportsSuppressed = 0;
/* Star + All/Starred filter + search (Lee 23/12/2026), compact
   one-row toolbar. Filter persists across reload like other
   sub-tabs; search text does not. */
let reportsFilter = ["all", "starred"].includes(
  storageGet("localStorage", "roamreadyReportsFilter"))
  ? storageGet("localStorage", "roamreadyReportsFilter") : "all";
let reportsSearch = "";
const reportsStarBusy = new Set();
function reportsNormalize(text) {
  return String(text || "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
}
function filteredReports() {
  const q = reportsNormalize(reportsSearch.trim());
  return reportsAll.filter((r) => {
    if (reportsFilter === "starred" && !r.starred) return false;
    if (!q) return true;
    const statusKey = "status" + r.status.charAt(0).toUpperCase() +
      r.status.slice(1);
    const haystack = reportsNormalize([
      r.subject, r.fromName, r.fromAddress, r.status,
      t(statusKey) !== statusKey ? t(statusKey) : "",
      new Date(r.createdAt).toLocaleString(),
      new Date(r.createdAt).toISOString().slice(0, 10),
      r.scheduledAt ? new Date(r.scheduledAt).toLocaleString() : "",
    ].join(" "));
    return q.split(/\s+/).every((word) => haystack.includes(word));
  });
}
function renderReportsToolbar() {
  const starred = reportsAll.filter((r) => r.starred).length;
  for (const tab of document.querySelectorAll("[data-reports-filter]")) {
    const name = tab.dataset.reportsFilter;
    tab.textContent = t(name === "starred"
      ? "reportsFilterStarred" : "reportsFilterAll") +
      " (" + (name === "starred" ? starred : reportsAll.length) + ")";
    tab.setAttribute("aria-selected", String(reportsFilter === name));
  }
  const clear = $("reports-search-clear");
  if (clear) clear.hidden = !reportsSearch;
}
async function toggleReportStar(r) {
  if (reportsStarBusy.has(r.id)) return;
  reportsStarBusy.add(r.id);
  const next = !r.starred;
  r.starred = next;
  renderReportsPage();
  const btn = document.querySelector(
    "[data-star-id=\"" + CSS.escape(r.id) + "\"]");
  if (btn) btn.focus();
  try {
    const { status } = await api("/api/admin/email-sender/star", {
      method: "POST", token: userToken,
      body: { id: r.id, starred: next } });
    if (status !== 200) throw new Error("star failed");
  } catch {
    r.starred = !next;
    renderReportsPage();
  } finally {
    reportsStarBusy.delete(r.id);
  }
}
let emailContentReport = null;
let emailContentData = null;
let emailContentReturnFocus = null;
function renderReportsSummary() {
  if (!reportsLoaded) return;
  const sent = reportsAll.reduce((a, r) => a + (r.sent || 0), 0);
  const delivered = reportsAll.reduce((a, r) => a + (r.delivered || 0), 0);
  const opened = reportsAll.reduce((a, r) => a + (r.openedUnique || 0), 0);
  const rate = delivered ? Math.round((opened / delivered) * 1000) / 10 : 0;
  $("reports-summary").textContent = reportsAll.length
    ? t("reportsSummary").replace("{n}", reportsAll.length)
        .replace("{sent}", sent).replace("{delivered}", delivered)
        .replace("{rate}", rate).replace("{suppressed}", reportsSuppressed)
    : t("reportsEmpty");
}
function renderReportsPage() {
  const list = $("reports-list");
  const pager = $("reports-pagination");
  renderReportsToolbar();
  const filtered = filteredReports();
  const pages = Math.max(1, Math.ceil(filtered.length / REPORTS_PAGE_SIZE));
  reportsPage = Math.min(Math.max(1, reportsPage), pages);
  const start = (reportsPage - 1) * REPORTS_PAGE_SIZE;
  const reports = filtered.slice(start, start + REPORTS_PAGE_SIZE);
  list.textContent = "";
  if (!reports.length && reportsLoaded) {
    const empty = document.createElement("p");
    empty.className = "fineprint reports-empty";
    empty.textContent = t(reportsSearch.trim() ? "reportsSearchEmpty"
      : reportsFilter === "starred" ? "reportsStarredEmpty"
      : "reportsEmpty");
    list.appendChild(empty);
  }
  for (const r of reports) {
      const card = document.createElement("div");
      card.className = "report-card";
      const head = document.createElement("div");
      head.className = "report-head";
      const title = document.createElement("strong");
      title.textContent = (r.testOnly ? "[" + t("reportsTest") + "] " : "") +
        (r.subject || "—");
      const when = document.createElement("span");
      when.className = "report-when";
      when.textContent = new Date(r.createdAt).toLocaleString();
      const starBtn = document.createElement("button");
      starBtn.type = "button";
      starBtn.className = "report-star-btn" + (r.starred ? " is-starred" : "");
      starBtn.textContent = r.starred ? "★" : "☆";
      starBtn.dataset.starId = r.id;
      starBtn.setAttribute("aria-pressed", String(Boolean(r.starred)));
      starBtn.setAttribute("aria-label",
        t(r.starred ? "reportsUnstar" : "reportsStar"));
      starBtn.dataset.tooltip =
        t(r.starred ? "reportsUnstar" : "reportsStar");
      starBtn.addEventListener("click", () => toggleReportStar(r));
      head.append(starBtn, title, when);
      const line = document.createElement("div");
      line.className = "report-metrics";
      const meta = document.createElement("p");
      meta.className = "fineprint report-line";
      const statusKey = "status" + r.status.charAt(0).toUpperCase() +
        r.status.slice(1);
      meta.textContent = t("reportsStatus").replace("{status}",
          t(statusKey) !== statusKey ? t(statusKey) : r.status) +
        (r.scheduledAt ? " · " + new Date(r.scheduledAt).toLocaleString() : "") +
        (r.pendingCount ? " · " + t("reportsPendingCount")
          .replace("{n}", r.pendingCount) : "");
      card.append(head, line, meta);
      const REPORT_ICON_PATHS = {
        tomorrow: ["M3 5h18v16H3z", "M3 10h18", "M8 3v4", "M16 3v4",
          "M12 13v3l2 2"],
        now: ["M22 2 11 13", "M22 2 15 22l-4-9-9-4Z"],
        repeat: ["m17 2 4 4-4 4", "M3 11v-1a4 4 0 0 1 4-4h14",
          "m7 22-4-4 4-4", "M21 13v1a4 4 0 0 1-4 4H3"],
        repeatOff: ["m17 2 4 4-4 4", "M3 11v-1a4 4 0 0 1 4-4h14",
          "m7 22-4-4 4-4", "M21 13v1a4 4 0 0 1-4 4H3", "m4 4 16 16"],
        limit: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", "M12 7v5l3 2"],
        cancel: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18",
          "m9 9 6 6", "m15 9-6 6"],
        recipients: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
          "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
          "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
        sent: ["M22 2 11 13", "M22 2 15 22l-4-9-9-4Z"],
        delivered: ["M4 4h16v16H4z", "m4 7 8 6 8-6"],
        opened: ["M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7",
          "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6"],
        clicked: ["m9 9 5 12 1.8-5.2L21 14Z", "M7.2 2.2 8 5.1",
          "M5.1 8l-2.9-.8", "M14 4.1 12 6", "m6 12-1.9 2"],
        bounced: ["m9 14-5-5 5-5", "M4 9h10.5a5.5 5.5 0 0 1 0 11H11"],
        spam: ["M12 3 2 20h20Z", "M12 10v4", "M12 17h.01"],
        failed: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18",
          "m9 9 6 6", "m15 9-6 6"],
        pending: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", "M12 7v5l3 2"],
        mail: ["M3 6h18v12H3z", "m3 7 9 6 9-6", "m3 18 7-5", "m21 18-7-5"],
        unopened: ["M3 6h18v12H3z", "m3 7 9 6 9-6", "m4 4 16 16"],
      };
      const reportIcon = (name) => {
        const svg = document.createElementNS(
          "http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "20"); svg.setAttribute("height", "20");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "2");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        for (const d of REPORT_ICON_PATHS[name]) {
          const path = document.createElementNS(
            "http://www.w3.org/2000/svg", "path");
          path.setAttribute("d", d);
          svg.appendChild(path);
        }
        return svg;
      };
      const METRICS = [
        ["all", "recipients", "metricRecipients", r.recipients, ""],
        ["sent", "sent", "metricSent", r.sent, ""],
        ["delivered", "delivered", "metricDelivered", r.delivered, ""],
        ["opened", "opened", "metricOpened", r.openedUnique,
          " (" + r.openRate + "%)"],
        ["clicked", "clicked", "metricClicked", r.clickedUnique,
          " (" + r.clickRate + "%)"],
        ["unopened", "unopened", "metricUnopened", r.unopened || 0,
          " (" + (r.unopenedRate || 0) + "%)"],
        ["bounced", "bounced", "metricBounced", r.bounced, ""],
        ["spam", "spam", "metricSpam", r.spam, ""],
        ["failed", "failed", "metricFailed", r.failed, ""],
        ["pending", "pending", "metricPending", r.pendingCount, ""],
      ];
      for (const [status, icon, key, count, suffix] of METRICS) {
        const label = t(key) + ": " + count + suffix;
        const tip = label + " — " + t("metricTip" + key.slice(6));
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ghost-btn report-metric-btn";
        b.appendChild(reportIcon(icon));
        const num = document.createElement("span");
        num.textContent = count + suffix;
        b.appendChild(num);
        b.setAttribute("aria-label", tip);
        b.dataset.tooltip = tip;
        b.dataset.campaignId = r.id;
        b.dataset.metricStatus = status;
        const popupOpenForThis = reportsPopupReport &&
          reportsPopupReport.id === r.id &&
          reportsPopupStatus === status &&
          !$("reports-popup").hidden;
        b.setAttribute("aria-pressed", String(Boolean(popupOpenForThis)));
        if (popupOpenForThis) b.classList.add("is-active");
        b.addEventListener("click", () =>
          openReportsPopup(r, status, key, b));
        line.appendChild(b);
      }
      if (r.suppressedSkipped) {
        const sk = document.createElement("span");
        sk.className = "fineprint";
        sk.textContent = t("senderSuppressedSkipped")
          .replace("{n}", r.suppressedSkipped).trim();
        line.appendChild(sk);
      }
      const actions = document.createElement("div");
      actions.className = "report-actions";
      const mailBtn = document.createElement("button");
      mailBtn.type = "button";
      const contentOpenForThis = emailContentReport &&
        emailContentReport.id === r.id && !$("email-content-popup").hidden;
      mailBtn.className = "ghost-btn report-icon-btn report-content-btn" +
        (contentOpenForThis ? " is-active" : "");
      mailBtn.appendChild(reportIcon("mail"));
      mailBtn.dataset.campaignId = r.id;
      mailBtn.setAttribute("aria-label",
        t("reportsViewContent") + " — " + t("reportsViewContentTip"));
      mailBtn.dataset.tooltip =
        t("reportsViewContent") + " — " + t("reportsViewContentTip");
      mailBtn.setAttribute("aria-pressed", String(Boolean(contentOpenForThis)));
      mailBtn.addEventListener("click", () => openEmailContentPopup(r, mailBtn));
      actions.appendChild(mailBtn);
      if (r.status === "queued" && r.pendingCount > 0) {
        const when = r.nextSendAt || r.scheduledAt;
        const whenText = when ? new Date(when).toLocaleString(undefined,
          { timeZone: "Asia/Ho_Chi_Minh" }) : "";
        const noteText = r.autoContinue === false
          ? t("reportsAutoOff").replace("{n}", r.pendingCount)
          : t("reportsDailyLimit").replace("{n}", r.pendingCount)
              .replace("{when}", whenText) + " " + t("reportsAutoOn");
        const badge = document.createElement("span");
        badge.className = "report-icon-btn report-limit-badge is-active";
        badge.tabIndex = 0;
        badge.setAttribute("role", "img");
        badge.setAttribute("aria-label", noteText);
        badge.dataset.tooltip = noteText;
        badge.appendChild(reportIcon("limit"));
        actions.appendChild(badge);
        const mkBtn = (label, mode, disabled, icon, tooltip, opts = {}) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "ghost-btn report-icon-btn" +
            (opts.active ? " is-active" : " is-dim");
          if (opts.pressed !== undefined) {
            b.setAttribute("aria-pressed", String(Boolean(opts.pressed)));
          }
          b.appendChild(reportIcon(icon));
          b.setAttribute("aria-label", tooltip || label);
          b.dataset.tooltip = tooltip || label;
          b.disabled = Boolean(disabled);
          b.addEventListener("click", async () => {
            b.disabled = true;
            try {
              const { status } = await api(
                "/api/admin/email-sender/continue", {
                  method: "POST", token: userToken,
                  body: { id: r.id, mode } });
              if (status !== 200) { b.disabled = false; return; }
            } catch { b.disabled = false; return; }
            loadEmailReports();
          });
          if (disabled) {
            const wrap = document.createElement("span");
            wrap.className = "report-icon-wrap";
            wrap.tabIndex = 0;
            wrap.setAttribute("role", "img");
            wrap.setAttribute("aria-label", tooltip || label);
            wrap.dataset.tooltip = tooltip || label;
            wrap.appendChild(b);
            return wrap;
          }
          return b;
        };
        const quotaGone = reportsQuotaRemaining !== null &&
          reportsQuotaRemaining <= 0;
        const autoOn = r.autoContinue !== false;
        const remainderScheduled = Boolean(when) && autoOn;
        const nowBtn = mkBtn(t("reportsSendNow"), "now", quotaGone, "now",
          t("reportsSendNow") + " — " + (quotaGone
            ? t("reportsQuotaGone") + ". "
            : "") + t("reportsSendNowTip"),
          { active: !quotaGone });
        actions.append(
          mkBtn(t(remainderScheduled ? "reportsUnschedule"
                : "reportsSendTomorrow"),
            remainderScheduled ? "off" : "tomorrow", false, "tomorrow",
            t(remainderScheduled ? "reportsUnschedule"
                : "reportsSendTomorrow") + " — " +
              t(remainderScheduled ? "reportsUnscheduleTip"
                : "reportsSendTomorrowTip") + " " +
              t(remainderScheduled ? "featureStateOn" : "featureStateOff") +
              ".",
            { active: remainderScheduled, pressed: remainderScheduled }),
          nowBtn,
          mkBtn(autoOn ? t("reportsTurnOff") : t("reportsTurnOn"),
            autoOn ? "off" : "on", false,
            autoOn ? "repeat" : "repeatOff",
            t(autoOn ? "reportsTurnOff" : "reportsTurnOn") + " — " +
              t(autoOn ? "reportsTurnOffTip" : "reportsTurnOnTip") + " " +
              t(autoOn ? "featureStateOn" : "featureStateOff") + ".",
            { active: autoOn, pressed: autoOn }));
      }
      if (r.status === "scheduled" || r.status === "queued") {
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "ghost-btn report-icon-btn report-cancel-btn";
        cancel.appendChild(reportIcon("cancel"));
        cancel.setAttribute("aria-label",
          t("reportsCancel") + " — " + t("reportsCancelTip"));
        cancel.dataset.tooltip =
          t("reportsCancel") + " — " + t("reportsCancelTip");
        cancel.addEventListener("click", async () => {
          cancel.disabled = true;
          await api("/api/admin/email-sender/cancel", {
            method: "POST", token: userToken, body: { id: r.id } });
          loadEmailReports();
        });
        actions.appendChild(cancel);
      }
      if (actions.childElementCount) card.appendChild(actions);
      list.appendChild(card);
  }
  pager.textContent = "";
  pager.hidden = false;
  const mk = (label, page, opts = {}) => {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = label;
    b.setAttribute("aria-label", opts.aria || label);
    if (opts.current) b.setAttribute("aria-current", "page");
    b.disabled = Boolean(opts.disabled);
    b.addEventListener("click", () => {
      reportsPage = page; renderReportsPage();
    });
    return b;
  };
  pager.appendChild(mk(t("reportsPrev"), reportsPage - 1,
    { disabled: reportsPage <= 1 }));
  const from = Math.max(1, Math.min(reportsPage - 2, pages - 4));
  for (let pg = from; pg <= Math.min(pages, from + 4); pg += 1) {
    pager.appendChild(mk(String(pg), pg, { current: pg === reportsPage,
      aria: t("reportsPageAria").replace("{page}", pg) }));
  }
  pager.appendChild(mk(t("reportsNext"), reportsPage + 1,
    { disabled: reportsPage >= pages }));
  const info = document.createElement("span");
  info.className = "reports-page-info";
  info.textContent = t("reportsPage").replace("{page}", reportsPage)
    .replace("{pages}", pages).replace("{total}", filtered.length);
  pager.appendChild(info);
}

let reportsPopupRows = [];
let reportsPopupReturnFocus = null;
let reportsPopupReport = null;
let reportsPopupStatus = "";
let reportsPopupLabelKey = "";
/* Resend-to-unopened (Lee 23/12/2026): one resendId per popup
   opening, so double-click/retry of the same action dedupes
   server-side; reopening the popup is a new deliberate resend. */
let reportsResendId = "";
let reportsResendArmed = false;
let reportsResendBusy = false;
let reportsResendDone = false;
function renderReportsResendChrome() {
  const btn = $("reports-popup-resend");
  const note = $("reports-popup-resend-note");
  const isUnopened = reportsPopupStatus === "unopened";
  btn.hidden = !isUnopened;
  if (!isUnopened) { note.hidden = true; return; }
  const noContent = reportsPopupReport &&
    reportsPopupReport.contentStored === false;
  btn.textContent = t(reportsResendArmed && !reportsResendDone
    ? "reportsResendConfirmAction" : "reportsResendUnopened");
  btn.disabled = reportsResendBusy || reportsResendDone ||
    !reportsPopupRows.length || Boolean(noContent);
  if (noContent && !reportsResendDone) {
    note.hidden = false;
    note.textContent = t("emailContentNotStored");
  } else if (reportsResendArmed && !reportsResendBusy &&
      !reportsResendDone) {
    note.hidden = false;
    note.textContent = t("reportsResendConfirm")
      .replace("{n}", reportsPopupRows.length)
      .replace("{cost}", (reportsPopupRows.length * 0.0013).toFixed(2));
  } else if (!reportsResendArmed && !reportsResendDone &&
      !reportsResendBusy) {
    note.hidden = true;
    note.textContent = "";
  }
}
function renderReportsPopupChrome() {
  if (!reportsPopupReport) return;
  $("reports-popup-title").textContent = t(reportsPopupLabelKey) + " — " +
    (reportsPopupReport.subject || "—");
  $("reports-popup-search").placeholder = t("reportsPopupSearch");
  $("reports-popup-search").setAttribute("aria-label",
    t("reportsPopupSearch"));
  $("reports-popup-copy").textContent = t("reportsPopupCopy");
  $("reports-popup-close").textContent = t("reportsPopupClose");
  renderReportsResendChrome();
}
function renderReportsPopupRows(filter) {
  const box = $("reports-popup-list");
  const q = (filter || "").trim().toLowerCase();
  const rows = reportsPopupRows.filter((r) => !q ||
    r.email.toLowerCase().includes(q) ||
    (r.name || "").toLowerCase().includes(q));
  $("reports-popup-count").textContent = t("reportsPopupCount")
    .replace("{n}", rows.length);
  box.textContent = "";
  if (!rows.length) {
    const empty = document.createElement("p");
    empty.className = "fineprint";
    empty.textContent = t("reportsPopupEmpty");
    box.appendChild(empty);
    return;
  }
  for (const r of rows) {
    const row = document.createElement("div");
    row.className = "reports-popup-row";
    const main = document.createElement("span");
    main.className = "reports-popup-email";
    main.textContent = r.name ? r.name + " <" + r.email + ">" : r.email;
    const meta = document.createElement("span");
    meta.className = "fineprint";
    const statusKey = "metric" + r.status.charAt(0).toUpperCase() +
      r.status.slice(1);
    meta.textContent = (t(statusKey) !== statusKey ? t(statusKey)
      : r.status) +
      (r.opens ? " · " + t("metricOpened") + " ×" + r.opens : "") +
      (r.clicks ? " · " + t("metricClicked") + " ×" + r.clicks : "") +
      (r.updatedAt ? " · " + new Date(r.updatedAt).toLocaleString() : "");
    row.append(main, meta);
    box.appendChild(row);
  }
}
function closeReportsPopup() {
  $("reports-popup").hidden = true;
  for (const b of document.querySelectorAll(".report-metric-btn.is-active")) {
    b.classList.remove("is-active");
    b.setAttribute("aria-pressed", "false");
  }
  document.removeEventListener("keydown", reportsPopupKey, true);
  if (reportsPopupReturnFocus) reportsPopupReturnFocus.focus();
}
function reportsPopupKey(e) {
  if (e.key === "Escape") { e.preventDefault(); closeReportsPopup(); }
}
async function openReportsPopup(report, status, key, metricBtn) {
  reportsPopupReturnFocus = document.activeElement;
  reportsPopupReport = report;
  reportsPopupStatus = status;
  reportsPopupLabelKey = key;
  reportsPopupRows = [];
  reportsResendArmed = false;
  reportsResendBusy = false;
  reportsResendDone = false;
  reportsResendId = "resend-" + (crypto.randomUUID
    ? crypto.randomUUID() : String(Date.now()))
    .replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  const box = $("reports-popup");
  box.hidden = false;
  for (const b of document.querySelectorAll(".report-metric-btn")) {
    const isThis = metricBtn ? b === metricBtn
      : b.dataset.campaignId === report.id &&
        b.dataset.metricStatus === status;
    b.classList.toggle("is-active", isThis);
    b.setAttribute("aria-pressed", String(isThis));
  }
  renderReportsPopupChrome();
  $("reports-popup-search").value = "";
  $("reports-popup-count").textContent = t("reportsPopupLoading");
  $("reports-popup-list").textContent = "";
  document.addEventListener("keydown", reportsPopupKey, true);
  $("reports-popup-search").focus();
  try {
    const { status: httpStatus, data } = await api(
      "/api/admin/email-sender/campaign-recipients?campaignId=" +
      encodeURIComponent(report.id) + "&status=" +
      encodeURIComponent(status), { token: userToken });
    reportsPopupRows = httpStatus === 200 && data &&
      Array.isArray(data.recipients) ? data.recipients : [];
  } catch { reportsPopupRows = []; }
  if (!box.hidden) {
    renderReportsPopupRows("");
    renderReportsResendChrome();
  }
}
$("reports-popup-search").addEventListener("input", (e) =>
  renderReportsPopupRows(e.target.value));
$("reports-popup-close").addEventListener("click", closeReportsPopup);
$("reports-popup").addEventListener("click", (e) => {
  if (e.target.classList.contains("sender-confirm-backdrop")) {
    closeReportsPopup();
  }
});
$("reports-popup-copy").addEventListener("click", async () => {
  const emails = reportsPopupRows.map((r) => r.email).join("\n");
  if (!emails) return;
  try { await navigator.clipboard.writeText(emails); } catch {
    const ta = document.createElement("textarea");
    ta.value = emails; document.body.appendChild(ta);
    ta.select(); document.execCommand("copy"); ta.remove();
  }
  $("reports-popup-count").textContent = t("reportsPopupCopied");
});
$("reports-popup-resend").addEventListener("click", async () => {
  if (reportsPopupStatus !== "unopened" || !reportsPopupReport ||
      reportsResendBusy || reportsResendDone ||
      !reportsPopupRows.length) return;
  const note = $("reports-popup-resend-note");
  if (!reportsResendArmed) {
    // Confirmation step with exact count + estimated cost first:
    // resending spends quota/money like a Sender campaign.
    reportsResendArmed = true;
    renderReportsResendChrome();
    $("reports-popup-resend").focus();
    return;
  }
  reportsResendBusy = true;
  renderReportsResendChrome();
  note.hidden = false;
  note.textContent = t("reportsResendSending");
  try {
    const { status, data } = await api(
      "/api/admin/email-sender/resend-unopened", {
        method: "POST", token: userToken, timeoutMs: 180000,
        body: { campaignId: reportsPopupReport.id,
          resendId: reportsResendId } });
    if ((status === 200 && data && data.ok) ||
        (data && data.deduped)) {
      reportsResendDone = true;
      note.textContent = data.deduped
        ? t("reportsResendDeduped")
        : t("reportsResendDone")
            .replace("{sent}", data.sent || 0)
            .replace("{queued}", data.queued || 0) +
          (data.skipped ? t("reportsResendSkipped")
            .replace("{n}", data.skipped) : "");
      loadEmailReports();
    } else if (data && data.code === "no-content") {
      reportsResendDone = true;
      if (reportsPopupReport) reportsPopupReport.contentStored = false;
      note.textContent = t("emailContentNotStored");
    } else {
      // Keep the same resendId armed for a retry: if the first
      // attempt actually landed, the server dedupes it.
      note.textContent = (data && data.error) || t("reportsResendFailed");
    }
  } catch {
    note.textContent = t("reportsResendFailed");
  } finally {
    reportsResendBusy = false;
    renderReportsResendChrome();
    if (reportsResendDone) {
      note.hidden = false;
    }
  }
});

/* View sent email content popup (Lee 22/12/2026): envelope icon on
   each campaign card. Body rendered as text nodes only (URLs
   linkified to http/https anchors) — never raw HTML. */
function renderEmailContentPopup() {
  if (!emailContentReport) return;
  const d = emailContentData;
  $("email-content-title").textContent = t("reportsViewContent");
  $("email-content-copy").textContent = t("emailContentCopy");
  $("email-content-close").textContent = t("reportsPopupClose");
  const meta = $("email-content-meta");
  meta.textContent = "";
  const bodyBox = $("email-content-body");
  bodyBox.textContent = "";
  if (!d) {
    $("email-content-status").textContent = t("emailContentLoading");
    return;
  }
  $("email-content-status").textContent = "";
  const from = d.fromName && d.fromAddress
    ? d.fromName + " <" + d.fromAddress + ">"
    : (d.fromAddress || d.fromName || "—");
  const rows = [
    [t("emailContentFrom"), from],
    [t("emailContentSubject"), d.subject || "—"],
    [t("emailContentSentAt"),
      d.createdAt ? new Date(d.createdAt).toLocaleString() : "—"],
    [t("emailContentRecipients"), String(d.recipients ?? "—")],
  ];
  for (const [label, value] of rows) {
    const row = document.createElement("div");
    row.className = "email-content-meta-row";
    const k = document.createElement("span");
    k.className = "fineprint"; k.textContent = label;
    const v = document.createElement("strong");
    v.textContent = value;
    row.append(k, v);
    meta.appendChild(row);
  }
  if (!d.stored || !d.bodyText) {
    const note = document.createElement("p");
    note.className = "fineprint";
    note.textContent = t("emailContentNotStored");
    bodyBox.appendChild(note);
    return;
  }
  const parts = String(d.bodyText).split(/(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi);
  for (const part of parts) {
    if (/^(https?:\/\/|www\.)/i.test(part)) {
      const trail = (part.match(/[.,!?;:)\]]+$/) || [""])[0];
      const url = trail ? part.slice(0, -trail.length) : part;
      const a = document.createElement("a");
      a.href = /^www\./i.test(url) ? "https://" + url : url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = url;
      bodyBox.appendChild(a);
      if (trail) bodyBox.appendChild(document.createTextNode(trail));
    } else if (part) {
      bodyBox.appendChild(document.createTextNode(part));
    }
  }
}
function closeEmailContentPopup() {
  $("email-content-popup").hidden = true;
  for (const b of document.querySelectorAll(".report-content-btn.is-active")) {
    b.classList.remove("is-active");
    b.setAttribute("aria-pressed", "false");
  }
  document.removeEventListener("keydown", emailContentKey, true);
  if (emailContentReturnFocus) emailContentReturnFocus.focus();
}
function emailContentKey(e) {
  if (e.key === "Escape") { e.preventDefault(); closeEmailContentPopup(); }
}
async function openEmailContentPopup(report, btn) {
  emailContentReturnFocus = document.activeElement;
  emailContentReport = report;
  emailContentData = null;
  const box = $("email-content-popup");
  box.hidden = false;
  for (const b of document.querySelectorAll(".report-content-btn")) {
    const isThis = btn ? b === btn : b.dataset.campaignId === report.id;
    b.classList.toggle("is-active", isThis);
    b.setAttribute("aria-pressed", String(isThis));
  }
  renderEmailContentPopup();
  document.addEventListener("keydown", emailContentKey, true);
  $("email-content-close").focus();
  try {
    const { status, data } = await api(
      "/api/admin/email-sender/campaign-content?campaignId=" +
      encodeURIComponent(report.id), { token: userToken });
    if (status === 200 && data && data.content) {
      emailContentData = data.content;
    } else {
      emailContentData = { subject: report.subject || "",
        recipients: report.recipients, createdAt: report.createdAt,
        stored: false, bodyText: "", fromName: "", fromAddress: "" };
      if (!box.hidden) {
        renderEmailContentPopup();
        $("email-content-status").textContent = t("emailContentFailed");
      }
      return;
    }
  } catch {
    emailContentData = { subject: report.subject || "",
      recipients: report.recipients, createdAt: report.createdAt,
      stored: false, bodyText: "", fromName: "", fromAddress: "" };
    if (!box.hidden) {
      renderEmailContentPopup();
      $("email-content-status").textContent = t("emailContentFailed");
    }
    return;
  }
  if (!box.hidden) renderEmailContentPopup();
}
$("email-content-close").addEventListener("click", closeEmailContentPopup);
$("email-content-popup").addEventListener("click", (e) => {
  if (e.target.classList.contains("sender-confirm-backdrop")) {
    closeEmailContentPopup();
  }
});
$("email-content-copy").addEventListener("click", async () => {
  const d = emailContentData;
  if (!d) return;
  const text = (d.subject || "") +
    (d.bodyText ? "\n\n" + d.bodyText : "");
  if (!text.trim()) return;
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta);
    ta.select(); document.execCommand("copy"); ta.remove();
  }
  $("email-content-status").textContent = t("emailContentCopied");
});
async function loadEmailReports() {
  renderReportsPage();
  $("reports-summary").textContent = t("reportsLoading");
  try {
    const { status, data } = await api("/api/admin/email-sender/reports",
      { token: userToken, timeoutMs: 120000 });
    const reports = status === 200 && data && Array.isArray(data.reports)
      ? data.reports : [];
    if (data && data.webhookPath) {
      $("reports-webhook-url").value = location.origin + data.webhookPath;
    }
    reportsAll = reports;
    reportsSuppressed = (data && data.suppressedCount) || 0;
    reportsQuotaRemaining = data && data.quota ? data.quota.remaining : null;
    reportsLoaded = true;
    renderReportsSummary();
    renderReportsPage();
  } catch {
    reportsAll = [];
    reportsLoaded = true;
    renderReportsPage();
    renderReportsSummary();
  }
}
/* Language switch: every dynamically rendered Email string (metric /
   action tooltips, badge, pagination, summary, popup, leads, sender
   counts + quota) is baked at render time, so re-render from cache.
   Without this, hover explanations stayed in the previous language. */
function refreshEmailLanguage() {
  if (typeof renderWa6868List === "function" &&
      document.getElementById("wa6868-list")) {
    renderWa6868List();
    renderWa6868History();
  }
  renderEmailLeads();
  if (typeof renderSenderPreview === "function" &&
      document.getElementById("sender-paste")) renderSenderPreview();
  if (senderQuota) renderSenderQuota(senderQuota);
  refreshSenderActiveStates();
  if (senderConfirmState) fillSenderConfirm();
  renderReportsSummary();
  if (reportsLoaded) renderReportsPage();
  if (reportsPopupReport && !$("reports-popup").hidden) {
    renderReportsPopupChrome();
    renderReportsPopupRows($("reports-popup-search").value);
  }
  if (emailContentReport && !$("email-content-popup").hidden) {
    renderEmailContentPopup();
  }
}
$("reports-refresh").addEventListener("click", loadEmailReports);
for (const tab of document.querySelectorAll("[data-reports-filter]")) {
  tab.addEventListener("click", () => {
    reportsFilter = tab.dataset.reportsFilter;
    storageSet("localStorage", "roamreadyReportsFilter", reportsFilter);
    reportsPage = 1;
    renderReportsPage();
  });
}
$("reports-search").addEventListener("input", (e) => {
  reportsSearch = e.target.value;
  reportsPage = 1;
  renderReportsPage();
});
$("reports-search-clear").addEventListener("click", () => {
  reportsSearch = "";
  $("reports-search").value = "";
  reportsPage = 1;
  renderReportsPage();
  $("reports-search").focus();
});
$("reports-webhook-copy").addEventListener("click", async () => {
  const url = $("reports-webhook-url").value;
  if (!url) return;
  try { await navigator.clipboard.writeText(url); } catch {
    $("reports-webhook-url").select();
    document.execCommand("copy");
  }
  $("reports-summary").textContent = t("reportsCopied");
});
$("sender-test").addEventListener("click", () => senderRun(true));
$("sender-send").addEventListener("click", () => senderRun(false));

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
  if (name === "payment" && typeof loadPaymentSettings === "function") loadPaymentSettings();
  if (name === "telegram" && typeof loadTelegramSettings === "function") loadTelegramSettings();
  if (name === "chat") selectChatSubtab(chatSubTab);
  if (name === "email") selectEmailSubtab(emailSubTab);
  if (name === "call") loadCallButton();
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

/* --- Setting > Payment: Polar / Creem on-off checkboxes --- */
async function loadPaymentSettings() {
  const { data } = await api("/api/admin/payment-settings", { token: userToken });
  if (!data || !data.ok) return;
  $("payment-polar-enabled").checked = Boolean(data.settings?.polar);
  $("payment-creem-enabled").checked = Boolean(data.settings?.creem);
  $("payment-creem-testmode").checked = Boolean(data.settings?.creemTestMode);
  $("payment-polar-status").textContent = data.providers?.polar?.configured
    ? t("paymentConfigured") : t("paymentNotConfigured");
  $("payment-creem-status").textContent = data.providers?.creem?.configured
    ? t("paymentConfigured") : t("paymentNotConfigured");
}
async function savePaymentSettings() {
  const { data } = await api("/api/admin/payment-settings", {
    method: "POST", token: userToken,
    body: {
      polar: $("payment-polar-enabled").checked,
      creem: $("payment-creem-enabled").checked,
      creemTestMode: $("payment-creem-testmode").checked,
    },
  });
  $("payment-settings-status").textContent = data && data.ok
    ? t("paymentSaved") : localizedError(data, "saveFailed");
  if (data && data.ok) loadPaymentSettings();
}
$("creem-test-checkout").addEventListener("click", async () => {
  const btn = $("creem-test-checkout");
  btn.disabled = true;
  $("creem-test-status").textContent = "Creating test checkout...";
  const { data } = await api("/api/admin/creem-test-checkout", {
    method: "POST", token: userToken,
    body: { origin: location.origin },
  });
  btn.disabled = false;
  if (data && data.ok && data.url) {
    $("creem-test-status").textContent = "Opening Creem test checkout...";
    location.href = data.url;
  } else {
    $("creem-test-status").textContent =
      (data && data.error) || "Could not start test checkout.";
  }
});
$("payment-polar-enabled").addEventListener("change", savePaymentSettings);
$("payment-creem-enabled").addEventListener("change", savePaymentSettings);
$("payment-creem-testmode").addEventListener("change", savePaymentSettings);
document.addEventListener("click", (e) => {
  if (e.target.closest &&
      e.target.closest('[data-setting-section="payment"], [data-mobile-setting-section="payment"]')) {
    loadPaymentSettings();
  }
});

/* --- Setting > Telegram: new-order notifications (admin only).
   The bot token is write-only from here: the server only reports
   whether one is saved, never its value. --- */
function applyTelegramSettings(settings) {
  if (!settings) return;
  $("telegram-enabled").checked = Boolean(settings.enabled);
  $("telegram-chat-id").value = settings.chatId || "";
  $("telegram-bot-token").value = "";
  $("telegram-bot-token").placeholder = settings.hasBotToken
    ? "Đã lưu trên server — để trống nếu không đổi"
    : "123456789:AA...";
  $("telegram-token-status").textContent = settings.configured
    ? "Đã cấu hình đủ Bot Token + Chat ID."
    : "Chưa cấu hình đủ — cần cả Bot Token và Chat ID.";
}
async function loadTelegramSettings() {
  const { data } = await api("/api/admin/telegram-settings", { token: userToken });
  if (data && data.ok) applyTelegramSettings(data.settings);
}
async function saveTelegramSettings(extra) {
  const body = {
    enabled: $("telegram-enabled").checked,
    chatId: $("telegram-chat-id").value.trim(),
    ...(extra || {}),
  };
  const token = $("telegram-bot-token").value.trim();
  if (token) body.botToken = token;
  const { data } = await api("/api/admin/telegram-settings", {
    method: "POST", token: userToken, body,
  });
  if (data && data.settings) applyTelegramSettings(data.settings);
  return data;
}
$("telegram-save").addEventListener("click", async () => {
  $("telegram-status").textContent = "Đang lưu...";
  const data = await saveTelegramSettings();
  $("telegram-status").textContent = data && data.ok
    ? "Đã lưu." : ((data && data.error) || "Lưu thất bại.");
});
$("telegram-test").addEventListener("click", async () => {
  $("telegram-status").textContent = "Đang gửi tin test...";
  const data = await saveTelegramSettings({ test: true });
  $("telegram-status").textContent = data && data.ok
    ? "Đã gửi tin test — kiểm tra Telegram của anh."
    : ((data && data.error) || "Gửi tin test thất bại.");
});
$("telegram-clear-token").addEventListener("click", async () => {
  $("telegram-status").textContent = "Đang xóa Bot Token...";
  const data = await saveTelegramSettings({ clearBotToken: true });
  $("telegram-status").textContent = data && data.ok
    ? "Đã xóa Bot Token đã lưu." : ((data && data.error) || "Xóa thất bại.");
});

/* --- Setting > Call: homepage call button above the chat popup
   icon (admin only). Public config: GET /api/home-call. --- */
async function loadCallButton() {
  const toggle = document.getElementById("call-button-toggle");
  const input = document.getElementById("call-button-number");
  if (!toggle || !input) return;
  const { data } = await api("/api/home-call", { token: userToken })
    .catch(() => ({ data: null }));
  const cfg = data && data.callButton;
  if (cfg) {
    toggle.setAttribute("aria-checked", cfg.enabled ? "true" : "false");
    input.value = cfg.number || "";
  }
}
{
  const toggle = document.getElementById("call-button-toggle");
  const input = document.getElementById("call-button-number");
  const save = document.getElementById("call-button-save");
  const status = document.getElementById("call-button-status");
  if (toggle) {
    toggle.addEventListener("click", () => {
      toggle.setAttribute("aria-checked",
        toggle.getAttribute("aria-checked") !== "true" ? "true" : "false");
    });
  }
  if (save && toggle && input) {
    save.addEventListener("click", async () => {
      const number = input.value.replace(/[\s().-]/g, "");
      if (!/^\+[1-9]\d{6,14}$/.test(number)) {
        if (status) status.textContent = t("callButtonInvalid");
        input.focus();
        return;
      }
      save.disabled = true;
      const { data } = await api("/api/admin/home-call", {
        method: "POST", token: userToken,
        body: { enabled: toggle.getAttribute("aria-checked") === "true",
          number },
      }).catch(() => ({ data: null }));
      save.disabled = false;
      if (data && data.ok && data.callButton) {
        toggle.setAttribute("aria-checked",
          data.callButton.enabled ? "true" : "false");
        input.value = data.callButton.number;
        if (status) status.textContent = t("callButtonSaved");
      } else if (status) {
        status.textContent = (data && data.error) || t("callButtonInvalid");
      }
    });
  }
}

/* --- Top tab menu: Live call / Knowledge / Phone setup / Setting.
   Hash reflects the tab (#live/#knowledge/#phone/#setting; old
   #script maps to #knowledge and old #users maps to Setting > Users);
   the dashboard WebSocket keeps running in the background. --- */
const TAB_NAMES = ["live", "knowledge", "phone", "billing", "setting"];

/* --- Billing: Polar credit top-ups --- */
let billingEntries = [];
let billingHistoryPage = 1;
let billingSearchQuery = "";
const BILLING_PAGE_SIZE = 10;
function billingEntryText(entry) {
  return (entry.credits > 0 ? "+" : "") +
    Number(entry.credits).toLocaleString() + " · " + entry.kind +
    (entry.packId ? " · " + entry.packId : "") +
    (entry.note ? " · " + entry.note : "") + " · " +
    new Date(entry.at).toLocaleString();
}
async function updateKycButton() {
  const btn = $("owned-kyc-btn");
  if (!btn) return;
  // KYC button only for a user who already bought + paid for a number.
  const ownsPaid = !isAdminUser && ownedNumbersCache.length > 0;
  btn.hidden = !ownsPaid;
  if (!ownsPaid) return;
  const { data } = await api("/api/verification/status", { token: userToken });
  if (data?.ok && data.numbersEnabled === false) {
    // Admin turned purchased-number voice off: inactive like
    // not-yet-KYC, without exposing the internal reason.
    if (data.verification?.status === "approved") {
      btn.textContent = "✓ KYC";
      btn.disabled = true;
      btn.classList.add("kyc-approved");
    } else {
      btn.textContent = "KYC";
      btn.disabled = false;
      btn.classList.remove("kyc-approved");
    }
    $("owned-status").textContent = t("numbersInactiveNote");
    return;
  }
  if (data?.ok && data.verification?.status === "approved") {
    btn.textContent = "✓ KYC";
    btn.disabled = true;
    btn.classList.add("kyc-approved");
    if ($("owned-status").textContent === t("kycRequiredNote") ||
        $("owned-status").textContent === t("numbersInactiveNote"))
      $("owned-status").textContent = "";
  } else {
    btn.textContent = "KYC";
    btn.disabled = false;
    btn.classList.remove("kyc-approved");
    $("owned-status").textContent = t("kycRequiredNote");
  }
}
$("owned-kyc-btn")?.addEventListener("click", async () => {
  const btn = $("owned-kyc-btn");
  btn.disabled = true;
  const { data } = await api("/api/verification/start", {
    method: "POST", token: userToken, body: {},
  });
  if (data?.ok && data.url) { location.href = data.url; return; }
  if (data?.ok && data.verification?.status === "approved") {
    btn.textContent = "✓ KYC"; return;
  }
  $("owned-status").textContent = data?.error || t("verifyNotConfigured");
  btn.disabled = false;
});
async function loadVerification() {
  const statusEl = $("verify-status");
  const btn = $("verify-start");
  if (!statusEl || !btn) return;
  try {
    const res = await fetch("/api/verification/status");
    const data = await res.json().catch(() => null);
    if (!data?.ok) return;
    const st = data.verification?.status;
    statusEl.textContent = !data.configured ? t("verifyNotConfigured")
      : st === "approved" ? t("verifyApproved")
      : st === "declined" ? t("verifyDeclined")
      : (st === "in_progress" || st === "in_review") ? t("verifyPending") : "";
    btn.hidden = st === "approved" || !data.configured;
  } catch { /* ignore */ }
}
$("verify-start")?.addEventListener("click", async () => {
  const btn = $("verify-start");
  btn.disabled = true;
  try {
    const res = await fetch("/api/verification/start", { method: "POST" });
    const data = await res.json().catch(() => null);
    if (data?.ok && data.url) { location.href = data.url; return; }
    $("verify-status").textContent = data?.error || t("verifyNotConfigured");
  } catch { $("verify-status").textContent = t("verifyNotConfigured"); }
  btn.disabled = false;
});
loadVerification();
$("billing-history-search")?.addEventListener("input", (e) => {
  billingSearchQuery = e.target.value;
  billingHistoryPage = 1;
  renderBillingHistory();
});
function renderBillingHistory() {
  const historyEl = $("billing-history");
  const pager = $("billing-history-pagination");
  if (!historyEl || !pager) return;
  historyEl.replaceChildren();
  const q = billingSearchQuery.trim().toLowerCase();
  const filtered = q
    ? billingEntries.filter((e) => billingEntryText(e).toLowerCase().includes(q))
    : billingEntries;
  const pages = Math.max(1, Math.ceil(filtered.length / BILLING_PAGE_SIZE));
  billingHistoryPage = Math.min(Math.max(1, billingHistoryPage), pages);
  if (!filtered.length) {
    const empty = document.createElement("p");
    empty.className = "fineprint";
    empty.textContent = "—";
    historyEl.appendChild(empty);
  }
  const slice = filtered.slice(
    (billingHistoryPage - 1) * BILLING_PAGE_SIZE,
    billingHistoryPage * BILLING_PAGE_SIZE);
  for (const entry of slice) {
    const row = document.createElement("div");
    row.className = "billing-entry";
    row.textContent = billingEntryText(entry);
    historyEl.appendChild(row);
  }
  pager.replaceChildren();
  pager.hidden = filtered.length <= BILLING_PAGE_SIZE;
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
  const providers = data.paymentProviders || {};
  const readyProviders = ["creem", "polar"].filter((name) =>
    providers[name] && providers[name].enabled && providers[name].configured);
  const providerBox = $("billing-provider");
  if (providerBox) {
    providerBox.hidden = readyProviders.length < 2;
    for (const radio of providerBox.querySelectorAll('input[name="billing-provider"]')) {
      radio.disabled = !readyProviders.includes(radio.value);
      if (radio.value === readyProviders[0]) radio.checked = true;
    }
  }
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
      const chosen = document.querySelector(
        'input[name="billing-provider"]:checked');
      const res = await api("/api/billing/checkout", {
        method: "POST", token: userToken,
        body: { packId: pack.id, provider: chosen ? chosen.value : undefined },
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
  const autoComingSoon = data.autoTopUpComingSoon !== false;
  $("auto-topup-enabled").checked = !autoComingSoon && Boolean(auto.enabled);
  $("auto-topup-enabled").disabled = autoComingSoon;
  $("auto-topup-threshold").value = auto.threshold ?? 200;
  $("auto-topup-threshold").disabled = autoComingSoon;
  $("auto-topup-pack").value = auto.packId || "credit-10";
  $("auto-topup-pack").disabled = autoComingSoon;
  $("auto-topup-save").disabled = autoComingSoon;
  $("auto-topup-status").textContent = autoComingSoon
    ? t("autoTopUpComingSoonNote")
    : auto.lastError || (data.hasSavedCard ? "" : t("autoTopUpNoCard"));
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
  $("billing-auto-summary").textContent = autoComingSoon
    ? t("autoTopUpTitle") + " · " + t("autoTopUpComingSoon")
    : auto.enabled
    ? t("billingAutoOn").replace("{pack}", auto.packId || "credit-10")
        .replace("{threshold}", Number(auto.threshold || 0).toLocaleString())
    : t("billingAutoOff");
  $("billing-testmode-banner").hidden = !data.creemTestMode;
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
  const chosenProvider = document.querySelector(
    'input[name="billing-provider"]:checked');
  const res = await api("/api/billing/checkout", {
    method: "POST", token: userToken,
    body: {
      amountUsd: Number($("custom-topup-amount").value) || 0,
      provider: chosenProvider ? chosenProvider.value : undefined,
    },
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
for (const id of ["auto-topup-enabled", "auto-topup-threshold", "auto-topup-pack"]) {
  $(id).addEventListener("change", () => $("auto-topup-save").click());
}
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
  const roleFallback = name === "setting" && bootstrapRoleKnown && !isAdminUser;
  if (roleFallback) name = "live";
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
  if (!roleFallback) storageSet("localStorage", "roamreadyTab", name);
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
async function loadTwilioLogs() {
  const status = document.getElementById("twilio-logs-status");
  const list = document.getElementById("twilio-logs-list");
  if (!list) return;
  if (status) status.textContent = "Loading Twilio logs...";
  const res = await api("/api/admin/twilio-logs", { token: userToken });
  list.replaceChildren();
  if (!res.data || !res.data.ok) {
    if (status) status.textContent =
      (res.data && res.data.error) || "Could not load Twilio logs.";
    return;
  }
  const rows = [];
  for (const n of res.data.notifications || []) rows.push({
    at: n.at, text: "NOTIFY " + (n.level || "") + " " + (n.code || "") +
      " " + (n.message || "") });
  for (const c of res.data.calls || []) rows.push({
    at: c.at, text: "CALL " + c.from + " -> " + c.to + " · " +
      c.status + " · " + c.duration + "s" +
      (c.errorCode ? " · error " + c.errorCode : "") +
      (c.price ? " · $" + Math.abs(Number(c.price)).toFixed(4) : "") });
  for (const m of res.data.messages || []) rows.push({
    at: m.at, text: "SMS " + m.from + " -> " + m.to + " · " + m.status +
      (m.errorCode ? " · error " + m.errorCode : "") });
  rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  if (status) status.textContent = rows.length + " Twilio log(s)";
  for (const r of rows.slice(0, 40)) {
    const row = document.createElement("div"); row.className = "doc-row";
    const text = document.createElement("span"); text.className = "doc-meta";
    text.textContent = new Date(r.at).toLocaleString() + " · " + r.text;
    row.appendChild(text); list.appendChild(row);
  }
}
const logsRefresh = document.getElementById("logs-refresh");
if (logsRefresh) logsRefresh.addEventListener("click", () => {
  loadLogs(); loadTwilioLogs();
});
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
    const summaryStopped = state.callSummaryStopped === true;
    const summaryOn = state.callSummaryEnabled !== false && !summaryStopped;
    bodyEl.appendChild(msg(t(summaryStopped
      ? "romyCallSummaryStopped"
      : summaryOn ? "romyCallSummaryOn" : "romyCallSummaryOff")));
    if (Number(state.callSummaryPending || 0) > 0) {
      bodyEl.appendChild(msg(t("romyCallSummaryPending")
        .replace("{n}", state.callSummaryPending)));
    }
    const summaryToggle = document.createElement("button");
    summaryToggle.type = "button";
    summaryToggle.className = "romy-btn alt";
    summaryToggle.textContent = t(summaryOn
      ? "romyCallSummaryTurnOff" : "romyCallSummaryTurnOn");
    summaryToggle.addEventListener("click", async () => {
      summaryToggle.disabled = true;
      const { data } = await api("/api/whatsapp/call-summary-toggle", {
        method: "POST", token: userToken,
        body: { enabled: !summaryOn },
      }).catch(() => ({ data: null }));
      if (data && data.ok) {
        state.callSummaryEnabled = data.callSummaryEnabled;
        if (data.callSummaryEnabled) state.callSummaryStopped = false;
        renderConnected();
      } else {
        summaryToggle.disabled = false;
        bodyEl.appendChild(msg(t("romyError")));
      }
    });
    bodyEl.appendChild(summaryToggle);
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
    bodyEl.replaceChildren();
    if (data.joinCode) bodyEl.appendChild(msg(t("romyJoinStep").replace("{join}", data.joinCode)));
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
