import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  applyEmailEvents,
  applyRecipientStatuses,
  buildResendRecord,
  campaignAlreadyRecorded,
  campaignContent,
  campaignRecipients,
  ensureCampaignContent,
  campaignReport,
  campaignTag,
  filterSuppressed,
  pacingPlan,
  parseEmailEvents,
  quotaRemaining,
  sanitizeEmailSettings,
  vnDateKey,
  nextVnMidnight,
  chunkRecipients,
  dedupeRecipients,
  emailTextToHtml,
  emailTextWithWhatsAppFooter,
  EMAIL_WHATSAPP_URL,
  parsePastedRecipients,
  parseRecipientCsv,
  sanitizeEmailCampaign,
  setCampaignStarred,
  unopenedRecipients,
  validEmailCampaignId,
  EmailCampaignRecord,
} from "../src/email-sender";

test("CSV with header: email required, name optional, dupes removed", () => {
  const parsed = parseRecipientCsv(
    "name,email,note\n" +
    "Jane Doe,jane@example.com,vip\n" +
    '"Smith, John",john@example.com,\n' +
    "Jane Again,JANE@example.com,dup\n" +
    "Bad Row,not-an-email,\n" +
    ",noname@example.com,\n",
  );
  assert.equal(parsed.total, 5);
  assert.equal(parsed.invalid, 1);
  assert.equal(parsed.duplicates, 1);
  assert.deepEqual(parsed.recipients, [
    { email: "jane@example.com", name: "Jane Doe" },
    { email: "john@example.com", name: "Smith, John" },
    { email: "noname@example.com", name: "" },
  ]);
});

test("CSV without header finds the email cell per row", () => {
  const parsed = parseRecipientCsv(
    "a@example.com,Alice\nBob,bob@example.com\ngarbage row\n",
  );
  assert.equal(parsed.invalid, 1);
  assert.deepEqual(parsed.recipients, [
    { email: "a@example.com", name: "Alice" },
    { email: "bob@example.com", name: "Bob" },
  ]);
});

test("pasted recipients support Name <email> and dedupe", () => {
  const parsed = parsePastedRecipients(
    "Jane <jane@example.com>\njohn@example.com\njane@example.com\nnope\n",
  );
  assert.equal(parsed.invalid, 1);
  assert.equal(parsed.duplicates, 1);
  assert.equal(parsed.recipients.length, 2);
  assert.equal(parsed.recipients[0].name, "Jane");
});

test("dedupe keeps first non-empty name", () => {
  const { recipients, duplicates } = dedupeRecipients([
    { email: "a@example.com", name: "" },
    { email: "A@example.com", name: "Alice" },
    { email: "bad", name: "X" },
  ]);
  assert.equal(duplicates, 1);
  assert.deepEqual(recipients, [{ email: "a@example.com", name: "Alice" }]);
});

const baseCampaign = {
  campaignId: "sender-test1234",
  fromName: "RoamReady",
  fromAddress: "contact@roamready.cv",
  subject: "Hello {{name}}",
  bodyText: "Hi {{name}},\n\nWelcome.",
  recipients: [{ email: "jane@example.com", name: "Jane" }],
  testOnly: false,
};

test("sanitize accepts a valid campaign", () => {
  const verdict = sanitizeEmailCampaign(baseCampaign);
  assert.equal(verdict.ok, true);
  if (verdict.ok) assert.equal(verdict.campaign.recipients.length, 1);
});

test("sanitize rejects non-roamready.cv from domain", () => {
  const verdict = sanitizeEmailCampaign({
    ...baseCampaign, fromAddress: "contact@gmail.com",
  });
  assert.equal(verdict.ok, false);
  if (!verdict.ok) assert.match(verdict.error, /roamready\.cv/);
});

test("sanitize rejects empty subject/body and no recipients", () => {
  assert.equal(sanitizeEmailCampaign({ ...baseCampaign, subject: " " }).ok, false);
  assert.equal(sanitizeEmailCampaign({ ...baseCampaign, bodyText: "" }).ok, false);
  assert.equal(sanitizeEmailCampaign({ ...baseCampaign, recipients: [] }).ok, false);
  assert.equal(sanitizeEmailCampaign({ ...baseCampaign, campaignId: "x" }).ok, false);
});

test("sanitize caps recipients at 1000 and test send at one", () => {
  const many = Array.from({ length: 1001 }, (_, i) => ({
    email: `user${i}@example.com`, name: "",
  }));
  assert.equal(sanitizeEmailCampaign({ ...baseCampaign, recipients: many }).ok, false);
  assert.equal(sanitizeEmailCampaign({
    ...baseCampaign, testOnly: true,
    recipients: [...baseCampaign.recipients, { email: "b@example.com", name: "" }],
  }).ok, false);
});

test("campaign dedupe: stored record wins, garbage ignored", () => {
  const record = {
    id: "sender-test1234", status: "sent", count: 1, sent: 1, failed: 0,
    testOnly: false, subject: "Hi", createdAt: 1, updatedAt: 2, operationIds: [],
  };
  assert.deepEqual(campaignAlreadyRecorded(record), record);
  assert.equal(campaignAlreadyRecorded(null), null);
  assert.equal(campaignAlreadyRecorded({ nope: true }), null);
});

test("chunks of 100 and text-to-html keeps {{name}} placeholder", () => {
  assert.deepEqual(chunkRecipients([1, 2, 3], 2), [[1, 2], [3]]);
  const html = emailTextToHtml("Hi {{name}},\nline2\n\n<script>x</script>");
  assert.match(html, /\{\{name\}\}/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<br>/);
  assert.match(html, /src="https:\/\/roamready\.cv\/logo-full\.png" alt="RoamReady"/);
  assert.match(html, /max-width:600px/);
  assert.match(html, /contact@roamready\.cv/);
  const htmlBody = emailTextToHtml("<p>Hi {{name}}</p>");
  assert.match(htmlBody, /<p>Hi \{\{name\}\}<\/p>/);
  assert.match(htmlBody, /logo-full\.png/);
});

