# RoamReady LLM proxy (Vercel)

Tiny authenticated streaming proxy between the RoamReady Cloudflare
Worker and **Vercel AI Gateway**. It exists so no AI Gateway API key
ever has to be created or transferred: deployed on Vercel, the
function authenticates to AI Gateway with the project's OIDC token,
spending the team's **$5/month free AI Gateway credit**
(model `google/gemini-2.5-flash-lite`, a free-credit model).

```
Cloudflare Worker ──POST /api/chat──▶ this proxy ──▶ ai-gateway.vercel.sh/v1/chat/completions
  Authorization: Bearer LLM_PROXY_SECRET      Authorization: Bearer <OIDC token>
```

## Guards (credit protection)

- Shared-secret auth, timing-safe compare (`LLM_PROXY_SECRET` env).
- Model allowlist: `google/gemini-2.5-flash-lite` and
  `google/gemini-2.5-flash` only — anything else is rejected (403).
- `max_tokens` clamped server-side to 800; routing overrides dropped.
- Body ≤ 256 KB, ≤ 60 messages, per-IP rate limit 30 requests/minute.
- SSE response streamed back unchanged; upstream errors pass through
  with their status, no secret material in responses or logs.

## Credential order

1. `x-vercel-oidc-token` request header — how Vercel passes the
   project OIDC token to each Function invocation on deployments.
2. `VERCEL_OIDC_TOKEN` env — only written locally by `vercel env pull`.
3. `AI_GATEWAY_API_KEY` env — manual fallback; not needed normally,
   and note the AI SDK docs warn a set API key takes priority over
   OIDC there, so leave it unset unless OIDC fails.

Source: Vercel docs, "AI Gateway Authentication and BYOK" (OIDC
tokens section), accessed 2026-12-14:
https://vercel.com/docs/ai-gateway/authentication-and-byok

## Deploy (Ella)

Secret values are injected via stdin pipes only — never typed into
chat, files, or logs. `LLM_PROXY_SECRET` must be the **same value**
here and as a Cloudflare Worker secret.

```bash
cd roamready/vercel-proxy
npx vercel link --yes --project roamready-llm-proxy   # team: vaytaichinhtop-4157s-projects
printf '%s' "$LLM_PROXY_SECRET" | npx vercel env add LLM_PROXY_SECRET production
npx vercel deploy --prod
# -> note the production URL, e.g. https://roamready-llm-proxy.vercel.app
curl -s https://<proxy-host>/api/chat   # {"ok":true,"service":"roamready-llm-proxy"}
```

Then wire the Worker (from `roamready/`):

```bash
printf '%s' "$LLM_PROXY_SECRET" | npx wrangler secret put LLM_PROXY_SECRET --config worker/wrangler.toml
# set LLM_PROXY_URL in worker/wrangler.toml [vars] to https://<proxy-host>/api/chat
npx wrangler deploy --config worker/wrangler.toml
curl -s https://roamready.balvhx.workers.dev/health   # mode: "gateway"
```

## Tests

```bash
npm test   # auth, allowlist, cap, rate limit, credential order
```

## Turso pipeline proxy (`/api/db`)

`POST /api/db` forwards libSQL pipeline requests to Turso so the
Turso token never leaves Vercel: attach the Vercel Turso
integration to this project and it provisions
`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` into the project env.
The RoamReady Worker authenticates with the same
`LLM_PROXY_SECRET`, the pipeline shape is validated (execute /
batch / close only, size caps, ATTACH/PRAGMA/VACUUM blocked), and
upstream errors return a generic 502. `GET /api/db` reports
`{ ok, tursoConfigured }` without values. If the integration env
is absent the endpoint returns 503 and the Worker falls back to
Durable Object storage.

## Twilio REST proxy (`/api/twilio`)

`POST /api/twilio` runs fixed Twilio operations for RoamReady
Phone setup so Twilio keys live in this project's env, like the
Turso token. Lee pastes `TWILIO_ACCOUNT_SID`,
`TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_AUTH_TOKEN`
into Settings → Environment Variables (Production) — never through
chat. The Worker authenticates with `LLM_PROXY_SECRET`; only
search / list-owned / balance / buy / set-webhook pass, parameters are
validated, the webhook URL is allowlisted to RoamReady `/twiml`,
and buying is refused while the account is a trial or the balance
cannot cover the rental (payment deducts promo balance only).
`GET /api/twilio` reports `{ ok, twilioConfigured }` without
values. Webhook signature validation stays in the Worker with its
own `TWILIO_AUTH_TOKEN` Cloudflare secret.

## Homepage popup chat (`/api/home-chat`)

`POST /api/home-chat` answers the public homepage popup. Only the
RoamReady Worker may call it (shared `LLM_PROXY_SECRET`); the
browser never sees a key and no conversation is stored. Guards:
≤ 12 messages, ≤ 1000 chars each, ≤ 350 output tokens, 12
requests/minute per visitor IP. The Worker passes the
admin-configured chat knowledge (dashboard Setting > Chat:
profile, rules, .md documents) as a capped `knowledge` string,
appended to the system prompt for every provider.

Primary brain is **Claudef** (Lee's gateway
`https://claudef.roamready.cv/v1/chat/completions`, OpenAI-compatible,
model `claude-sonnet-5-5`, override with `CLAUDEF_MODEL`). The model
reasons before answering, so requests use `max_tokens: 4000` (below
that the reply is empty/truncated); the visible reply is still
capped and the prompt asks for 2-4 sentences. To enable it, Lee
creates a **dedicated RoamReady token** in the gateway `/admin`
(so it can be revoked without touching other tokens) and adds it as
a Production env var to this Vercel project (value pasted by Lee
himself, never in chat/files/GitHub):

- `CLAUDEF_TOKEN` — gateway token, sent as the `x-api-key` header
  to the hardcoded `claudef.roamready.cv` host only.

Then redeploy this proxy; `GET /api/home-chat` reports
`claudefConfigured: true` and replies carry `provider: "claudef"`.
Until then — or on a Claudef 401 (token revoked), 402 (out of
credit), 429 (rate limit), timeout, or empty reply — the popup
falls through to **Cloudflare Workers AI** (REST API, model
`@cf/meta/llama-3.1-8b-instruct`, override with
`CLOUDFLARE_AI_MODEL`; enabled by `CLOUDFLARE_ACCOUNT_ID` +
`CLOUDFLARE_AI_API_TOKEN`, reported as `cloudflareAiConfigured`),
then to the existing AI Gateway credential as
`provider: "gateway-fallback"`. Upstream error bodies are never
relayed. The other Claudef endpoints (vision/image/video/
transcribe/speech/search) are deliberately not wired into the
popup: Twilio already does speech on calls, and media/search would
add cost and break the answer-only-from-verified-facts rule.

> Deployment: this proxy is connected to GitHub `filescryplink/roamready` (root directory `vercel-proxy`, production branch `main`) on Vercel project `roamready-llm-proxy`; pushes to `main` deploy production.
