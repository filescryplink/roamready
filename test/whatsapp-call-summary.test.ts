import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  WHATSAPP_SUMMARY_AWAITING_REASON,
  WHATSAPP_SUMMARY_MAX_CHARS,
  WHATSAPP_SUMMARY_MAX_TEMPLATE_ATTEMPTS,
  cancelPendingWhatsAppSummaries,
  classifyOutboundWhatsAppSummary,
  classifyWhatsAppDeliveryError,
  emptyWhatsAppCallSummaryStore,
  fallbackCallSummary,
  fallbackOutboundCallSummary,
  formatOutboundWhatsAppCallSummary,
  formatWhatsAppCallSummary,
  mergeOutboundSummarySnapshot,
  nextTemplateRetryAt,
  outboundFinalSignalsComplete,
  outboundSummaryLanguage,
  parseCallSummaryCommand,
  parseWhatsAppCallSummaryStore,
  resolveOutboundWhatsAppSummaryRecipient,
  resolveWhatsAppSummaryRecipient,
  selectWhatsAppSummaryContentSid,
  shouldSkipWhatsAppSummary,
  whatsappDeliveryMode,
  whatsappOutboundSummaryPrompt,
  type OutboundSummarySnapshot,
} from "../src/whatsapp-call-summary";
import { emptyWhatsAppLinkStore } from "../src/whatsapp-link";
import { proxySendWhatsApp } from "../src/twilio-proxy";
import { sendWhatsApp } from "../src/twilio-numbers";

const links = emptyWhatsAppLinkStore();
links.bySub.owner = { phone: "84900000001", linkedAt: 1 };
links.bySub.other = { phone: "84900000002", linkedAt: 1 };
links.bySub.admin1 = { phone: "84900000003", linkedAt: 1 };
links.bySub.admin2 = { phone: "84900000004", linkedAt: 1 };

test("recipient: number owner wins; hotline picks one configured admin", () => {
  const input = {
    userNumbers: {
      owner: [{ phoneNumber: "+17822976262" }],
      other: [{ phoneNumber: "+14155550100" }],
    },
    users: [
      { sub: "owner", email: "owner@example.com" },
      { sub: "admin2", email: "second@example.com" },
      { sub: "admin1", email: "first@example.com" },
    ],
    adminEmailsCsv: "first@example.com,second@example.com",
    links,
  };
  assert.deepEqual(resolveWhatsAppSummaryRecipient({
    ...input, calledNumber: "+1 782 297 6262",
  }), { sub: "owner", phone: "84900000001", ownerKind: "number_owner" });
  assert.deepEqual(resolveWhatsAppSummaryRecipient({
    ...input, calledNumber: "+17473468686",
  }), { sub: "admin1", phone: "84900000003", ownerKind: "admin_hotline" });
  // Owner without a link never falls through to another account.
  const noOwnerLink = emptyWhatsAppLinkStore();
  noOwnerLink.bySub.admin1 = links.bySub.admin1;
  assert.equal(resolveWhatsAppSummaryRecipient({
    ...input, links: noOwnerLink, calledNumber: "+17822976262",
  }), null);
  // Hotline recorded under an unlinked admin can go to the next
  // configured admin with a link; missing called number cannot.
  assert.deepEqual(resolveWhatsAppSummaryRecipient({
    ...input,
    userNumbers: { admin1: [{ phoneNumber: "+17473468686" }] },
    links: (() => {
      const onlySecond = emptyWhatsAppLinkStore();
      onlySecond.bySub.admin2 = links.bySub.admin2;
      return onlySecond;
    })(),
    calledNumber: "+17473468686",
  }), { sub: "admin2", phone: "84900000004", ownerKind: "admin_hotline" });
  assert.equal(resolveWhatsAppSummaryRecipient({
    ...input, calledNumber: "",
  }), null);
});

