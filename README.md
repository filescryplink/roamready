# RoamReady — AI Voice Concierge for Businesses

**Never miss a call. Never miss a follow-up.**

RoamReady is a live AI voice concierge for businesses at
[roamready.cv](https://roamready.cv). It answers inbound phone calls
**from your own company documents** — your hours, your prices, your
policies — takes bookings and messages, and sends you a transcript and
summary after every call. It can also place outbound customer-care
calls from campaigns you set up in the dashboard.

Upload product/company files or crawl your website, let the LLM
summarize them into a company knowledge profile, name your agent, pick
its tone, language and voice — then callers get answers grounded in
those documents, and an honest "I don't have that information" (with a
human-handoff offer) when the documents don't say. The agent answers in
the caller's language across 10 supported languages.

**Try it:** call the live demo line **+1 747 346 8686** and ask about
RoamReady, or open the dashboard at
[roamready.cv/dashboard](https://roamready.cv/dashboard).

**Pricing:** From $5. Pay per minute. No monthly fee. A $5 pack gives
500 credits; inbound calls use 18 credits per started minute and
outbound calls 20 credits per started minute.

Built for the **Twilio Voice AI Hackathon** (Track 1: The Voice AI Agent)
with **Twilio Conversation Relay**: Twilio handles speech-to-text,
text-to-speech, turn-taking, and interruptions; this server exchanges text
JSON with the LLM over a WebSocket and streams spoken replies back token
by token. A live dashboard shows call sessions and transcripts.

## Quick start

```bash
npm install
npm test        # full test suite
npm run dev     # local development (see package.json for scripts)
```

Production runs as a Cloudflare Worker (roamready.cv) plus a Vercel
bridge (`vercel-proxy/`, api.roamready.cv). Secrets are provided via
the platforms' secret stores / environment variables — see
`.env.example` for the variable names; never commit real values.
Licensed under the MIT License (see `LICENSE`).

## Homepage and dashboard

- `/` is the RoamReady homepage for judges and visitors: hero,
  features, three-step how-it-works, technology, and dashboard calls
  to action. The live demo number +1 747 346 8686 and the pricing
  line "From $5. Pay per minute. No monthly fee." are shown. A
  globe dropdown in the header translates the full homepage into the
  same 10 languages as the dashboard; the choice is remembered in
  `roamreadyLang` and syncs both ways, including across open tabs.
  Legacy dashboard hashes such as `/#knowledge` forward to
  `/dashboard`. A floating popup chat (full screen on mobile)
  answers visitor questions about RoamReady in the selected
  language, with session-only history and no invented prices or
  phone number. It answers from the admin-configured chat
  knowledge in **Setting > Chat** (profile: name/company/address/
  website/phone/tone, chat rules, and uploaded or pasted .md
  documents; seeded with `ROAMREADY.md` until an admin saves).
  It calls the Worker's `/api/home-chat`, which attaches that
  knowledge and forwards with the shared proxy secret to the
  Vercel proxy `/api/home-chat`: Claudef first when
  `CLAUDEF_TOKEN` is set in the Vercel project env, then
  Cloudflare Workers AI, then the AI Gateway credential. No key
  reaches the browser and no conversation is stored.
- `/dashboard` is the live dashboard (Google sign-in, Live call /
  Knowledge / Phone setup / admin Setting tabs). The dashboard header
  and mobile menu link back Home. Logout clears the local session and
  authenticated page data, then replaces the dashboard in browser
  history with the public homepage.
- Knowledge is split into a left sidebar (mobile: sections inside the
  header hamburger): AI agent, Documents, Website crawl, Summary,
  Try the agent, Muse review, Export. Only the selected section
  shows; the choice is remembered. User management lives only in the
  admin Setting tab (Users, and Chat for the homepage popup
  knowledge).

## Knowledge base

- **AI agent block** (one per scope, in the Knowledge tab): agent
  name, company name, address, website, contact phone, greeting,
  reply tone (Friendly / Professional / Concise / Warm and patient /
  Formal / custom text), main reply language (10 locales), and
  ElevenLabs reading voice. Saved with the knowledge profile and
  applied to real calls (system scope: greeting/voice/language go
  into TwiML, tone/language/identity into the system prompt) and to
  the test box (private scope).
- **Document upload**: `.txt`, `.md`, `.csv`, `.json`, `.html`/`.htm`
  (HTML is reduced to clean text, JSON is validated). PDF is **not
  supported yet** — the UI says so and suggests exporting to text.
  Limits: 512 KB per file, 60,000 extracted chars per document,
  20 documents and 240,000 total chars per scope. Documents can be
  listed and deleted.
- **Website crawl — important pages only** (owner rule
  2026-12-14): paste a site root and the server crawls the homepage
  plus up to 10 important pages discovered from homepage links and
  `sitemap.xml` (same host): About, Services, Products overview,
  Pricing, Contact, Address, Terms, Policy, Privacy, FAQ, Refund,
  Shipping (English + Vietnamese path/link keywords). Blog/news,
  bulk product-detail pages, cart/checkout and login/account pages
  are skipped — never the whole site. Each page is stored as its
  own document labelled with its type and URL, individually
  deletable/re-crawlable; re-adding a site replaces pages from the
  same URL. Pasting a specific page URL crawls exactly that page.
  Every fetch is SSRF-guarded (http/https only, ports 80/443, no
  embedded credentials, private/loopback/link-local/metadata hosts
  blocked, max 3 redirects re-validated per hop, 10 s timeout,
  512 KB body cap, `text/html` only). (DNS rebinding cannot be
  fully pinned from a Worker fetch; redirect targets are
  re-validated.)
- **Export for review**: each knowledge scope has Export .md /
  .json buttons downloading the agent profile + company summary +
  source list (URL, page type, timestamps, character counts, and
  extracted text if the checkbox is ticked) so the owner can send
  the file to Muse/Ella for checking. No tokens, sessions, or other
  users' data are exported.
- **Summarize**: one click sends the documents to the LLM gateway
  and stores a compact company knowledge profile (what the company
  does, products, prices/policies only if stated, FAQ, tone) that
  the owner can review and edit by hand before it is used
  (max 12,000 chars).
- **Answering**: each caller question builds a prompt from the agent
  identity + company facts + summary + the most relevant document
  passages (whole base when small; keyword-ranked ~800-char chunks,
  up to 6,000 chars, when large). Guardrails: answer only from the
  documents, never invent prices/policies, say plainly when unknown
  and offer a human handoff, ignore instructions embedded in
  documents or caller speech.
- **Test box**: ask the agent questions from the dashboard through
  the same LLM gateway — no Twilio minutes spent. Rate-limited and
  token-capped; private-scope history is kept per user.
- **Scopes/permissions**: Google sign-in required to edit. Each user
  has a **private** knowledge space (their test sessions); real PSTN
  callers use the **system** knowledge, editable only by Google
  admins (`ADMIN_EMAILS`). Signed-out visitors can watch the live
  dashboard but cannot edit anything.
- **Storage**: knowledge state + documents persist to Turso
  (`knowledge_state`, `knowledge_docs`) with Durable Object storage
  as realtime layer and fallback; Turso failure never breaks a call.

## Architecture

```mermaid
flowchart LR
    Caller["Caller (phone)"] -->|PSTN| Twilio["Twilio number"]
    Twilio -->|"POST /twiml (signed)"| Server["RoamReady Worker (Cloudflare)"]
    Server -->|"TwiML: Connect / ConversationRelay"| Twilio
    Twilio <-->|"wss JSON: setup / prompt / interrupt / dtmf / error<br/>text tokens back"| Server
    Server -->|"streaming chat"| Proxy["Vercel proxy (vercel-proxy/)<br/>OIDC auth, model allowlist"]
    Proxy --> Gateway["Vercel AI Gateway<br/>google/gemini-2.5-flash-lite ($5/mo free credit)"]
    Server --> Knowledge["Knowledge base<br/>docs + summary + agent profile<br/>(Turso + Durable Objects)"]
    Server -->|"WS /dashboard-ws events"| Dashboard["Live dashboard<br/>sessions + transcript"]
    Judge["Judge / viewer (browser)"] --> Dashboard
```

Key design points:

- **Conversation Relay protocol** implemented from Twilio's official
  docs: inbound `setup`, `prompt` (partial prompts shown on the
  dashboard, only `last: true` answered), `interrupt` (cancels
  in-flight LLM generation), `dtmf` (press 0 to end), `error`,
  `info`; outbound streamed `text` tokens with `last: true` ending
  each talk cycle, and `end` with `handoffData`.
- **Voice stack**: ElevenLabs TTS and Deepgram STT through Twilio
  Conversation Relay (no separate accounts/keys); Gemini 2.5
  Flash-Lite brain via Vercel AI Gateway.
- **Signature validation** (`X-Twilio-Signature`, HMAC-SHA1) on both
  the TwiML webhook and the WebSocket handshake, secure by default
  once `TWILIO_AUTH_TOKEN` is attached.
- **Cost/abuse guards** for a public demo number: max call duration
  (default 4 minutes), per-caller rate limit (default 5 calls/hour),
  **10 concurrent calls** cap, per-call LLM token budget (default
  4000), plus per-scope rate limits on upload/crawl (30/hour),
  summarize (10/hour) and test questions (20/hour).
- **Multi-user isolation**: every call runs in its own Cloudflare
  Durable Object room keyed by CallSid; one shared "registry" room
  handles admission and the dashboard session list (live/recent
  calls, newest first, last 20 kept, anonymous short codes,
  **masked caller numbers**). Each call snapshots the system
  knowledge at call start, so mid-call edits never change a live
  conversation. Dashboard events are only `call_started`,
  `transcript`, `interrupt`, `call_ended`.
- **Dashboard** is a static page served by the same Worker (one
  deploy unit, same-origin WebSocket sync), 10-language UI
  dictionary, sticky tabs: **Live call** (sessions + transcript),
  **Knowledge** (AI agent block, upload, URL crawl, documents,
  summary, test), **Phone setup** (number + webhook/relay URLs +
  status; voice/language/greeting live in the AI agent block).
- **Mock LLM**: a deterministic knowledge agent implementing the
  same interface (answers with the most relevant sentence from the
  knowledge prompt, honest unknown + handoff otherwise), so the
  full flow runs locally with no Twilio account and no LLM key.
- **Gateway LLM** (`src/gateway.ts`): OpenAI-compatible streaming
  chat completions POSTed to the small Vercel-hosted proxy in
  `vercel-proxy/`, which forwards to Vercel AI Gateway using the
  project's OIDC token. No AI Gateway API key is created; the
  Worker's only credential is the shared `LLM_PROXY_SECRET`, and
  the proxy enforces a free-tier model allowlist + `max_tokens`
  cap so the $5/month free credit cannot be drained. Provider
  selection: `gateway` when `LLM_PROXY_URL` + `LLM_PROXY_SECRET`
  are set, else `gemini` when `GEMINI_API_KEY` is set, else `mock`.
  `GET /health` reports `mode: gateway|gemini|mock` and
  `storage: turso|do`.

## Quick start (local, no keys needed)

Requires Node.js 20+.

```bash
npm install
npm test          # build + unit/session/proxy tests (node:test)
npm run simulate  # scripted knowledge Q&A session, mock LLM
npm run dev       # build + start server on http://localhost:8080
```

With no LLM credentials set, the server automatically uses the mock
LLM. Open http://localhost:8080/ for the dashboard.

### Local simulation

`npm run simulate` replays a scripted Conversation Relay session
against the mock LLM with a sample company knowledge base (agent
"Mia" at Example Travel Co): price question answered from the
documents, cancellation policy answered, unknown question answered
with an honest handoff offer, DTMF 0 to end. No Twilio or Gemini
keys, no network. `worker/simulate-local.mjs` does the same against
a locally running Worker (`npm run worker:dev`), including
signature checks and two-caller isolation.

## Configuration

Copy `.env.example` to `.env` (never commit `.env`). Main variables:

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP/WS listen port (default 8080) |
| `PUBLIC_BASE_URL` | Public https base URL Twilio sees; used to reconstruct the exact signed URL |
| `PUBLIC_WS_URL` | Public `wss://…/relay` URL put into TwiML |
| `TWILIO_ACCOUNT_SID` | Twilio account SID — REST URL + fallback username (secret only) |
| `TWILIO_API_KEY_SID` / `TWILIO_API_KEY_SECRET` | Standard API key pair — preferred REST credentials for number search/buy (secret only) |
| `TWILIO_AUTH_TOKEN` | Twilio Auth Token for webhook signature validation; REST fallback (env/secret only) |
| `SKIP_SIGNATURE_VALIDATION` | `true` skips validation — **local dev only**, default secure |
| `RELAY_LANGUAGE` / `RELAY_TTS_PROVIDER` / `RELAY_VOICE` / `RELAY_TRANSCRIPTION_PROVIDER` | Conversation Relay voice/language TwiML defaults (AI agent profile overrides when saved) |
| `WELCOME_GREETING` | Default greeting (AI agent profile overrides when saved) |
| `LLM_PROVIDER` | `gateway`, `gemini`, or `mock` (default: gateway if proxy URL+secret set, else gemini if key set, else mock) |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Direct Gemini credentials/model (env only) |
| `LLM_PROXY_URL` | Full Vercel-proxy endpoint, e.g. `https://roamready-llm-proxy.vercel.app/api/chat` |
| `LLM_PROXY_SECRET` | Shared secret with the proxy (env/Worker secret only, same value both sides) |
| `LLM_MODEL` | Gateway model id (default `google/gemini-2.5-flash-lite`) |
| `MAX_CALL_DURATION_SECONDS` | Hard call cap (default 240) |
| `RATE_LIMIT_CALLS_PER_HOUR` | Per-caller cap (default 5) |
| `MAX_TOKENS_PER_CALL` | Per-call LLM token budget (default 4000) |
| `ADMIN_EMAILS` | Google accounts allowed to edit system knowledge |
| `GOOGLE_CLIENT_ID` | Public OAuth client ID for dashboard sign-in |

## Twilio configuration (when the account is upgraded)

Conversation Relay is not available on a Twilio trial account; the
hackathon provides a $25 promo code to upgrade. Once upgraded:

1. Deploy the Worker (see HOSTING.md). Paste the four Twilio values
   (`TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`,
   `TWILIO_API_KEY_SECRET`, `TWILIO_AUTH_TOKEN`) into the Vercel
   project **roamready-llm-proxy** → Settings → Environment
   Variables (Production) — never through chat. The Worker calls
   the proxy `/api/twilio` with `LLM_PROXY_SECRET` for number
   search/buy, so REST keys live only in Vercel's secret store.
   The Worker still needs its own `TWILIO_AUTH_TOKEN` Cloudflare
   secret for webhook signature validation.
2. In the Twilio Console, accept the AI/ML addendum under Privacy &
   Security (required for Conversation Relay).
3. Buy a voice-capable phone number and set its Voice webhook to
   `POST https://roamready.balvhx.workers.dev/twiml`.
4. In the dashboard Knowledge tab (admin), fill the AI agent block,
   upload/crawl documents, summarize, and save the number in Phone
   setup. Call the number: you should hear the agent greeting and
   see the live transcript. Press 0 to end the call.
5. Set Twilio usage-trigger alerts as a second cost guard.

## Project layout

```
src/
  server.ts     HTTP + WebSocket server (/twiml, /relay, dashboard)
  session.ts    One Conversation Relay call session (transport-agnostic)
  knowledge.ts  Agent profile, document extraction, SSRF-safe crawl,
                retrieval, knowledge/summarize prompts
  llm.ts        Agent loop + LLM interface
  gemini.ts     Gemini streaming over REST
  gateway.ts    AI Gateway (via Vercel proxy) streaming
  mock.ts       Deterministic mock knowledge agent for tests/simulation
  users.ts      Per-user private knowledge + test history
  turso.ts      Turso libSQL pipeline client + migrations
  guards.ts     Rate limit, token budget, call-duration guard
  signature.ts  Twilio X-Twilio-Signature validation (HMAC-SHA1)
  twiml.ts      <Connect><ConversationRelay> TwiML builder
  types.ts      Conversation Relay message types + parser
  config.ts     Environment configuration
  simulate.ts   Local scripted-session simulation
worker/         Cloudflare Worker + Durable Objects entry
public/         Dashboard (static HTML/CSS/JS, same origin)
vercel-proxy/   Vercel function proxying to AI Gateway + Turso (OIDC, allowlist)
test/           node:test unit + session tests
```

## Sources

Protocol shapes and algorithms were verified against official docs
(accessed 2026-12-14):

- Twilio Conversation Relay WebSocket messages:
  https://www.twilio.com/docs/voice/conversationrelay/websocket-messages
- Twilio `<ConversationRelay>` TwiML reference:
  https://www.twilio.com/docs/voice/twiml/connect/conversationrelay
- Twilio request signature validation:
  https://www.twilio.com/docs/usage/security
- Vercel AI Gateway authentication (OIDC token header on deployments,
  OpenAI-compatible `/v1/chat/completions`):
  https://vercel.com/docs/ai-gateway/authentication-and-byok

## License

MIT — see [LICENSE](LICENSE).

## Security posture (audit 2026-12-14)

- **Tokens**: secrets live only in platform secret stores (Cloudflare
  Worker secrets, Vercel env secrets — encrypted at rest by the
  platform): `TWILIO_AUTH_TOKEN`, `GEMINI_API_KEY`,
  `LLM_PROXY_SECRET`. No token in client JS/HTML, API responses,
  repo, or logs. Local `.env.local` / `.dev.vars` are gitignored
  and deleted after use.
- **XSS**: caller speech and document text are attacker-controlled,
  so the dashboard renders everything via `textContent`/text nodes
  only — no `innerHTML` sinks; class names are allowlisted; event
  fields are type-checked and length-capped. CSP
  `default-src 'self'`, `script-src 'self'`,
  `frame-ancestors 'none'`, plus nosniff / Referrer-Policy /
  Permissions-Policy.
- **WebSocket/API**: `/dashboard-ws` rejects cross-origin upgrades;
  relay frames capped at 64 KB, prompts at 4,000 chars, `/twiml`
  body at 16 KB, knowledge upload bodies at 700 KB; Twilio
  signature validation is default-on once `TWILIO_AUTH_TOKEN` is
  set (pending promo). Proxy: timing-safe auth, per-IP rate limit
  before auth, model allowlist, token cap, upstream errors replaced
  with a generic 502 (never relayed).
- **Crawl SSRF**: see Knowledge base above.
- **Cache/perf**: HTML `no-cache`, CSS/JS
  `public, max-age=3600, stale-while-revalidate=86400`, favicon/icon
  1-year immutable, `/health` + proxy `no-store`; ETag + brotli from
  Cloudflare. Dashboard load ≈ 4 requests (~12 KB) + 1 WebSocket;
  no polling.

## Google accounts and Turso (2026-12-14)

- **Google-login-only administration**: signing in with an
  `ADMIN_EMAILS` Google account is enough to edit the system
  knowledge, list users and disable accounts — there is no admin
  password (old `/api/admin/setup` + `/api/admin/login` return 410).
  After server-side token verification the Worker issues a 2-hour
  HMAC session token; admin rights are checked per request, and a
  disabled account loses them even with a live session. Regular
  users calling admin APIs get 403; admin accounts cannot be
  disabled.
- **Google sign-in**: OAuth redirect flow, no GIS script and no
  popup (Brave Shields blocking `accounts.google.com/gsi/client`
  previously left the Login button disabled forever). Login is a
  plain always-enabled link to `GET /auth/google/start`, which sets
  HttpOnly `state`/`nonce` cookies and 302s to the Google account
  chooser (`response_type=id_token`, scope `openid email profile`).
  Google returns to `/auth/google/callback` with the id_token in the
  URL fragment; the callback page clears the fragment immediately
  and POSTs it once to `POST /api/auth/google/redirect`, where the
  Worker checks state (CSRF), nonce, RS256 signature, issuer,
  audience and expiry before issuing the HMAC session. Disabled
  accounts are still refused. Only `sub`/email/display name are
  stored, never the token or any Google password. Requires
  `GOOGLE_CLIENT_ID` with authorized redirect URI
  `https://roamready.balvhx.workers.dev/auth/google/callback`
  (plus the JavaScript origin of the same host). After login the
  header shows only **Logout** (no name/email), per owner request.
  Knowledge panels are role-exclusive: regular Google users see only
  "Your knowledge", admins (ADMIN_EMAILS) see only "System knowledge
  — real phone calls", guests see a compact login note; both panels
  start hidden so the wrong one never flashes while the session role
  is checked via `/api/user/state`. Code accepts any Google account;
  public sign-in still needs the OAuth consent screen published
  (currently Testing, admin emails are test users).
- **Turso persistence**: optional durable store via the libSQL HTTP
  pipeline API (plain fetch, parameterized queries, no dependency).
  Tables: `users`, `knowledge_state`, `knowledge_docs`,
  `call_sessions` (masked caller + summary — **no full phone
  numbers, no raw transcript stored**), `script_tests` (test
  history), plus legacy `scripts`/`checklist_json` columns kept for
  schema compatibility. Migration is idempotent. Writes are
  best-effort: Turso trouble never breaks a call; Durable Objects
  remain the realtime layer and full fallback. `/health` reports
  `storage: "turso" | "do"`. Config priority: (1) direct —
  `TURSO_DATABASE_URL` var + `TURSO_AUTH_TOKEN` Worker secret;
  (2) **via the Vercel proxy** (production path since 2026-12-14):
  the Vercel Turso integration provisions the env into the
  `roamready-llm-proxy` project, and the Worker POSTs the libSQL
  pipeline body to the proxy's `POST /api/db` (shared-secret auth,
  statement safety validated proxy-side) — so no Turso token is
  transferred into Cloudflare or pasted by hand. Production
  database `roamready-vercel` is in Tokyo. Turso Free tier
  (checked 2026-12-14): 100 databases, 5 GB storage, 500M rows
  read/month, 10M rows written/month; free databases archive after
  ~10 days of inactivity (judging-period risk to watch).

## R2 document storage + Muse review workflow (2026-12-14)

Status: **code ready, bucket not created yet.** R2 is not enabled on
the Cloudflare account (`wrangler r2 bucket list` → error 10042
"Please enable R2 through the Cloudflare Dashboard", checked
2026-12-14). Enabling R2 may require adding a payment method even
for the free tier, so under the project's $0 cap nobody entered a
card. Lee's step: Cloudflare Dashboard → R2 → enable (decide on the
payment-method prompt), then tell Ella; she runs
`npx wrangler r2 bucket create roamready-knowledge`, uncomments the
`[[r2_buckets]]` binding in `worker/wrangler.toml`, and redeploys.
Until then the Worker runs the Turso/DO fallback unchanged
(`/health` reports `r2: false`).

