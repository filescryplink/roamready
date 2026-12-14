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
requests/minute per visitor IP.

Primary brain is **Cloudflare Workers AI** (REST API, model
`@cf/meta/llama-3.1-8b-instruct`, override with
`CLOUDFLARE_AI_MODEL`). To enable it, Lee adds two Production env
vars to this Vercel project (values pasted by Lee himself, never in
chat/files):

- `CLOUDFLARE_ACCOUNT_ID` — Cloudflare account ID.
- `CLOUDFLARE_AI_API_TOKEN` — API token with Workers AI permission.

Then redeploy this proxy; `GET /api/home-chat` reports
`cloudflareAiConfigured: true`. Until then (or if Cloudflare AI
errors) the existing AI Gateway credential answers as
`provider: "gateway-fallback"`.

> Deployment: this proxy is connected to GitHub `filescryplink/roamready` (root directory `vercel-proxy`, production branch `main`) on Vercel project `roamready-llm-proxy`; pushes to `main` deploy production.