test("skip only blocked/spam/expired with no caller interaction", () => {
  const base = {
    callSid: "CA1", startedAt: 0, endedAt: 1000, events: [],
  };
  assert.equal(shouldSkipWhatsAppSummary(base, "spam_cooldown"), "spam_cooldown");
  assert.equal(shouldSkipWhatsAppSummary(base, "blocked"), "blocked");
  assert.equal(shouldSkipWhatsAppSummary(base, "socket_closed"), "");
  assert.equal(shouldSkipWhatsAppSummary({
    ...base,
    events: [{
      kind: "transcript", speaker: "caller",
      text: "I need help with my booking please",
    }],
  }, "expired"), "");
});

test("fallback and format include full caller, called number, cap body", () => {
  const record = {
    callSid: "CA2",
    from: "+84912345678",
    maskedFrom: "+84•••••678",
    calledNumber: "+17473468686",
    startedAt: Date.UTC(2026, 11, 20, 11, 0),
    endedAt: Date.UTC(2026, 11, 20, 11, 1, 5),
    forwardedReason: "forward_human_request",
    events: [{
      kind: "transcript", speaker: "caller",
      text: "Em muốn đặt lịch ngày mai",
    }],
  };
  const fallback = fallbackCallSummary(record, "vi");
  assert.match(fallback, /đặt lịch/);
  const formatted = formatWhatsAppCallSummary({
    record, summary: "• ".repeat(1000), lang: "vi",
  });
  assert.ok(formatted.body.length <= WHATSAPP_SUMMARY_MAX_CHARS);
  assert.match(formatted.body, /\+84912345678/);
  assert.match(formatted.body, /\+17473468686/);
  // Generic template wording: direction lives in variable 4, the
  // title/labels never say inbound or called number.
  assert.match(formatted.body, /📞 Tóm tắt cuộc gọi RoamReady/);
  assert.match(formatted.body, /Liên hệ: \+84912345678/);
  assert.match(formatted.body, /Số RoamReady: \+17473468686/);
  assert.doesNotMatch(formatted.body, /cuộc gọi đến RoamReady|Số được gọi/);
  assert.equal(formatted.contentVariables["1"], "+84912345678");
  assert.equal(formatted.contentVariables["2"], "+17473468686");
  assert.match(formatted.contentVariables["4"], /^Cuộc gọi đến · /);
  assert.ok(formatted.contentVariables["4"].length <= 700);
  assert.ok(!/[\r\n\t]/.test(formatted.contentVariables["4"]));
  const empty = fallbackCallSummary({ ...record, events: [] }, "en");
  assert.match(empty, /forwarded/i);
});

test("24h window decision: freeform, template, blocked queue", () => {
  const now = 2_000_000_000_000;
  const sid = "HX" + "a".repeat(32);
  assert.equal(whatsappDeliveryMode({
    lastInboundAt: now - 60_000, now,
  }), "freeform");
  assert.equal(whatsappDeliveryMode({
    lastInboundAt: now - 25 * 3600_000, now, contentSid: sid,
  }), "template");
  assert.equal(whatsappDeliveryMode({
    lastInboundAt: now - 25 * 3600_000, now, contentSid: "bad",
  }), "blocked_window");
  assert.equal(whatsappDeliveryMode({ now }), "blocked_window");
});

test("opt-out commands do not swallow ordinary summary requests", () => {
  assert.equal(parseCallSummaryCommand("tắt tóm tắt cuộc gọi"), "disable");
  assert.equal(parseCallSummaryCommand("Bật tóm tắt cuộc gọi"), "enable");
  assert.equal(parseCallSummaryCommand("turn off call summaries"), "disable");
  assert.equal(parseCallSummaryCommand("turn on call summaries"), "enable");
  assert.equal(parseCallSummaryCommand("tóm tắt cuộc gọi hôm nay"), null);
  assert.equal(parseCallSummaryCommand("summary"), null);
});

