# WhatsApp call summary templates (inbound + outbound)

RoamReady sends a call summary to the WhatsApp number linked to the
owning account after a call ends:

- **Inbound:** the owner of the called RoamReady number (the admin
  hotline goes to the first configured admin with a linked WhatsApp).
- **Outbound:** the campaign owner (`ownerSub`, set when the campaign
  is created, or adopted by the admin who starts a legacy campaign).
  Legacy campaigns without an owner fall back to one configured admin
  with a linked WhatsApp — never broadcast, never to another user.
  Only answered conversations and clear voicemail/AMD outcomes are
  summarized; busy / no-answer / failed / canceled / no-conversation
  attempts are skipped, and a retry that answers sends its own
  summary. Each CallSid gets at most one summary.

Both directions share one opt-out (popup toggle or WhatsApp command
“tắt tóm tắt cuộc gọi” / “turn off call summaries”), one pending
queue (see scaling below, 7-day expiry), and the same templates.
Turning summaries off cancels pending summaries for the account.

Inside Meta's 24-hour customer-service window RoamReady sends a
free-form message. Outside that window Meta/Twilio requires an
approved template; a free-form Body fails with Twilio error 63016.
Until an approved template is configured, summaries outside the
window are queued and delivered when the owner next messages
RoamReady on WhatsApp. If a configured template is still pending or
rejected, the send error also queues the summary with bounded
backoff retries — it is never reported as sent while queued, and it
still flushes free-form when the owner next messages.

## Templates created — approved

Created and submitted for WhatsApp approval on 2026-12-20. Both
showed status **Received** in Twilio Console after submission.
Verified in Twilio Console (Messaging > Templates) on 2026-12-22:
both are now **Approved** (Utility) — English updated
2026-12-21 17:42:56 GMT+7, Vietnamese updated
2026-12-21 17:54:14 GMT+7 — and usable for business-initiated
WhatsApp messages outside the 24-hour window:

- Vietnamese `roamready_call_summary`:
  `HX34eb7f7206456dd427fbe12ce4fc4991`
- English `roamready_call_summary`:
  `HX4aeeeddee7aaba62e04526573c5450a2`

Both Content SIDs are configured in `worker/wrangler.toml`, so
summaries outside the 24-hour window now send via template
immediately; any template send error still queues summaries
safely and they flush free-form when the owner next messages
RoamReady.

Template definition (for recreation if ever needed):

- Category: **Utility**
- Name: `roamready_call_summary` for both languages (if the console
  forces unique names, suffix the English one `_en`; RoamReady only
  uses the Content SIDs)
- Vietnamese (`vi`) goes in `WHATSAPP_CALL_SUMMARY_CONTENT_SID`,
  English (`en`) in `WHATSAPP_CALL_SUMMARY_CONTENT_SID_EN`. Until the
  English one exists, English summaries fall back to the Vietnamese
  template rather than not sending.
- The template is **generic for both directions**: it must not say
  “inbound call” / “cuộc gọi đến” or “called number” / “số được
  gọi”. Direction (inbound/outbound) travels in variable 4.

Vietnamese body (variables must stay in this exact order):

```text
📞 Tóm tắt cuộc gọi RoamReady
Liên hệ: {{1}}
Số RoamReady: {{2}}
Thời gian: {{3}}
{{4}}
Nhắn “tắt tóm tắt cuộc gọi” để dừng nhận.
```

English body:

```text
📞 RoamReady call summary
Contact: {{1}}
RoamReady number: {{2}}
Time: {{3}}
{{4}}
Reply “turn off call summaries” to stop these.
```

Variable order sent by RoamReady:

1. Contact: full number (inbound caller), or contact name + full
   number (outbound). Sent only to the owning account.
2. RoamReady number (the called number inbound, the calling number
   outbound)
3. Call time and duration
4. Direction + campaign (outbound) + outcome + the concise
   summary/next action, flattened to one line and capped at 700
   characters

The Content SIDs above are already copied into the matching plain
Worker vars in `worker/wrangler.toml`
(`WHATSAPP_CALL_SUMMARY_CONTENT_SID` for vi,
`WHATSAPP_CALL_SUMMARY_CONTENT_SID_EN` for en). No further config
change is needed when approval lands. The SID is not a secret. Do
not paste Twilio API keys or auth tokens there.

WhatsApp template/conversation fees are charged to the admin Twilio
account. RoamReady does not deduct user credits for these summaries,
inbound or outbound.

## Queue scaling (2026-12-20)

The summary queue is built so a burst of calls cannot congest or
lose summaries:

- **No global lock around slow work.** A short in-process mutex
  covers only claim/state transitions. LLM generation (concurrency
  12, 15-second timeout, deterministic fallback) and Twilio sends
  (concurrency 16, 30-second timeout) run outside the lock, and a
  record whose generation finishes goes straight to delivery — one
  slow LLM call or send never blocks other accounts.
- **Per-record Durable Object storage.** Each summary is its own
  `whatsappSummaryV2:record:<CallSid>` key plus one meta key
  (opt-outs, last-inbound timestamps, sender pause). The legacy
  single-key `whatsappCallSummariesV1` store migrates automatically
  on first load, preserving pending records, dedupe, opt-outs, and
  24-hour-window timestamps. State transitions write only the
  records that changed, never the whole queue.
- **Fair batches.** Each run processes up to 100 due summaries,
  selected round-robin across accounts (oldest first inside an
  account), triggered immediately on enqueue and drained by the
  Durable Object alarm / per-minute cron until the backlog clears.
- **Caps that queue instead of dropping.** Normal bursts queue:
  up to 500 active summaries per account and 10,000 system-wide
  (abuse ceilings only). Retention never deletes
  pending/sending/blocked/failed records before their 7-day TTL;
  only the newest 2,000 terminal sent/skipped records are kept.
- **Leases and backoff.** Generation and sending claims carry
  leases (45 seconds / 2 minutes) with claim tokens, so a process
  death or parallel run cannot double-send a CallSid. Transient
  failures retry with exponential backoff plus jitter. Twilio/Meta
  rate-limit errors (429, 63018, 63038, Meta throttling codes)
  pause the whole sender queue with exponential backoff instead of
  retrying in a burst, and do not burn the record's retry budget.
  Permanent errors (invalid number, channel not found) skip;
  template/window errors queue as `blocked_window`.
- **Backlog observability.** Every batch logs processed /
  generated / sent / failed / blocked / skipped / rate-limited,
  queue depth, and oldest pending age (no phone numbers or
  transcript content). A backlog alert is logged at most hourly
  when depth reaches 500 or the oldest pending summary is 15
  minutes old.

External limits still apply and cannot be exceeded by this queue:
the Twilio WhatsApp sender was recorded at 80 messages/second, a
new WhatsApp Business Account starts at 250 business-initiated
conversations per 24 hours (Meta raises the tier with quality and
volume); the vi/en templates above were approved on 2026-12-21,
so outside-window template sends can succeed. Under those limits the
queue drains as fast as Meta/Twilio accept messages and holds the
rest safely instead of losing or duplicating them. Mock load
tests (1,000 summaries across 100 accounts) verify the internal
queue only, not real Twilio/Meta throughput.
