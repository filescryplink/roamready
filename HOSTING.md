# RoamReady hosting — Cloudflare Workers + Durable Objects (free plan)

Decision (2026-12-14): **primary host is Cloudflare Workers Free +
Durable Objects Free**, code in [`worker/`](worker/). The Node server in
`src/` remains the local-dev / fallback implementation; both share the
same session, agent, tools, and mock LLM code. Nothing is deployed yet —
deployment waits for one Cloudflare login step from Lee (see below).
Hard cap throughout: $0, no card, no paid plan.

All limits below were checked against official provider docs on
**2026-12-14**.

## Verified free-tier limits (Cloudflare)

| Limit | Workers Free | Source |
| --- | --- | --- |
| Worker requests | 100,000/day, resets 00:00 UTC; a WebSocket upgrade counts as 1 request, WS messages through a Worker do not count; static asset requests free + unlimited | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| Worker CPU time | **10 ms per invocation**; waiting on `fetch()` does **not** count as CPU | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Worker subrequests | 50 per invocation (1,000 to internal services) | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Worker memory / size | 128 MB per isolate, 64 MiB bundle | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |
| Durable Object requests | 100,000/day; incoming WS messages billed **20:1**, outgoing messages and protocol pings free | [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| Durable Object duration | 13,000 GB-s/day; billed wall-clock at 128 MB/object while active or idle-but-unable-to-hibernate; **idle and hibernation-eligible objects are not billed, even before eviction** | [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| Durable Object CPU | Each incoming HTTP request or WS message **resets the CPU budget to 30 seconds** | [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/) |
| DO storage (SQLite, only kind on Free) | 5M rows read/day, 100k rows written/day, 5 GB stored | [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) |
| WebSocket hibernation | `ctx.acceptWebSocket()` keeps clients connected while the object is evicted; no duration charges while hibernating; wakes on next message; in-memory state resets (persist via attachment/storage) | [DO WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) |

Exceeding a Free limit makes further operations of that type fail with
an error until the daily reset (00:00 UTC) — it does not silently bill.
That fail-closed behaviour is what keeps the $0 cap safe.

## Does the 10 ms CPU limit break a streaming relay?

No — because the relay does not run in the front Worker.

- The front Worker (`worker/index.ts` default export) only routes,
  verifies the Twilio HMAC-SHA1 signature via Web Crypto, checks the
  rate limit, and returns TwiML. That is the only code under the
  10 ms/invocation limit, and it is a few hundred bytes of JSON/XML
  work plus one HMAC. Cloudflare's own docs put the average Worker at
  ~2.2 ms CPU/request.
- The Conversation Relay session runs inside the Durable Object
  (`RoamReadyRoom`). Every incoming WS message resets the DO CPU
  budget to 30 seconds, so parsing prompts, running tools, and
  relaying streamed Gemini tokens have orders of magnitude of
  headroom. Time spent waiting for the Gemini streaming fetch is
  network wait, not CPU, and does not consume the budget.
- Subrequests: front Worker makes 1 internal call (rate limit);
  the DO makes 1 Gemini fetch per agent round (max 6 rounds/turn).
  Both far under the 50/invocation free limit.

## How an idle-but-open call socket is billed

Sockets are accepted with the Hibernation API
(`ctx.acceptWebSocket`), never `ws.accept()` (which bills duration for
the entire connection). Between caller turns — caller thinking,
speaking, TTS playing — the object has no timers (the call-duration
cap is a DO **alarm**, not `setTimeout`), no pending fetch, and no
outbound socket, so it is hibernation-eligible and accrues **zero**
duration. It only accrues while actively handling a message or while
a Gemini fetch is in flight (pending I/O keeps it awake), billed at
128 MB × wall-clock seconds.

Session state survives hibernation: after every relay message the
session snapshot (history, checklist, token budget) is written to DO
storage and restored if the object woke from hibernation for the next
message. Per-caller rate-limit counters also live in DO storage.

## What one call consumes (modelled, 4-minute cap)

| Meter | Per call | Free allowance/day | Calls/day at that rate |
| --- | --- | --- | --- |
| Worker requests | ~3 (`/twiml`, `/relay` upgrade, `/dashboard-ws`; dashboard page/assets free) | 100,000 | ~33,000 |
| DO requests | ~15 (rate-limit check, 2 connects, alarm, incoming WS messages at 20:1 — even 200 partial-transcript frames = 10) | 100,000 | ~6,600 |
| DO duration | Realistic: ~25–50 s awake (5 turns × generation) ≈ 3–6 GB-s. Absolute worst case, awake the full 240 s cap: 240 × 0.128 ≈ 31 GB-s | 13,000 GB-s | >400 worst-case, >2,000 realistic |
| DO storage writes | ~20 rows (snapshot per message, deadlines, rate counter) | 100,000 | ~5,000 |

Judge traffic (a handful of calls across 04–16/02/2027) is noise
against these allowances. The binding constraint is Twilio promo
minutes, not hosting.

## Alternatives considered

**Render free web service** — runs the existing Node server unchanged,
750 free instance-hours/month, but spins down after 15 minutes without
inbound traffic and takes about one minute to spin back up
([Render free docs](https://render.com/docs/free), checked
2026-12-14). A judge dialing a cold service would hit that minute
inside Twilio's webhook/WS connect window — the call effectively
fails. A keep-alive ping every <15 min would burn ~744 h/month of the
750 h allowance just staying awake, with no margin, and needs a new
Render account. Rejected as primary; kept as emergency fallback.

**Google Cloud Run** — WebSockets supported, request timeout up to
60 minutes (default 5), free tier 180k vCPU-s + 360k GiB-s + 2M
requests/month, but an instance with any open WebSocket is billed as
active, idle minimum instances have **no** free tier
(1 vCPU + 0.5 GiB kept warm ≈ $9.72/month at listed idle rates), and
deploying requires a billing-enabled Google Cloud project
([Cloud Run pricing](https://cloud.google.com/run/pricing),
[Cloud Run WebSockets](https://cloud.google.com/run/docs/triggering/websockets),
checked 2026-12-14). Scale-to-zero avoids the warm-instance cost but
adds cold starts, and the billing-account requirement conflicts with
the $0/no-card cap. Rejected.

**Cloudflare Workers + DO (chosen)** — no spin-down, no cold-start
minute, hibernating sockets cost nothing while idle, fail-closed free
limits protect the $0 cap, and Lee already has a Cloudflare account.
The only real risk is the 10 ms front-Worker CPU limit, which the
architecture above routes around by design.

## Local verification (done 2026-12-14, mock LLM, no deploy)

```bash
npm install                 # includes wrangler 4.173.1 (devDependency)
npm run typecheck           # Node server types OK
npm run worker:typecheck    # Worker types OK
npm test                    # 16/16 pass (shared session/agent code)
cp worker/.dev.vars.example worker/.dev.vars
npm run worker:dev          # wrangler dev on http://127.0.0.1:8787
node worker/simulate-local.mjs
npm run worker:dry-run      # bundle check, no deploy
```

Results: `/health` OK (`llm: mock`); dashboard + CSS + JS served from
static assets with the SIMULATED disclosure; unsigned `POST /twiml`
→ 403, correctly signed → 200 ConversationRelay TwiML; unsigned
`WS /relay` → 403, signed → connected; Tokyo no-signal replay streamed
203 text tokens, ended with an `end` message, dashboard received 37
events and the checklist reached 8/8 done. Dry-run bundle:
41.94 KiB upload / 11.98 KiB gzip (limit 64 MiB).

Not proven locally: real-edge CPU time on the Free plan, actual
hibernation eviction timing, Twilio's signature over the production
`wss://` URL, and live Gemini streaming. Those need the deploy +
promo-number call test.

## Deploy steps (after Lee's login step)

**The single step needed from Lee:** log in to his existing Cloudflare
account once so wrangler can deploy — run `npx wrangler login` and
approve in the browser (or log in on his Chrome and say so). No card,
no plan change; Workers Free is the default.

Then Ella runs, from `roamready/`:

```bash
npx wrangler secret put TWILIO_ACCOUNT_SID --config worker/wrangler.toml
npx wrangler secret put TWILIO_API_KEY_SID --config worker/wrangler.toml
npx wrangler secret put TWILIO_API_KEY_SECRET --config worker/wrangler.toml
npx wrangler secret put TWILIO_AUTH_TOKEN --config worker/wrangler.toml
npx wrangler secret put GEMINI_API_KEY --config worker/wrangler.toml
npx wrangler deploy --config worker/wrangler.toml
curl https://roamready.<account-subdomain>.workers.dev/health
```

Secret values are entered at the prompt only — never in the repo,
chat, or shell history files. `PUBLIC_BASE_URL` / `PUBLIC_WS_URL`
stay unset on workers.dev (derived from the request host); set them
only if a custom domain is added later. `SKIP_SIGNATURE_VALIDATION`
must remain unset in production.

Twilio wiring once the number exists (promo upgrade first):

- Number voice webhook: `POST https://roamready.<account-subdomain>.workers.dev/twiml`
- The TwiML points Conversation Relay at
  `wss://roamready.<account-subdomain>.workers.dev/relay`
  automatically.
- Dashboard for judges/video: `https://roamready.<account-subdomain>.workers.dev/`

## Cost guards already in the Worker

- Twilio signature validation on `/twiml` and the `/relay` upgrade
  (403 otherwise), secure by default.
- Per-caller rate limit at `/twiml` (default 5 calls/hour, DO-storage
  backed) — limited callers get a spoken goodbye, no Relay minutes
  spent.
- Max call duration 240 s via DO alarm; per-call LLM token budget
  4,000 (shared session code).
- Mock LLM whenever no `GEMINI_API_KEY` secret is set, so a missing
  key degrades to the scripted demo instead of erroring.
- Free-plan limits fail closed at 00:00 UTC reset; no overage billing
  exists on Workers Free.

## Fallback if free limits bite during judging (04–16/02/2027)

1. First check Cloudflare dashboard usage: at judge-call volume the
   only plausible trip is abuse traffic. Tighten
   `RATE_LIMIT_CALLS_PER_HOUR` / `MAX_CALL_DURATION_SECONDS` vars and
   redeploy (seconds, no code change).
2. If the daily DO/Worker allowance is somehow exhausted, it resets
   at 00:00 UTC; the demo number keeps answering with the rate-limit
   TwiML path only after reset — disclose the window in the Devpost
   testing notes if it ever happens.
3. Emergency host swap: the Node server (`npm start`) is unchanged
   and can run on Render free with a keep-alive ping for the judging
   window only, accepting the spin-up risk; Twilio webhook/WSS URLs
   are the only config change. Cloud Run only if Lee explicitly
   approves a billing-enabled project. Workers Paid ($5/month) only
   with Lee's explicit approval — never assumed.
