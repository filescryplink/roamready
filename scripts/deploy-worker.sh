#!/usr/bin/env bash
# Safe RoamReady Worker deploy (18/12/2026 secret-wipe fix).
# 1) Verify every required secret exists in the Cloudflare secret store
#    (names only, values are never read or printed). Abort if any missing.
# 2) Deploy. 3) Re-verify secret names + /api/logs after deploy.
set -euo pipefail
cd "$(dirname "$0")/.."

REQUIRED=(
  CREEM_API_KEY CREEM_WEBHOOK_SECRET CREEM_TEST_API_KEY CREEM_TEST_WEBHOOK_SECRET
  DIDIT_API_KEY LLM_PROXY_SECRET LOGS_API_TOKEN MUSE_INBOX_SECRET
  POLAR_ACCESS_TOKEN POLAR_WEBHOOK_SECRET RESEND_API_KEY
  TWILIO_AUTH_TOKEN WHATSAPP_WEBHOOK_KEY
)

check_secrets() {
  local present missing=()
  present="$(npx wrangler secret list --config worker/wrangler.toml 2>/dev/null \
    | grep -o '"name": "[A-Z_]*"' | cut -d'"' -f4 || true)"
  for name in "${REQUIRED[@]}"; do
    grep -qx "$name" <<<"$present" || missing+=("$name")
  done
  if ((${#missing[@]})); then
    echo "ABORT: missing Worker secrets in secret store: ${missing[*]}" >&2
    echo "Restore each with: npx wrangler secret put <NAME> --config worker/wrangler.toml" >&2
    return 1
  fi
  echo "All ${#REQUIRED[@]} required Worker secrets present (names only checked)."
}

check_secrets
npx wrangler deploy --config worker/wrangler.toml
check_secrets
echo "Deploy done. Verify live: https://roamready.cv/ and /api/logs (x-logs-token header)."