test("store parsing bounds records and preserves claim status", () => {
  const store = parseWhatsAppCallSummaryStore({
    byCallSid: {
      CA1: {
        sub: "owner", phone: "+84900000001", status: "sent",
        body: "hello", attempts: 1, createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      bad: { status: "nope" },
    },
    enabledBySub: { owner: false, junk: "yes" },
    lastInboundByPhone: { "+84900000001": 123 },
  });
  assert.equal(store.byCallSid.CA1.status, "sent");
  assert.equal(store.byCallSid.bad, undefined);
  assert.equal(store.enabledBySub.owner, false);
  assert.equal(store.lastInboundByPhone["84900000001"], 123);
});

test("opt-out cancels queued summaries for that account only", () => {
  const store = emptyWhatsAppCallSummaryStore();
  const record = {
    callSid: "CA1", direction: "inbound" as const,
    sub: "owner", phone: "84900000001",
    status: "blocked_window" as const, lang: "en" as const, body: "summary",
    contentVariables: { "1": "x" }, attempts: 0,
    createdAt: 1, updatedAt: 1, nextAttemptAt: null,
    sentAt: null, messageSid: "", lastError: "", reason: "",
    outboundSnapshot: null, inboundSnapshot: null, claimToken: "",
  };
  store.byCallSid.CA1 = record;
  store.byCallSid.CA2 = { ...record, callSid: "CA2", sub: "other" };
  // One shared opt-out: a waiting outbound claim cancels too.
  store.byCallSid.CA3 = {
    ...record, callSid: "CA3", direction: "outbound" as const,
    status: "pending" as const, body: "",
    reason: WHATSAPP_SUMMARY_AWAITING_REASON,
    outboundSnapshot: outboundSnapshot({ callSid: "CA3" }),
  };
  assert.equal(cancelPendingWhatsAppSummaries(store, "owner", 2).length, 2);
  assert.equal(store.byCallSid.CA1.status, "skipped");
  assert.equal(store.byCallSid.CA1.body, "");
  assert.equal(store.byCallSid.CA3.status, "skipped");
  assert.equal(store.byCallSid.CA3.outboundSnapshot, null);
  assert.equal(store.byCallSid.CA2.status, "blocked_window");
});

test("template payload through proxy and direct fallback, no Body", async () => {
  const sid = "HX" + "b".repeat(32);
  let proxyPayload: Record<string, unknown> = {};
  const proxyResult = await proxySendWhatsApp(
    { LLM_PROXY_URL: "https://proxy.example/api/chat", LLM_PROXY_SECRET: "x" },
    {
      from: "+17473468686", to: "+84900000001",
      contentSid: sid, contentVariables: { "1": "+84912345678" },
    },
    async (_url, init) => {
      proxyPayload = JSON.parse(String(init?.body));
      return {
        status: 200,
        json: async () => ({ ok: true, sid: "SM1", status: "queued" }),
      } as Response;
    },
  );
  assert.equal(proxyResult.ok, true);
  assert.equal(proxyPayload.contentSid, sid);
  assert.equal(proxyPayload.body, undefined);

  let directBody = new URLSearchParams();
  const direct = await sendWhatsApp(
    { accountSid: "ACtest", authToken: "secret" },
    {
      from: "+17473468686", to: "+84900000001",
      contentSid: sid, contentVariables: { "1": "+84912345678" },
    },
    async (_url, init) => {
      directBody = new URLSearchParams(String(init?.body));
      return {
        status: 201,
        json: async () => ({ sid: "SM2", status: "queued" }),
      } as Response;
    },
  );
  assert.equal(direct.ok, true);
  assert.equal(directBody.get("ContentSid"), sid);
  assert.equal(directBody.get("Body"), null);
  assert.deepEqual(JSON.parse(directBody.get("ContentVariables")!), {
    "1": "+84912345678",
  });
});

test("worker wiring: both directions claim before send, shared queue", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  const eventAt = worker.indexOf('url.pathname === "/event"');
  const outboundAt = worker.indexOf("recordOutboundEvent(event)", eventAt);
  const summaryAt = worker.indexOf("enqueueInboundWhatsAppSummary", eventAt);
  assert.ok(outboundAt > eventAt && summaryAt > outboundAt);
  assert.match(worker, /WhatsAppSummaryQueue/);
  assert.match(worker, /scheduleWhatsAppSummaryProcessing/);
  assert.match(worker, /recordInbound\(langDigits\)/);
  assert.match(worker, /parseCallSummaryCommand\(text\)/);
  assert.match(worker, /WHATSAPP_CALL_SUMMARY_CONTENT_SID/);
  assert.match(worker, /call-summary-toggle/);
  // Outbound: Relay call_ended and terminal status callback both
  // enqueue, the CallSid claim dedupes, owner comes from the session.
  assert.ok(worker.split("enqueueOutboundWhatsAppSummary(snapshot)").length >= 3);
  assert.match(worker, /enqueueOutboundWhatsAppSummary/);
  assert.match(worker, /ownerSub: session\?\.sub/);
  assert.match(worker, /WHATSAPP_SUMMARY_AWAITING_REASON/);
  const queueSource = readFileSync("src/whatsapp-summary-queue.ts", "utf8");
  assert.match(queueSource, /classifyWhatsAppDeliveryError/);
  assert.match(queueSource, /WHATSAPP_SUMMARY_LLM_CONCURRENCY/);
  assert.match(queueSource, /WHATSAPP_SUMMARY_SEND_CONCURRENCY/);
  const app = readFileSync("public/app.js", "utf8");
  assert.match(app, /romyCallSummaryOn/);
  assert.match(app, /inbound and outbound summaries/);
  assert.match(app, /cuộc gọi đến & đi/);
  assert.match(app, /\/api\/whatsapp\/call-summary-toggle/);
  const docs = readFileSync("docs/whatsapp-call-summary-template.md", "utf8");
  assert.match(docs, /roamready_call_summary/);
  assert.match(docs, /Liên hệ: \{\{1\}\}/);
  assert.match(docs, /Contact: \{\{1\}\}/);
  assert.doesNotMatch(docs, /Số được gọi: \{\{|Called number: \{\{/);
});

test("template SID follows summary language, legacy fallback", () => {
  const vi = "HX" + "a".repeat(32);
  const en = "HX" + "b".repeat(32);
  assert.equal(selectWhatsAppSummaryContentSid("vi", { legacy: vi, en }), vi);
  assert.equal(selectWhatsAppSummaryContentSid("en", { legacy: vi, en }), en);
  // Only one template configured yet: English still delivers.
  assert.equal(selectWhatsAppSummaryContentSid("en", { legacy: vi }), vi);
  assert.equal(selectWhatsAppSummaryContentSid("vi", { en }), undefined);
  assert.equal(selectWhatsAppSummaryContentSid("en", {}), undefined);
  // Old stored records without lang infer it from the title.
  const store = parseWhatsAppCallSummaryStore({ byCallSid: {
    CAvi: { sub: "o", phone: "84900000001", status: "blocked_window",
      body: "📞 Tóm tắt cuộc gọi đến RoamReady" },
    CAen: { sub: "o", phone: "84900000001", status: "blocked_window",
      body: "📞 RoamReady inbound call summary", lang: "en" },
  }});
  assert.equal(store.byCallSid.CAvi.lang, "vi");
  assert.equal(store.byCallSid.CAen.lang, "en");
});

function outboundSnapshot(
  overrides: Partial<OutboundSummarySnapshot> = {},
): OutboundSummarySnapshot {
  return {
    callSid: "CAout1",
    campaignId: "camp-1",
    campaignName: "Nhắc lịch tháng 12",
    campaignPurpose: "nhắc lịch hẹn",
    ownerSub: "owner",
    consentConfirmedBy: "",
    contactName: "Nguyen A",
    contactPhone: "+84912345678",
    contactLanguage: "vi-VN",
    contactPurpose: "",
    fromNumber: "+17473468686",
    attempt: 1,
    contactStatus: "completed",
    lastStatus: "completed",
    answeredBy: "human",
    durationSeconds: 65,
    startedAt: Date.UTC(2026, 11, 20, 11, 0),
    endedAt: Date.UTC(2026, 11, 20, 11, 1, 5),
    relayEndedAt: Date.UTC(2026, 11, 20, 11, 1, 5),
    statusTerminalAt: Date.UTC(2026, 11, 20, 11, 1, 6),
    transcript: [
      { speaker: "agent", text: "Em chào mình, em là Romy.", at: 1 },
      { speaker: "contact", text: "Anh xác nhận lịch ngày mai nhé", at: 2 },
      { speaker: "agent", text: "Dạ em ghi nhận ạ.", at: 3 },
    ],
    ...overrides,
  };
}

test("outbound recipient: campaign owner only, legacy admin fallback", () => {
  const users = [
    { sub: "owner", email: "owner@example.com" },
    { sub: "other", email: "other@example.com" },
    { sub: "admin2", email: "second@example.com" },
    { sub: "admin1", email: "first@example.com" },
  ];
  const input = {
    users, adminEmailsCsv: "first@example.com,second@example.com", links,
  };
  assert.deepEqual(resolveOutboundWhatsAppSummaryRecipient({
    ...input, ownerSub: "owner",
  }), { sub: "owner", phone: "84900000001", ownerKind: "campaign_owner" });
  // Known owner without a link never falls through to admin/other.
  const noOwnerLink = emptyWhatsAppLinkStore();
  noOwnerLink.bySub.admin1 = links.bySub.admin1;
  noOwnerLink.bySub.other = links.bySub.other;
  assert.equal(resolveOutboundWhatsAppSummaryRecipient({
    ...input, links: noOwnerLink, ownerSub: "owner",
  }), null);
  // Disabled or unknown owner: no summary, no admin fall-through.
  assert.equal(resolveOutboundWhatsAppSummaryRecipient({
    ...input, ownerSub: "owner",
    users: users.map((u) => u.sub === "owner" ? { ...u, disabled: true } : u),
  }), null);
  assert.equal(resolveOutboundWhatsAppSummaryRecipient({
    ...input, ownerSub: "ghost",
  }), null);
  // Legacy campaign: first configured admin with a link, preferring
  // the admin who confirmed consent when configured and linked.
  assert.deepEqual(resolveOutboundWhatsAppSummaryRecipient({
    ...input, ownerSub: "",
  }), { sub: "admin1", phone: "84900000003", ownerKind: "admin_fallback" });
  assert.deepEqual(resolveOutboundWhatsAppSummaryRecipient({
    ...input, ownerSub: "", consentConfirmedBy: "second@example.com",
  }), { sub: "admin2", phone: "84900000004", ownerKind: "admin_fallback" });
  // A non-admin consent email is never used as the fallback.
  assert.deepEqual(resolveOutboundWhatsAppSummaryRecipient({
    ...input, ownerSub: "", consentConfirmedBy: "other@example.com",
  }), { sub: "admin1", phone: "84900000003", ownerKind: "admin_fallback" });
});

test("outbound classify: answered only, skip unanswered, wait for finals", () => {
  const answered = outboundSnapshot();
  assert.equal(outboundFinalSignalsComplete(answered), true);
  assert.deepEqual(classifyOutboundWhatsAppSummary(answered, true),
    { action: "send", kind: "conversation", reason: "answered_conversation" });
  for (const status of ["busy", "no_answer", "failed", "canceled"]) {
    const snap = outboundSnapshot({
      callSid: "CA" + status, contactStatus: status === "no_answer" ? "retry" : status,
      lastStatus: status, answeredBy: "", durationSeconds: 0,
      relayEndedAt: null, transcript: [],
    });
    assert.equal(classifyOutboundWhatsAppSummary(snap, false).action, "skip", status);
    assert.equal(classifyOutboundWhatsAppSummary(snap, true).action, "skip", status);
  }
  // Retry attempt that answers is a new CallSid and sends its own.
  const retryAnswered = outboundSnapshot({ callSid: "CAretry2", attempt: 2 });
  assert.equal(classifyOutboundWhatsAppSummary(retryAnswered, true).action, "send");
  // Voicemail/AMD outcome sends a short fallback, once ended.
  const voicemail = outboundSnapshot({
    contactStatus: "voicemail", answeredBy: "machine_end_beep",
    durationSeconds: 9,
    transcript: [{ speaker: "agent", text: "Em chào mình", at: 1 }],
  });
  assert.deepEqual(classifyOutboundWhatsAppSummary(voicemail, true),
    { action: "send", kind: "voicemail", reason: "voicemail_amd" });
  assert.equal(classifyOutboundWhatsAppSummary(
    { ...voicemail, relayEndedAt: null, statusTerminalAt: null,
      contactStatus: "in_progress", lastStatus: "answered" }, false).action,
    "wait");
  // Opted out during the call still summarizes for the owner.
  assert.equal(classifyOutboundWhatsAppSummary(outboundSnapshot({
    contactStatus: "opted_out",
    transcript: [{ speaker: "contact", text: "Đừng gọi nữa", at: 1 }],
  }), true).action, "send");
  // Human answered, no speech: sustained call sends fallback,
  // instant hangup skips; both wait until final signals settle.
  const silent = outboundSnapshot({
    durationSeconds: 40,
    transcript: [{ speaker: "agent", text: "Em chào mình", at: 1 }],
  });
  assert.equal(classifyOutboundWhatsAppSummary(silent, false).action, "wait");
  assert.equal(classifyOutboundWhatsAppSummary(silent, true).action, "send");
  const instant = { ...silent, durationSeconds: 3 };
  assert.equal(classifyOutboundWhatsAppSummary(instant, false).action, "wait");
  assert.deepEqual(classifyOutboundWhatsAppSummary(instant, true),
    { action: "skip", reason: "no_conversation" });
  // Conversation transcript but call not ended yet: wait, not early.
  assert.equal(classifyOutboundWhatsAppSummary(outboundSnapshot({
    contactStatus: "in_progress", lastStatus: "answered",
    relayEndedAt: null, statusTerminalAt: null,
  }), false).action, "wait");
});

test("outbound format vi/en: direction, campaign, contact, generic vars", () => {
  const vi = formatOutboundWhatsAppCallSummary({
    snapshot: outboundSnapshot(),
    summary: "• Liên hệ xác nhận lịch ngày mai.\n• Việc tiếp theo: gửi nhắc hẹn.",
    lang: "vi",
  });
  assert.match(vi.body, /📞 Tóm tắt cuộc gọi RoamReady/);
  assert.match(vi.body, /Liên hệ: Nguyen A \+84912345678/);
  assert.match(vi.body, /Số RoamReady: \+17473468686/);
  assert.match(vi.body, /Chiến dịch: Nhắc lịch tháng 12/);
  assert.match(vi.body, /Kết quả: Cuộc gọi đi · Đã bắt máy và trò chuyện\./);
  assert.doesNotMatch(vi.body, /cuộc gọi đến|Số được gọi/);
  assert.equal(vi.contentVariables["1"], "Nguyen A +84912345678");
  assert.equal(vi.contentVariables["2"], "+17473468686");
  assert.match(vi.contentVariables["3"], /20\/12\/2026/);
  assert.match(vi.contentVariables["4"],
    /^Cuộc gọi đi · Nhắc lịch tháng 12 · Đã bắt máy và trò chuyện\. · /);
  assert.ok(vi.contentVariables["4"].length <= 700);
  assert.ok(!/[\r\n\t]/.test(vi.contentVariables["4"]));

  const en = formatOutboundWhatsAppCallSummary({
    snapshot: outboundSnapshot({
      contactName: "US Customer", contactPhone: "+14155550123",
      campaignName: "December reminders", contactLanguage: "en-US",
    }),
    summary: "• ".repeat(1000),
    lang: "en",
  });
  assert.ok(en.body.length <= WHATSAPP_SUMMARY_MAX_CHARS);
  assert.match(en.body, /📞 RoamReady call summary/);
  assert.match(en.body, /Contact: US Customer \+14155550123/);
  assert.match(en.body, /Campaign: December reminders/);
  assert.match(en.body, /Outcome: Outbound call · Answered and had a conversation\./);
  assert.match(en.contentVariables["4"], /^Outbound call · December reminders · /);
  assert.ok(en.contentVariables["4"].length <= 700);

  const prompt = whatsappOutboundSummaryPrompt(outboundSnapshot(), "vi");
  assert.match(prompt, /exact language the contact spoke/);
  assert.match(prompt, /Contact: Anh xác nhận lịch/);
  assert.match(prompt, /2-4/);
  assert.match(fallbackOutboundCallSummary(outboundSnapshot({
    contactStatus: "voicemail", answeredBy: "machine_start",
  }), "vi"), /hộp thư thoại/);
  assert.match(fallbackOutboundCallSummary(outboundSnapshot({
    contactStatus: "opted_out",
  }), "en"), /do not call/i);
  assert.match(fallbackOutboundCallSummary(outboundSnapshot(), "vi"),
    /xác nhận lịch ngày mai/);
});

test("outbound language: contact language, then owner WhatsApp, then country", () => {
  assert.equal(outboundSummaryLanguage({
    whatsappLang: "en", contactLanguage: "vi-VN",
    contactPhone: "+84912345678",
  }), "vi");
  assert.equal(outboundSummaryLanguage({
    whatsappLang: "fr", contactLanguage: "vi-VN",
  }), "vi");
  assert.equal(outboundSummaryLanguage({
    contactLanguage: "fr-FR", contactPhone: "+84912345678",
  }), "en");
  assert.equal(outboundSummaryLanguage({
    contactPhone: "+84912345678",
  }), "vi");
  assert.equal(outboundSummaryLanguage({
    contactPhone: "+14155550123",
  }), "en");
});

test("outbound snapshot merge: fresh grows, retry attempt never rewrites", () => {
  const stored = outboundSnapshot({
    durationSeconds: 30, answeredBy: "", statusTerminalAt: null,
    transcript: [{ speaker: "agent", text: "hi", at: 1 }],
  });
  const fresh = outboundSnapshot({ durationSeconds: 65 });
  const merged = mergeOutboundSummarySnapshot(stored, fresh);
  assert.equal(merged.durationSeconds, 65);
  assert.equal(merged.answeredBy, "human");
  assert.equal(merged.transcript.length, 3);
  assert.equal(outboundFinalSignalsComplete(merged), true);
  const retry = outboundSnapshot({ callSid: "CAother", durationSeconds: 999 });
  assert.equal(mergeOutboundSummarySnapshot(stored, retry), stored);
  // Store round-trip keeps the waiting claim + snapshot, bounded.
  const store = parseWhatsAppCallSummaryStore({ byCallSid: {
    CAout1: {
      direction: "outbound", sub: "owner", phone: "84900000001",
      status: "pending", lang: "vi", body: "",
      reason: WHATSAPP_SUMMARY_AWAITING_REASON,
      createdAt: Date.now(), updatedAt: Date.now(),
      outboundSnapshot: outboundSnapshot(),
    },
  }});
  assert.equal(store.byCallSid.CAout1.direction, "outbound");
  assert.equal(store.byCallSid.CAout1.outboundSnapshot?.contactPhone,
    "+84912345678");
});

test("template pending/rejected errors queue with bounded backoff", () => {
  assert.equal(classifyWhatsAppDeliveryError({
    mode: "template", twilioCode: 63051,
  }), "blocked_window");
  assert.equal(classifyWhatsAppDeliveryError({
    mode: "template",
  }), "blocked_window");
  assert.equal(classifyWhatsAppDeliveryError({
    mode: "freeform", twilioCode: 63016,
  }), "blocked_window");
  assert.equal(classifyWhatsAppDeliveryError({
    mode: "freeform", twilioCode: 21211,
  }), "permanent");
  const now = 1_000_000;
  assert.equal(nextTemplateRetryAt(1, now), now + 5 * 60_000);
  assert.ok(nextTemplateRetryAt(3, now)! > nextTemplateRetryAt(2, now)!);
  assert.equal(
    nextTemplateRetryAt(WHATSAPP_SUMMARY_MAX_TEMPLATE_ATTEMPTS, now), null);
});