test("every Sender email carries fixed WhatsApp 6868 chat link", async () => {
  // HTML button, untracked and click-tracked variants.
  const plain = emailTextToHtml("Hi {{name}}");
  // Compact design: WhatsApp logo + number only, no big button.
  assert.match(plain,
    /<img src="https:\/\/roamready\.cv\/whatsapp-icon\.png" width="18" height="18" alt="WhatsApp"[^>]*> \+1 930 200 6868/);
  assert.doesNotMatch(plain, /Chat on WhatsApp|Tap to connect/);
  assert.ok(plain.includes('href="' + EMAIL_WHATSAPP_URL + '"'));
  const tracked = emailTextToHtml("Hi {{name}}", "sender-abc123");
  // Lee chose click counting: WhatsApp link is click-tracked like
  // every other link, accepting Android taps land on WhatsApp Web.
  assert.match(tracked,
    /api\/email-click\?c=sender-abc123&e=\{\{ rcpt[^"]*u=https%3A%2F%2Fwa\.me%2F19302006868/);
  assert.doesNotMatch(tracked, /clicktracking/);
  // Plain-text footer, exactly once even when re-applied.
  const text = emailTextWithWhatsAppFooter("Hi {{name}}, welcome.");
  assert.match(text, /WhatsApp: \+1 930 200 6868/);
  assert.ok(text.endsWith(EMAIL_WHATSAPP_URL));
  assert.equal(emailTextWithWhatsAppFooter(text), text);
  assert.equal(text.split("wa.me/19302006868").length - 1, 1);
  // Worker sends the footer text part for every campaign path and
  // the Sender tab tells the admin the link is automatic.
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(worker, /emailTextWithWhatsAppFooter\(pending\.bodyText\)/);
  assert.match(worker, /bodyText, bodyHtml, recipients: chunk/);
  const html = await readFile("public/dashboard.html", "utf8");
  const app = await readFile("public/app.js", "utf8");
  assert.match(html, /fixed WhatsApp chat link \(\+1 930 200 6868\)/);
  assert.match(app, /link chat WhatsApp cố định \(\+1 930 200 6868\)/);
});

test("dashboard Sender subtab markup, endpoint and mobile styles wired", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  for (const id of ["email-subtab-leads", "email-subtab-sender",
    "sender-csv-file", "sender-paste", "sender-subject", "sender-body",
    "sender-test", "sender-send", "sender-preview"]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(html, /accept="\.csv,text\/csv"/);
  assert.match(html, /value="contact@roamready\.cv"/);
  assert.match(js, /\/api\/admin\/email-sender\/send/);
  assert.match(js, /senderConfirm/);
  // Bulk-send confirmation is an in-page modal, never native
  // window.confirm (auto-dismissed by Chrome/automation 22/12/2026,
  // so the campaign never sent).
  const senderStart = js.indexOf("Setting > Email > Sender");
  const senderBlock = js.slice(senderStart,
    js.indexOf("const REPORTS_PAGE_SIZE", senderStart));
  assert.ok(senderStart > 0 && senderBlock.length > 1000);
  assert.ok(!senderBlock.includes("window.confirm("),
    "sender flow has no native confirm");
  assert.match(senderBlock, /senderConfirmDialog\(recipients\.length, cost\)/);
  assert.match(senderBlock, /refreshSenderQuota\(\)/);
  assert.match(senderBlock, /e\.key === "Escape"/);
  assert.match(senderBlock, /confirmBtn\.focus\(\)/);
  assert.match(senderBlock, /senderConfirmQuota/);
  assert.match(senderBlock, /senderConfirmAutoOn/);
  assert.match(senderBlock, /senderConfirmAutoOff/);
  // campaignId is minted only after confirmation (exactly-once).
  assert.ok(senderBlock.indexOf("senderConfirmDialog(recipients.length")
    < senderBlock.indexOf("campaignId: senderCampaignId()"));
  for (const id of ["sender-confirm", "sender-confirm-dialog",
    "sender-confirm-text", "sender-confirm-quota", "sender-confirm-auto",
    "sender-confirm-cancel", "sender-confirm-send"]) {
    assert.ok(html.includes(id), id);
  }
  assert.match(html, /role="dialog" aria-modal="true"/);
  assert.match(js, /"senderConfirmAction": "Confirm send"/);
  assert.match(js, /"senderConfirmAction": "Xác nhận gửi"/);
  assert.match(js, /"senderCancel": "Hủy"/);
  assert.match(css, /\.sender-confirm\{position:fixed/);
  assert.match(css, /\.sender-confirm\[hidden\]\{display:none\}/);
  assert.match(css, /\.sender-confirm-actions/);
  assert.match(css, /\.sender-actions\{position:sticky/);
  assert.match(worker, /\/admin\/email-sender\/send/);
  assert.match(worker, /emailCampaign:/);
});

test("events aggregate unique opens and open rate", () => {
  const record: any = { id: "sender-abc", status: "sent", count: 4, sent: 4,
    failed: 0, testOnly: false, subject: "Hi", createdAt: 1, updatedAt: 1,
    operationIds: [], recipientStates: {} };
  const events = parseEmailEvents([
    { email: "a@x.com", event: "delivered", campaign: "sender-abc" },
    { email: "a@x.com", event: "open", campaign: "sender-abc" },
    { email: "a@x.com", event: "open", campaign: "sender-abc" },
    { email: "b@x.com", event: "delivered", tags: { campaign: "sender-abc" } },
    { email: "c@x.com", event: "bounce", campaign: "sender-abc" },
    { email: "d@x.com", event: "spamreport", campaign: "sender-abc" },
    { email: "bad", event: "open" },
  ]);
  const suppress = applyEmailEvents(record, events);
  assert.deepEqual(suppress.sort(), ["c@x.com", "d@x.com"]);
  const report = campaignReport(record);
  assert.equal(report.delivered, 2);
  assert.equal(report.openedUnique, 1);
  assert.equal(report.opensTotal, 2);
  assert.equal(report.openRate, 50);
  assert.equal(report.bounced, 1);
  assert.equal(report.spam, 1);
});

test("status listing merge is idempotent for opens", () => {
  const record: any = { id: "x", status: "sent", count: 1, sent: 1, failed: 0,
    testOnly: true, subject: "t", createdAt: 1, updatedAt: 1,
    operationIds: [], recipientStates: {} };
  applyRecipientStatuses(record, [{ email: "a@x.com", status: "OPENED" }]);
  applyRecipientStatuses(record, [{ email: "a@x.com", status: "OPENED" }]);
  assert.equal(campaignReport(record).opensTotal, 1);
  assert.equal(campaignReport(record).openRate, 100);
});

test("suppression exclusion and short campaign tag", () => {
  const { sendable, skipped } = filterSuppressed(
    [{ email: "a@x.com", name: "" }, { email: "b@x.com", name: "" }],
    { "b@x.com": { reason: "bounce" } });
  assert.equal(sendable.length, 1);
  assert.equal(skipped, 1);
  assert.ok(campaignTag("sender-" + "a".repeat(60)).length <= 25);
});

test("Reports subtab wired in dashboard", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const app = await readFile("public/app.js", "utf8");
  assert.match(html, /data-email-subtab="reports"/);
  assert.match(html, /id="reports-list"/);
  assert.match(app, /\/api\/admin\/email-sender\/reports/);
  assert.match(app, /"emailTabReports": "Báo cáo"/);
});

test("settings caps, quota math, pacing plan, VN date", () => {
  const settings = sanitizeEmailSettings(
    { batchSize: 500, delaySeconds: 999, dailyLimit: 99999, hourlyLimit: -1 });
  assert.deepEqual(settings,
    { batchSize: 100, delaySeconds: 120, dailyLimit: 3900, hourlyLimit: 0 });
  assert.equal(quotaRemaining(
    { batchSize: 50, delaySeconds: 10, dailyLimit: 100, hourlyLimit: 0 }, 130), 0);
  assert.equal(quotaRemaining(
    { batchSize: 50, delaySeconds: 10, dailyLimit: 100, hourlyLimit: 20 },
    10, 15), 5);
  assert.deepEqual(pacingPlan(120,
    { batchSize: 50, delaySeconds: 10, dailyLimit: 100, hourlyLimit: 0 }),
    { batches: 3, totalDelaySeconds: 20 });
  // 2026-12-22T17:30Z = 2026-12-23 00:30 in Vietnam
  assert.equal(vnDateKey(Date.UTC(2026, 11, 22, 17, 30)), "2026-12-23");
});

test("schedule must be future; past rejected", () => {
  const base = { campaignId: "sender-test1234",
    fromAddress: "contact@roamready.cv", subject: "Hi", bodyText: "Hello",
    recipients: [{ email: "a@x.com", name: "" }], testOnly: false };
  assert.equal(sanitizeEmailCampaign(
    { ...base, scheduledAt: Date.now() - 1000 }).ok, false);
  const ok = sanitizeEmailCampaign(
    { ...base, scheduledAt: Date.now() + 3600_000 });
  assert.equal(ok.ok, true);
});

test("tracking pixel + click rewrite only with campaign tag", () => {
  const plain = emailTextToHtml("Hi {{name}}");
  assert.doesNotMatch(plain, /email-open|email-click/);
  const tracked = emailTextToHtml(
    '<p>Hi {{name}} <a href="https://example.com/x?a=1">go</a></p>',
    "sender-abc123");
  assert.match(tracked, /api\/email-open\?c=sender-abc123&e=\{\{ rcpt/);
  assert.match(tracked, /api\/email-click\?c=sender-abc123&e=/);
  assert.match(tracked, /u=https%3A%2F%2Fexample\.com%2Fx%3Fa%3D1/);
  assert.match(tracked, /u=https%3A%2F%2Froamready\.cv/);
});

test("bare URL in plain-text body becomes tracked click link", () => {
  const html = emailTextToHtml(
    "Hi {{name}}, click https://roamready.cv/pricing?a=1&b=2.",
    "sender-abc123");
  assert.match(html, /api\/email-click\?c=sender-abc123&e=\{\{ rcpt/);
  assert.match(html,
    /u=https%3A%2F%2Froamready\.cv%2Fpricing%3Fa%3D1%26b%3D2/);
  assert.doesNotMatch(html, /href="https:\/\/roamready\.cv\/pricing/);
});

test("CLICKED status merges as delivered+opened+clicked once", () => {
  const record: any = { id: "x", status: "sent", count: 1, sent: 1, failed: 0,
    testOnly: true, subject: "t", createdAt: 1, updatedAt: 1,
    operationIds: [], recipientStates: {} };
  applyRecipientStatuses(record, [{ email: "a@x.com", status: "CLICKED" }]);
  applyRecipientStatuses(record, [{ email: "a@x.com", status: "CLICKED" }]);
  const report = campaignReport(record);
  assert.equal(report.delivered, 1);
  assert.equal(report.openedUnique, 1);
  assert.equal(report.clickedUnique, 1);
  assert.equal(report.clickRate, 100);
});

test("Reports pagination always visible (10/page, prev/next, total)", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const app = await readFile("public/app.js", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(html, /id="reports-pagination"[^>]*data-i18n-aria="reportsPaginationAria"/);
  assert.doesNotMatch(html, /id="reports-pagination"[^>]*\shidden(?:\s|>)/);
  assert.match(app, /REPORTS_PAGE_SIZE = 10/);
  assert.match(app, /pager\.hidden = false/);
  assert.doesNotMatch(app, /pager\.hidden = reportsAll\.length <= REPORTS_PAGE_SIZE/);
  assert.match(app, /reportsPrev/);
  assert.match(app, /reportsNext/);
  assert.match(app, /disabled: reportsPage <= 1/);
  assert.match(app, /disabled: reportsPage >= pages/);
  assert.match(app, /"reportsPage": "Page \{page\}\/\{pages\} · \{total\} campaigns"/);
  assert.match(app, /"reportsPage": "Trang \{page\}\/\{pages\} · \{total\} chiến dịch"/);
  assert.match(worker, /\/api\/email-open/);
  assert.match(worker, /\/api\/email-click/);
});

test("next-day continuation: VN midnight, report fields, toggle wiring", async () => {
  // 2026-12-22 16:39 VN = 09:39 UTC -> next VN midnight 2026-12-23 00:00:30 VN
  const now = Date.UTC(2026, 11, 22, 9, 39, 0);
  assert.equal(nextVnMidnight(now), Date.UTC(2026, 11, 22, 17, 0, 30));
  // just after VN midnight -> following midnight
  assert.equal(nextVnMidnight(Date.UTC(2026, 11, 22, 17, 1, 0)),
    Date.UTC(2026, 11, 23, 17, 0, 30));
  const record: any = { id: "q1", status: "queued", count: 150, sent: 100,
    failed: 0, testOnly: false, subject: "s", createdAt: now, updatedAt: now,
    operationIds: [], recipientStates: {}, scheduledAt: nextVnMidnight(now),
    pending: { fromName: "RoamReady", fromAddress: "contact@roamready.cv",
      bodyText: "hi", recipients: [{ email: "a@x.com", name: "" }] } };
  const report = campaignReport(record);
  assert.equal(report.pendingCount, 1);
  assert.equal(report.autoContinue, true); // default ON
  assert.equal(report.nextSendAt, nextVnMidnight(now));
  record.autoContinue = false;
  assert.equal(campaignReport(record).autoContinue, false);
  // quota-blocked state
  assert.equal(quotaRemaining(
    sanitizeEmailSettings({ dailyLimit: 100 }), 100), 0);
  const app = await readFile("public/app.js", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(app, /reportsDailyLimit/);
  assert.match(app, /Đã đạt giới hạn ngày/);
  assert.match(app, /reportsSendTomorrow/);
  assert.match(app, /reportsSendNow/);
  // Icon actions with hover/focus tooltips (Lee 22/12/2026)
  const css = await readFile("public/styles.css", "utf8");
  for (const icon of ["tomorrow", "now", "repeat", "repeatOff", "limit", "cancel"]) {
    assert.match(app, new RegExp(icon + ":"));
  }
  assert.match(app, /report-icon-btn/);
  assert.match(app, /report-limit-badge/);
  assert.match(app, /badge\.dataset\.tooltip = noteText/);
  assert.match(app, /b\.setAttribute\("aria-label", label\)/);
  assert.match(app, /cancel\.dataset\.tooltip =/);
  assert.match(app, /reportsQuotaGone/);
  assert.match(css, /\.report-icon-btn\[data-tooltip\]::after/);
  assert.match(css, /:hover::after/);
  assert.match(css, /:focus-visible::after/);
  assert.match(css, /min-width:40px;min-height:40px/);
  assert.match(app, /quotaGone/);
  assert.match(app, /email-sender\/continue/);
  assert.match(worker, /email-sender\/continue/);
  assert.match(worker, /quotaExhausted: true/);
  assert.match(worker, /autoContinue === false\) continue/);
  assert.match(worker, /nextVnMidnight\(Date\.now\(\)\)/);
});

test("Auto toggle wires autoContinue on/off; scheduled always on", async () => {
  const base = { campaignId: "camp-auto-1", fromName: "RoamReady",
    fromAddress: "contact@roamready.cv", subject: "s", bodyText: "hi",
    recipients: [{ email: "a@x.com", name: "" }], testOnly: false };
  const on = sanitizeEmailCampaign({ ...base, autoContinue: true });
  assert.equal(on.ok && on.campaign.autoContinue, true);
  const off = sanitizeEmailCampaign({ ...base, autoContinue: false });
  assert.equal(off.ok && off.campaign.autoContinue, false);
  const sched = sanitizeEmailCampaign({ ...base, autoContinue: false,
    scheduledAt: Date.now() + 3600_000 });
  assert.equal(sched.ok && sched.campaign.autoContinue, true);
  const app = await readFile("public/app.js", "utf8");
  assert.match(app, /const autoContinue = \$\("sender-auto"\)\.checked/);
  assert.match(app, /Tự gửi \+ gửi tiếp ngày mai/);
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(worker, /autoContinue: campaign\.autoContinue/);
});

test("metric icons open recipient popup; endpoint filters by status", async () => {
  const record: any = { id: "m1", status: "queued", count: 5, sent: 4,
    failed: 1, testOnly: false, subject: "Hi", createdAt: 1, updatedAt: 1,
    operationIds: [],
    recipients: [
      { email: "open@x.com", name: "Open Co" },
      { email: "click@x.com", name: "Click Co" },
      { email: "bounce@x.com", name: "" },
      { email: "wait@x.com", name: "Wait Co" },
      { email: "fail@x.com", name: "" }],
    recipientStates: {
      "open@x.com": { sent: true, delivered: true, opens: 2 },
      "click@x.com": { sent: true, delivered: true, opens: 1, clicks: 1 },
      "bounce@x.com": { sent: true, bounced: true },
      "fail@x.com": { failed: true } },
    pending: { fromName: "RoamReady",
      fromAddress: "contact@roamready.cv", bodyText: "hi",
      recipients: [{ email: "wait@x.com", name: "Wait Co" }] } };
  assert.equal(campaignRecipients(record, "all").length, 5);
  assert.deepEqual(campaignRecipients(record, "opened")
    .map((r) => r.email), ["click@x.com", "open@x.com"]);
  assert.deepEqual(campaignRecipients(record, "clicked")
    .map((r) => r.name), ["Click Co"]);
  assert.deepEqual(campaignRecipients(record, "bounced")
    .map((r) => r.email), ["bounce@x.com"]);
  assert.deepEqual(campaignRecipients(record, "pending")
    .map((r) => r.email), ["wait@x.com"]);
  assert.deepEqual(campaignRecipients(record, "failed")
    .map((r) => r.email), ["fail@x.com"]);
  assert.equal(campaignRecipients(record, "sent").length, 3);
  const app = await readFile("public/app.js", "utf8");
  const html = await readFile("public/dashboard.html", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  for (const icon of ["recipients", "delivered", "opened", "clicked",
      "bounced", "spam", "failed", "pending"]) {
    assert.match(app, new RegExp(icon + ":"));
  }
  assert.match(app, /report-metric-btn/);
  assert.match(app, /openReportsPopup\(r, status, key, b\)/);
  assert.match(app, /campaign-recipients\?campaignId=/);
  assert.match(app, /reportsPopupRows/);
  assert.match(html, /id="reports-popup"/);
  assert.match(html, /id="reports-popup-search"/);
  assert.match(html, /id="reports-popup-copy"/);
  assert.match(css, /\.report-metric-btn\[data-tooltip\]:hover::after/);
  assert.match(css, /\.reports-popup-list\{[^}]*overflow-y:auto/);
  // Admin-only endpoint, both route layers
  assert.match(worker, /\/api\/admin\/email-sender\/campaign-recipients/);
  assert.match(worker, /path === "\/admin\/email-sender\/campaign-recipients"/);
  const handler = worker.slice(worker.indexOf(
    'path === "/admin/email-sender/campaign-recipients"'));
  assert.match(handler.slice(0, 400), /adminAccess/);
  // Complete en+vi for new strings + Email section sweep
  for (const key of ["metricRecipients", "metricSent", "metricDelivered",
      "metricOpened", "metricClicked", "metricBounced", "metricSpam",
      "metricFailed", "metricPending", "reportsPopupSearch",
      "reportsPopupCopy", "reportsPopupCopied", "reportsPopupEmpty",
      "reportsPopupLoading", "reportsPopupClose", "reportsPopupCount",
      "reportsPendingCount", "statusQueued", "statusSent",
      "emailLeadsSearchAria", "reportsPaginationAria",
      "reportsWebhookAria"]) {
    const hits = app.split('"' + key + '":').length - 1;
    assert.ok(hits >= 2, key + " needs en+vi, found " + hits);
  }
  assert.match(app, /"metricOpened": "Đã mở"/);
  assert.match(app, /"reportsPopupEmpty": "Chưa có email/);
  assert.match(html, /data-i18n-aria="emailLeadsSearchAria"/);
  assert.match(html, /data-i18n-aria="reportsPaginationAria"/);
  assert.match(html, /data-i18n-aria="reportsWebhookAria"/);
  assert.doesNotMatch(app, /pendingCount \+ " pending"/);
});

test("email tooltips follow selected language with explanations", async () => {
  const app = await readFile("public/app.js", "utf8");
  // Explanation keys exist in en + vi for every metric + action
  for (const key of ["metricTipRecipients", "metricTipSent",
      "metricTipDelivered", "metricTipOpened", "metricTipClicked",
      "metricTipBounced", "metricTipSpam", "metricTipFailed",
      "metricTipPending", "reportsSendTomorrowTip", "reportsSendNowTip",
      "reportsTurnOffTip", "reportsTurnOnTip", "reportsCancelTip",
      "reportsPageAria"]) {
    const hits = app.split('"' + key + '":').length - 1;
    assert.ok(hits >= 2, key + " needs en+vi, found " + hits);
  }
  assert.match(app, /"metricTipOpened": "Unique recipients who opened/);
  assert.match(app, /"metricTipOpened": "Số người nhận duy nhất đã mở/);
  assert.match(app, /"metricTipClicked": "Số người nhận duy nhất đã bấm/);
  // Metric tooltip = label + count + explanation, from i18n at render
  assert.match(app, /const tip = label \+ " — " \+ t\("metricTip" \+ key\.slice\(6\)\)/);
  assert.match(app, /b\.dataset\.tooltip = tip/);
  // Language switch re-renders the whole Email section from cache
  assert.match(app, /function refreshEmailLanguage\(\)/);
  assert.match(app, /refreshEmailLanguage\(\);/);
  const apply = app.slice(app.indexOf("function applyLanguage()"),
    app.indexOf("function bucket("));
  assert.match(apply, /refreshEmailLanguage/);
  const refresh = app.slice(app.indexOf("function refreshEmailLanguage()"));
  for (const call of ["renderEmailLeads()", "renderSenderPreview()",
      "renderSenderQuota(senderQuota)", "fillSenderConfirm()",
      "renderReportsSummary()", "renderReportsPage()",
      "renderReportsPopupChrome()", "renderReportsPopupRows("]) {
    assert.ok(refresh.slice(0, 900).includes(call), call);
  }
  // No native title in Email reports (custom tooltip only, no stale
  // English title / double tooltip), no hardcoded tooltip text
  const email = app.slice(app.indexOf("Setting > Email:"),
    app.indexOf("Setting sidebar:"));
  assert.doesNotMatch(email, /\.title =/);
  assert.doesNotMatch(email, /dataset\.tooltip = "/);
  assert.doesNotMatch(email, /setAttribute\("aria-label", "/);
});

test("active email features light their icons", async () => {
  const app = await readFile("public/app.js", "utf8");
  const html = await readFile("public/dashboard.html", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  // Reports actions: auto-continue ON lit + aria-pressed, OFF dim;
  // tomorrow lit only when remainder scheduled; now lit with quota;
  // daily-limit badge amber-lit
  assert.match(app, /opts\.active \? " is-active" : " is-dim"/);
  assert.match(app, /setAttribute\("aria-pressed", String\(Boolean\(opts\.pressed\)\)\)/);
  assert.match(app, /const autoOn = r\.autoContinue !== false/);
  assert.match(app, /\{ active: autoOn, pressed: autoOn \}/);
  assert.match(app, /const remainderScheduled = Boolean\(when\) && autoOn/);
  assert.match(app, /\{ active: remainderScheduled, pressed: remainderScheduled \}/);
  assert.match(app, /\{ active: !quotaGone \}/);
  assert.match(app, /report-limit-badge is-active/);
  // State text in tooltips, en + vi
  for (const key of ["featureStateOn", "featureStateOff"]) {
    assert.ok(app.split('"' + key + '":').length - 1 >= 2, key);
  }
  assert.match(app, /"featureStateOn": "Currently ON"/);
  assert.match(app, /"featureStateOn": "Đang BẬT"/);
  // Metric icon lit while its popup is open, cleared on close,
  // restored on language re-render
  assert.match(app, /openReportsPopup\(r, status, key, b\)/);
  assert.match(app, /b\.classList\.toggle\("is-active", isThis\)/);
  assert.match(app, /querySelectorAll\("\.report-metric-btn\.is-active"\)/);
  assert.match(app, /popupOpenForThis/);
  assert.match(app, /b\.dataset\.metricStatus = status/);
  // Subtabs carry icons; label span keeps i18n; active tab lit
  for (const name of ["leads", "sender", "reports"]) {
    assert.match(html, new RegExp('data-email-subtab="' + name + '"><svg class="email-subtab-icon"'));
  }
  assert.match(css, /\.email-subtab\[aria-selected="true"\]\{box-shadow/);
  // Sender auto toggle + scheduled time lit states
  assert.match(app, /function refreshSenderActiveStates\(\)/);
  assert.match(app, /autoLabel\.classList\.toggle\("is-active", auto\.checked\)/);
  assert.match(app, /schedule\.classList\.toggle\("is-active", scheduleSet\)/);
  assert.match(app, /\$\("sender-auto"\)\.addEventListener\("change", refreshSenderActiveStates\)/);
  assert.match(app, /\$\("sender-schedule"\)\.addEventListener\("input", refreshSenderActiveStates\)/);
  // Lit style: accent color + background + border + glow (not color-only)
  assert.match(css, /\.report-icon-btn\.is-active,\.report-metric-btn\.is-active\{color:var\(--accent\);background:var\(--accent-dim\);border-color:var\(--accent\);box-shadow/);
  assert.match(css, /\.report-limit-badge\.is-active\{[^}]*#f59e0b/);
  assert.match(css, /\.sender-auto\.is-active\{color:var\(--accent\)/);
  assert.match(css, /datetime-local"\]\.is-active/);
});

test("lit email toggles can be turned off (continue route + modes)", async () => {
  const app = await readFile("public/app.js", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  // Root cause 22/12: outer Worker never forwarded POST /continue,
  // so every Reports action icon silently did nothing.
  assert.match(worker,
    /url\.pathname === "\/api\/admin\/email-sender\/continue"/);
  assert.match(worker, /forward\("\/admin\/email-sender\/continue",\s*\n?\s*\{ token, adminEmails, id: body\?\.id, mode: body\?\.mode \}\)/);
  // Auto-continue lit -> mode off; dim -> mode on
  assert.match(app, /autoOn \? "off" : "on"/);
  // Tomorrow lit (scheduled) -> mode off pauses; dim -> tomorrow
  assert.match(app, /remainderScheduled \? "off" : "tomorrow"/);
  assert.match(app, /"reportsUnschedule": "Stop sending tomorrow"/);
  assert.match(app, /"reportsUnschedule": "Ngừng gửi ngày mai"/);
  assert.match(app, /"reportsUnscheduleTip":/);
  // Backend off: autoContinue false + queued wake time cleared;
  // on/tomorrow: autoContinue true + next-midnight wake
  assert.match(worker, /if \(mode === "off"\) \{\s*\n\s*record\.autoContinue = false;\s*\n\s*if \(record\.status === "queued"\) record\.scheduledAt = undefined;/);
  assert.match(worker, /if \(mode === "tomorrow" \|\| mode === "on"\) \{\s*\n\s*record\.autoContinue = true;/);
  // Failed toggle re-enables the button instead of silent reload;
  // send-now stays quota-gated; cancel stays its own endpoint
  assert.match(app, /if \(status !== 200\) \{ b\.disabled = false; return; \}/);
  assert.match(app, /const quotaGone = reportsQuotaRemaining !== null/);
  assert.match(app, /api\("\/api\/admin\/email-sender\/cancel"/);
});

test("sent email content popup: storage, fallback, endpoint, i18n", async () => {
  const base = { id: "camp1234", status: "sent" as const, count: 114,
    sent: 96, failed: 0, testOnly: false,
    subject: "Never miss a customer call again, {{name}}",
    createdAt: 1, updatedAt: 2, operationIds: [] };
  // New campaigns: content stored separately from pending
  const stored = { ...base, content: { fromName: "RoamReady",
    fromAddress: "contact@roamready.cv", bodyText: "Hi {{name}}" } };
  assert.equal(campaignContent(stored).stored, true);
  assert.equal(campaignContent(stored).bodyText, "Hi {{name}}");
  assert.equal(campaignContent(stored).recipients, 114);
  // Queued legacy: body recovered from pending + backfilled
  const queued: EmailCampaignRecord = { ...base, status: "queued",
    pending: { fromName: "RoamReady",
      fromAddress: "contact@roamready.cv", bodyText: "queued body",
      recipients: [{ email: "a@x.com", name: "" }] } };
  assert.equal(campaignContent(queued).bodyText, "queued body");
  assert.equal(ensureCampaignContent(queued), true);
  assert.equal(queued.content?.bodyText, "queued body");
  assert.equal(ensureCampaignContent(queued), false);
  // Old sent campaign without body: subject only, never invented
  const old = campaignContent({ ...base });
  assert.equal(old.stored, false);
  assert.equal(old.bodyText, "");
  assert.equal(old.subject, base.subject);

  const app = await readFile("public/app.js", "utf8");
  const html = await readFile("public/dashboard.html", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  // Envelope icon on every card, lit while popup open
  assert.match(app, /mail: \["M3 6h18v12H3z"/);
  assert.match(app, /report-content-btn/);
  assert.match(app, /openEmailContentPopup\(r, mailBtn\)/);
  assert.match(app, /contentOpenForThis/);
  // Admin-only endpoint, both route layers
  assert.match(app, /campaign-content\?campaignId=/);
  assert.match(worker, /\/api\/admin\/email-sender\/campaign-content/);
  assert.match(worker, /path === "\/admin\/email-sender\/campaign-content"/);
  const handler = worker.slice(worker.indexOf(
    'path === "/admin/email-sender/campaign-content"'));
  assert.match(handler.slice(0, 500), /adminAccess/);
  assert.match(handler.slice(0, 500), /access\.status/);
  // Content stored at send time + pending backfill persisted
  assert.match(worker, /content: \{\s*\n\s*fromName: campaign\.fromName/);
  assert.match(worker, /ensureCampaignContent\(record\)/);
  // Popup markup + safe rendering (text nodes, no innerHTML body)
  for (const id of ["email-content-popup", "email-content-title",
      "email-content-meta", "email-content-body",
      "email-content-copy", "email-content-close"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  const popup = app.slice(app.indexOf("function renderEmailContentPopup()"),
    app.indexOf("async function loadEmailReports()"));
  assert.doesNotMatch(popup, /innerHTML/);
  assert.match(popup, /createTextNode/);
  assert.match(popup, /rel = "noopener noreferrer"/);
  assert.match(popup, /emailContentNotStored/);
  assert.match(css, /\.email-content-body\{white-space:pre-wrap/);
  assert.match(css, /\.email-content-body\{[^}]*overflow-y:auto/);
  // Language switch re-renders popup; en+vi for every new string
  const refresh = app.slice(app.indexOf("function refreshEmailLanguage()"));
  assert.ok(refresh.slice(0, 1200).includes("renderEmailContentPopup()"));
  for (const key of ["reportsViewContent", "reportsViewContentTip",
      "emailContentFrom", "emailContentSubject", "emailContentSentAt",
      "emailContentRecipients", "emailContentCopy",
      "emailContentCopied", "emailContentLoading",
      "emailContentFailed", "emailContentNotStored"]) {
    const hits = app.split('"' + key + '":').length - 1;
    assert.ok(hits >= 2, key + " needs en+vi, found " + hits);
  }
  assert.match(app, /"reportsViewContent": "View sent email content"/);
  assert.match(app, /"reportsViewContent": "Xem nội dung thư đã gửi"/);
});

test("unopened metric + resend to unopened (Lee 23/12/2026)", async () => {
  const source: EmailCampaignRecord = {
    id: "src-campaign-1", status: "queued", count: 9, sent: 7,
    failed: 1, testOnly: false,
    subject: "Never miss a call, {{name}}",
    createdAt: 1, updatedAt: 2, operationIds: [],
    recipients: [
      { email: "delivered@x.com", name: "Delivered Co" },
      { email: "accepted@x.com", name: "Accepted Co" },
      { email: "opened@x.com", name: "" },
      { email: "clicked@x.com", name: "" },
      { email: "bounced@x.com", name: "" },
      { email: "spam@x.com", name: "" },
      { email: "failed@x.com", name: "" },
      { email: "queued@x.com", name: "Queued Co" },
      { email: "suppressed@x.com", name: "Suppressed Co" }],
    recipientStates: {
      "delivered@x.com": { sent: true, delivered: true },
      // Accepted by provider, delivery event not seen yet: counts.
      "accepted@x.com": { sent: true },
      "opened@x.com": { sent: true, delivered: true, opens: 1 },
      "clicked@x.com": { sent: true, delivered: true, clicks: 1 },
      "bounced@x.com": { sent: true, bounced: true },
      "spam@x.com": { sent: true, spam: true },
      "failed@x.com": { failed: true },
      "suppressed@x.com": { sent: true, delivered: true } },
    pending: { fromName: "RoamReady",
      fromAddress: "contact@roamready.cv", bodyText: "Hi {{name}}",
      recipients: [{ email: "queued@x.com", name: "Queued Co" }] },
    content: { fromName: "RoamReady",
      fromAddress: "contact@roamready.cv", bodyText: "Hi {{name}}" } };
  // Unopened set: delivered + accepted only; opened/clicked/
  // bounced/spam/failed/queued/suppressed all excluded.
  const suppressed = { "suppressed@x.com": { reason: "bounce" } };
  assert.deepEqual(
    unopenedRecipients(source, suppressed).map((r) => r.email),
    ["accepted@x.com", "delivered@x.com"]);
  assert.deepEqual(campaignRecipients(source, "unopened", suppressed)
    .map((r) => r.status), ["unopened", "unopened"]);
  const report = campaignReport(source, suppressed);
  assert.equal(report.unopened, 2);
  assert.equal(report.contentStored, true);
  // Resend plan: new campaign, same content, suppressed excluded,
  // names kept for {{name}}, Auto queue on for the daily limit.
  const plan = buildResendRecord(source, "resend-abc12345",
    { "suppressed@x.com": { reason: "bounce" } }, 99);
  assert.equal(plan.ok, true);
  if (plan.ok) {
    assert.equal(plan.skipped, 1);
    assert.equal(plan.record.id, "resend-abc12345");
    assert.equal(plan.record.resendOf, "src-campaign-1");
    assert.equal(plan.record.subject, source.subject);
    assert.equal(plan.record.count, 2);
    assert.deepEqual(plan.record.recipients, [
      { email: "accepted@x.com", name: "Accepted Co" },
      { email: "delivered@x.com", name: "Delivered Co" }]);
    assert.equal(plan.record.pending?.bodyText, "Hi {{name}}");
    assert.equal(plan.record.content?.fromAddress,
      "contact@roamready.cv");
    assert.equal(plan.record.autoContinue, true);
    assert.equal(plan.record.suppressedSkipped, 1);
    assert.ok(plan.record.tag);
  }
  // All unopened suppressed -> nothing to resend.
  const none = buildResendRecord(source, "resend-none1234", {
    "accepted@x.com": 1, "delivered@x.com": 1,
    "suppressed@x.com": 1 });
  assert.deepEqual(none,
    { ok: false, code: "no-recipients", skipped: 3 });
  // Older campaign without stored body: list viewable, resend blocked.
  const old: EmailCampaignRecord = { ...source, id: "old-campaign-1",
    status: "sent", pending: undefined, content: undefined };
  assert.equal(campaignReport(old).contentStored, false);
  assert.equal(campaignReport(old, suppressed).unopened, 2);
  assert.deepEqual(buildResendRecord(old, "resend-old12345", {}),
    { ok: false, code: "no-content", skipped: 0 });
  // Resend id shape (idempotency key) validated like campaign ids.
  assert.equal(validEmailCampaignId("resend-abc12345"),
    "resend-abc12345");
  assert.equal(validEmailCampaignId("bad id!"), "");
  assert.equal(validEmailCampaignId(42), "");

  const app = await readFile("public/app.js", "utf8");
  const html = await readFile("public/dashboard.html", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  // Metric icon in the row, popup reuses per-status list + Copy
  assert.match(app, /unopened: \["M3 6h18v12H3z"/);
  assert.match(app,
    /\["unopened", "unopened", "metricUnopened", r\.unopened/);
  assert.match(html, /id="reports-popup-resend"/);
  assert.match(html, /id="reports-popup-resend-note"/);
  // Confirmation with count + cost before any send; button locked
  // while in flight and after success; same resendId on retry.
  assert.match(app, /reportsResendArmed/);
  assert.match(app, /reportsResendConfirm"\)\s*\n?\s*\.replace\("\{n\}"/);
  assert.match(app, /reportsPopupRows\.length \* 0\.0013/);
  assert.match(app, /reportsResendBusy \|\| reportsResendDone/);
  assert.match(app, /resendId: reportsResendId/);
  assert.match(app, /\/api\/admin\/email-sender\/resend-unopened/);
  assert.match(app, /loadEmailReports\(\);/);
  assert.match(app, /contentStored === false/);
  // Admin-only endpoint, both route layers, dedupe + in-flight guard,
  // stored before execute (quota/Auto via executeEmailCampaign)
  assert.match(worker,
    /\/api\/admin\/email-sender\/resend-unopened/);
  const handler = worker.slice(worker.indexOf(
    'path === "/admin/email-sender/resend-unopened"'));
  assert.match(handler.slice(0, 600), /adminAccess/);
  assert.match(handler.slice(0, 3000), /emailResendInFlight/);
  assert.match(handler.slice(0, 4000), /deduped: true/);
  assert.match(handler.slice(0, 5000), /buildResendRecord\(source/);
  assert.ok(handler.indexOf('storage.put("emailCampaign:" + resendId') <
    handler.indexOf("executeEmailCampaign(record)"),
    "resend record stored before sending");
  // en+vi for every new string
  for (const key of ["metricUnopened", "metricTipUnopened",
      "reportsResendUnopened", "reportsResendConfirm",
      "reportsResendConfirmAction", "reportsResendSending",
      "reportsResendDone", "reportsResendSkipped",
      "reportsResendDeduped", "reportsResendFailed"]) {
    const hits = app.split('"' + key + '":').length - 1;
    assert.ok(hits >= 2, key + " needs en+vi, found " + hits);
  }
  assert.match(app, /"metricUnopened": "Sent, not opened"/);
  assert.match(app, /"metricUnopened": "Đã gửi, chưa mở"/);
  assert.match(app,
    /"reportsResendUnopened": "Gửi lại cho người chưa mở"/);
  assert.match(html, /app\.js\?v=20261224directweb5/);
});

test("reports star + starred filter + search (Lee 23/12/2026)", async () => {
  const record: EmailCampaignRecord = {
    id: "star-campaign-1", status: "sent", count: 2, sent: 2,
    failed: 0, testOnly: false, subject: "Chào doanh nghiệp",
    createdAt: Date.UTC(2026, 11, 23), updatedAt: 2, operationIds: [],
    content: { fromName: "RoamReady",
      fromAddress: "contact@roamready.cv", bodyText: "Hi" } };
  // Star persists on the record and flows into the report payload;
  // sender identity rides along for Reports search.
  assert.equal(campaignReport(record).starred, false);
  setCampaignStarred(record, true);
  assert.equal(record.starred, true);
  const report = campaignReport(record);
  assert.equal(report.starred, true);
  assert.equal(report.fromName, "RoamReady");
  assert.equal(report.fromAddress, "contact@roamready.cv");
  setCampaignStarred(record, false);
  assert.equal(campaignReport(record).starred, false);
  // Starring is display-only: queue/metrics fields untouched.
  assert.equal(record.status, "sent");
  assert.equal(record.sent, 2);

  const app = await readFile("public/app.js", "utf8");
  const html = await readFile("public/dashboard.html", "utf8");
  const css = await readFile("public/styles.css", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  // Compact one-row toolbar: filter tabs + flexing search + clear.
  assert.match(html, /class="reports-toolbar"/);
  assert.match(html, /id="reports-filter-all"[^>]*data-reports-filter="all"/);
  assert.match(html,
    /id="reports-filter-starred"[^>]*data-reports-filter="starred"/);
  assert.match(html, /id="reports-search" type="search"/);
  assert.match(html, /id="reports-search-clear"/);
  assert.ok(html.indexOf("reports-toolbar") <
    html.indexOf('id="reports-list"'), "toolbar above the list");
  assert.match(css, /\.reports-toolbar\{display:flex;[^}]*flex-wrap:wrap/);
  assert.match(css, /\.reports-filter-tabs\{display:flex;flex:none/);
  assert.match(css, /\.reports-search-wrap\{display:flex;flex:1 1 140px;min-width:0/);
  assert.match(css, /#reports-search\{flex:1 1 auto;min-width:0/);
  // Small inline star on the card header, no extra row.
  assert.match(css, /\.report-star-btn\{position:relative;flex:none;width:28px;height:28px/);
  assert.match(css, /\.report-star-btn\.is-starred\{color:#f5b301\}/);
  assert.match(app, /starBtn\.textContent = r\.starred \? "★" : "☆"/);
  assert.match(app, /head\.append\(starBtn, title, when\)/);
  assert.match(app, /aria-pressed", String\(Boolean\(r\.starred\)\)/);
  // Optimistic toggle with rollback + busy guard, admin endpoint.
  assert.match(app, /async function toggleReportStar\(r\)/);
  assert.match(app, /reportsStarBusy\.has\(r\.id\)/);
  assert.match(app, /\/api\/admin\/email-sender\/star/);
  assert.match(app, /r\.starred = !next;\s*\n\s*renderReportsPage\(\);/);
  assert.match(worker, /\/api\/admin\/email-sender\/star/);
  const handler = worker.slice(worker.indexOf(
    'path === "/admin/email-sender/star"'));
  assert.match(handler.slice(0, 600), /adminAccess/);
  assert.match(handler.slice(0, 1200), /typeof body\.starred !== "boolean"/);
  assert.match(handler.slice(0, 1500), /Campaign not found\." \},\s*\n?\s*\{ status: 404 \}/);
  assert.match(handler.slice(0, 1800), /setCampaignStarred\(record, body\.starred\)/);
  // Filter persists across reload; counts inline in tab labels.
  assert.match(app, /storageGet\("localStorage", "roamreadyReportsFilter"\)/);
  assert.match(app, /storageSet\("localStorage", "roamreadyReportsFilter", reportsFilter\)/);
  assert.match(app, /reportsFilter === "starred" && !r\.starred/);
  // Search: subject/from/status/date, diacritic-insensitive,
  // combined with the filter, pagination on filtered results.
  assert.match(app, /function reportsNormalize\(text\)/);
  assert.match(app, /normalize\("NFD"\)/);
  assert.match(app, /r\.subject, r\.fromName, r\.fromAddress, r\.status/);
  assert.match(app, /toISOString\(\)\.slice\(0, 10\)/);
  assert.match(app, /const filtered = filteredReports\(\);/);
  assert.match(app, /Math\.ceil\(filtered\.length \/ REPORTS_PAGE_SIZE\)/);
  assert.match(app, /\.replace\("\{total\}", filtered\.length\)/);
  // Search/filter change resets to page 1; empty states per mode.
  assert.equal((app.match(/reportsPage = 1;\s*\n\s*renderReportsPage\(\);/g) || []).length, 3);
  assert.match(app, /"reportsSearchEmpty"/);
  assert.match(app, /"reportsStarredEmpty"/);
  // en+vi for every new string.
  for (const key of ["reportsStar", "reportsUnstar",
      "reportsFilterAll", "reportsFilterStarred", "reportsSearch",
      "reportsSearchClear", "reportsStarredEmpty",
      "reportsSearchEmpty"]) {
    const hits = app.split('"' + key + '":').length - 1;
    assert.ok(hits >= 2, key + " needs en+vi, found " + hits);
  }
  assert.match(app, /"reportsStar": "Gắn sao"/);
  assert.match(app, /"reportsFilterStarred": "★ Đã gắn sao"/);
  assert.match(html, /app\.js\?v=20261224directweb5/);
  assert.match(html, /styles\.css\?v=20261224directweb5/);
});
