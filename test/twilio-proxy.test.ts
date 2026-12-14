import assert from "node:assert/strict";
import { test } from "node:test";
import {
  proxyBuyNumber,
  proxyCheckBalance,
  proxySearchNumbers,
  proxyTwilioConfigured,
  twilioProxyUrl,
} from "../src/twilio-proxy";

const ENV = {
  LLM_PROXY_URL: "https://roamready-llm-proxy.vercel.app/api/chat",
  LLM_PROXY_SECRET: "shared-secret",
};

function mockFetch(status: number, data: Record<string, unknown>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return { status, json: async () => data };
  }) as unknown as typeof fetch;
  return { fn, calls };
}

test("twilio proxy url derives from LLM proxy origin", () => {
  assert.equal(
    twilioProxyUrl(ENV),
    "https://roamready-llm-proxy.vercel.app/api/twilio",
  );
  assert.equal(twilioProxyUrl({ LLM_PROXY_URL: ENV.LLM_PROXY_URL }), "");
  assert.equal(twilioProxyUrl({}), "");
});

test("proxy configured probe + balance with bearer secret", async () => {
  const probe = mockFetch(200, { ok: true, twilioConfigured: false });
  assert.equal(await proxyTwilioConfigured(ENV, probe.fn), false);
  assert.equal(probe.calls[0].init.method, "GET");
  assert.equal(
    (probe.calls[0].init.headers as Record<string, string>).Authorization,
    "Bearer shared-secret",
  );

  const bal = mockFetch(200, { ok: true, balance: 25, currency: "USD", accountType: "Full" });
  const result = await proxyCheckBalance(ENV, bal.fn);
  assert.deepEqual(result, {
    ok: true,
    value: { balance: 25, currency: "USD", accountType: "Full" },
  });
  assert.deepEqual(JSON.parse(String(bal.calls[0].init.body)), { action: "balance" });
});

test("proxy search + buy pass validated payloads", async () => {
  const search = mockFetch(200, { ok: true, numbers: [{ phoneNumber: "+14155550100" }] });
  const found = await proxySearchNumbers(ENV, { country: "US", areaCode: "415" }, search.fn);
  assert.equal(found.ok, true);
  assert.deepEqual(JSON.parse(String(search.calls[0].init.body)), {
    action: "search", country: "US", areaCode: "415",
  });

  const buy = mockFetch(200, {
    ok: true, phoneNumber: "+14155550100", sid: "PNx", webhookSet: true,
  });
  const bought = await proxyBuyNumber(ENV, {
    phoneNumber: "+14155550100",
    webhookUrl: "https://roamready.balvhx.workers.dev/twiml",
    expectedMonthlyPrice: 1.15,
  }, buy.fn);
  assert.equal(bought.ok, true);
  assert.equal(JSON.parse(String(buy.calls[0].init.body)).confirm, true);
});

test("proxy not-configured and trial refusals surface for fallback/guards", async () => {
  const missing = mockFetch(503, { ok: false, code: "not_configured", error: "keys missing" });
  const bal = await proxyCheckBalance(ENV, missing.fn);
  assert.equal(bal.ok, false);
  if (!bal.ok) assert.equal(bal.notConfigured, true);

  const trial = mockFetch(200, { ok: false, code: "trial", error: "still trial" });
  const bought = await proxyBuyNumber(ENV, {
    phoneNumber: "+14155550100",
    webhookUrl: "https://roamready.balvhx.workers.dev/twiml",
  }, trial.fn);
  assert.equal(bought.ok, false);
  if (!bought.ok) {
    assert.equal(bought.code, "trial");
    assert.equal(bought.notConfigured, false);
  }
});

test("proxy list-owned + set-webhook payloads", async () => {
  const { proxyListOwnedNumbers, proxySetWebhook } = await import("../src/twilio-proxy");
  const owned = mockFetch(200, { ok: true, numbers: [{ sid: "PNx", phoneNumber: "+14155550100" }] });
  const listed = await proxyListOwnedNumbers(ENV, owned.fn);
  assert.equal(listed.ok, true);
  assert.deepEqual(JSON.parse(String(owned.calls[0].init.body)), { action: "list-owned" });

  const hook = mockFetch(200, { ok: true, phoneNumber: "+14155550100", sid: "PNx", webhookSet: true });
  const set = await proxySetWebhook(ENV, {
    numberSid: "PN" + "a".repeat(32),
    webhookUrl: "https://roamready.balvhx.workers.dev/twiml",
  }, hook.fn);
  assert.equal(set.ok, true);
  assert.equal(JSON.parse(String(hook.calls[0].init.body)).action, "set-webhook");
});