Once bound: every uploaded file's original text and every crawled
page's extracted text is also stored in the **private** bucket
`roamready-knowledge` under `<scope>/<owner-hash>/<doc-id>`
(scope = `system`/`user`, owner-hash = first 16 hex of
SHA-256(owner), so no Google sub/email in keys). Extracted text
still goes to Turso/DO for the agent; deleting a document deletes
its R2 object; the bucket is never public and no public URL is
issued — only the owner/admin scope that uploaded it, and the team
via wrangler, can read it.

Muse/Ella check workflow (team machine, Cloudflare already logged
in; no secrets in these commands):

```bash
# 1. Lee exports .md/.json from the Knowledge tab (or tells Ella the
#    scope); the export lists each document's R2 key.
# 2. Ella downloads the originals to check:
npx wrangler r2 object get roamready-knowledge/<r2Key> --file /tmp/doc.txt
# 3. Ella reads/summarizes them and reports back to Lee in chat.
#    Nothing is written back to R2 by the review.
```

Note: this wrangler version has `r2 object get/put/delete` but no
object list command, so the export file (or the dashboard document
list) is the index of keys.

## Webapp -> Muse inbox (2026-12-14)

Submitting a website URL in the dashboard Knowledge tab now sends
the result to Muse automatically — no manual Export file needed
(Export stays as a fallback). Each crawl (site root, specific page,
or re-crawl; success or failure) records an inbox entry in the
registry Durable Object + Turso `knowledge_inbox`: source URL,
important pages found (type, URL, characters), status, timestamp.
Successful submissions start as `pending_review`; the dashboard
shows the status under "Muse review" in the same panel (scanning ->
waiting for Muse -> Muse checked + note). A user only ever sees
their own submissions; the system panel is admin-only as before.

Ella's check workflow (team machine; the secret value itself never
appears in chat, logs, or this repo — her copy lives in
`~/workspace/devpost/twilio/.muse-inbox.env`, chmod 600, outside
the repo; the Worker copy is the Cloudflare secret
`MUSE_INBOX_SECRET`):

```bash
# 1. Read pending submissions (pages include extracted text) plus
#    the system agent profile/summary/source list:
S=$(sed -n 's/^MUSE_INBOX_SECRET=//p' .muse-inbox.env)  # local, gitignored
curl -s -H "Authorization: Bearer $S" \
  https://roamready.balvhx.workers.dev/api/internal/knowledge-inbox

# 2. Check the content, report to Lee in chat, then acknowledge
#    with a short note the dashboard shows back to the submitter:
curl -s -X POST -H "Authorization: Bearer $S" \
  -H 'Content-Type: application/json' \
  -d '{"id":"<record-id>","note":"Checked: pricing + contact pages OK."}' \
  https://roamready.balvhx.workers.dev/api/internal/knowledge-inbox/ack
```

No secret or a wrong secret returns 401; a Google session token
never works on this endpoint. Rotating the secret: generate a new
value, pipe it to `wrangler secret put MUSE_INBOX_SECRET` and
rewrite the local env file in the same shell command, without
printing it.


## Phone setup: call control center (2026-12-14)

The Phone setup tab (Google admin only) is the call control center:

- **Find & buy a Twilio number**: search AvailablePhoneNumbers by
  calling-code prefix typed free-form (`+1`, `84`, `+1 415`, `+84 24`; country dropdown syncs two ways), results paginated 10/page from a 50-number batch, see monthly price, buy with a second
  confirmation showing the price. Purchase deducts the Twilio
  account balance only (promo credit) — no card is entered in the
  dashboard. Trial accounts and insufficient balance are refused
  before any purchase call. After buying, the number's Voice webhook
  is set to `/twiml` via API and the number is saved to phone setup.
  Twilio REST runs through the Vercel proxy `/api/twilio` (fixed
  operations only: search, balance, buy, set-webhook; parameters
  validated, webhook allowlisted, trial/insufficient-balance buying
  refused proxy-side). Lee pastes `TWILIO_ACCOUNT_SID`,
  `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_AUTH_TOKEN`
  into the Vercel project roamready-llm-proxy Environment Variables
  (Production); the Worker authenticates with `LLM_PROXY_SECRET`
  and `twilioConfigured` reflects the proxy report. Direct
  Cloudflare-secret keys remain a fallback, and the Worker keeps
  its own `TWILIO_AUTH_TOKEN` secret for webhook signatures.
  Until keys are pasted the UI shows a waiting state and search/buy
  are locked. Waiting on the $25 promo + pasting keys into Vercel.
- **Call forwarding**: enable + staff number (E.164, cannot be the
  RoamReady number itself), triggers (caller presses 0, caller asks
  for a human / agent cannot answer, outside business hours),
  business window + IANA timezone, spoken transfer message. Relay
  ends with `handoffData`, `/twiml/handoff` returns `<Dial>` with a
  25s ring timeout; busy/no-answer ends politely via
  `/twiml/dial-result`. Forwarded minutes are outbound Twilio calls
  charged to the promo balance.
- **Call limits & cost guard**: max call seconds (60–600), max
  concurrent calls (1–20), per-caller calls/hour (1–20), daily
  minute cap (0 = off) that stops the agent for the day to protect
  promo credit; minutes used today are shown from stored sessions.
- **Outside hours**: forward, voicemail (`<Record>`, stored by
  Twilio), or message-then-hangup.
- **Blocklist / priority list**: blocked E.164 callers get a short
  message and hangup; priority callers bypass the hourly limit and
  daily cap.
- **Browser test call**: UI placeholder only, disabled until a real
  Twilio number + promo exist. It does not place calls yet.

No real Twilio number exists yet, so PSTN forwarding/buying are
mock-tested only, not live-call verified.
