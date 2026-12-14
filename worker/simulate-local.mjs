/**
 * Replay a company-knowledge Q&A scenario against a locally running Worker
 * (`npm run worker:dev` with worker/.dev.vars copied from
 * .dev.vars.example). Mock LLM, throwaway local token, no network
 * beyond 127.0.0.1. Exits non-zero on any failed check.
 *
 *   cp worker/.dev.vars.example worker/.dev.vars
 *   npm run worker:dev          # terminal 1
 *   node worker/simulate-local.mjs   # terminal 2
 */
import { createHmac } from "node:crypto";
import WebSocket from "ws";

const BASE = process.env.WORKER_BASE ?? "http://127.0.0.1:8787";
const TOKEN = "local-test-token-not-a-real-secret";
const WS_URL = "ws://127.0.0.1:8787/relay?call=CA-local-tokyo";
const WS_URL_B = "ws://127.0.0.1:8787/relay?call=CA-local-seoul";

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

function sign(url, params = {}) {
  const data = Object.keys(params)
    .sort()
    .reduce((acc, k) => acc + k + params[k], url);
  return createHmac("sha1", TOKEN).update(data).digest("base64");
}

// /health
const health = await fetch(`${BASE}/health`);
const healthBody = await health.json().catch(() => ({}));
check("GET /health", health.status === 200 && healthBody.ok === true, JSON.stringify(healthBody));

// Dashboard static assets
const dash = await fetch(`${BASE}/`);
const dashHtml = await dash.text();
check("GET / dashboard", dash.status === 200 && dashHtml.includes("Knowledge") && !dashHtml.includes("SIMULATED"));
const css = await fetch(`${BASE}/styles.css`);
check("GET /styles.css", css.status === 200);
const js = await fetch(`${BASE}/app.js`);
check("GET /app.js", js.status === 200);

// /twiml unsigned rejected, signed accepted
const form = { From: "+15550001001", To: "+15550001002", CallSid: "CA-local-test" };
const unsigned = await fetch(`${BASE}/twiml`, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(form),
});
check("POST /twiml unsigned -> 403", unsigned.status === 403, `got ${unsigned.status}`);

const signed = await fetch(`${BASE}/twiml`, {
  method: "POST",
  headers: {
    "Content-Type": "application/x-www-form-urlencoded",
    "x-twilio-signature": sign(`${BASE}/twiml`, form),
  },
  body: new URLSearchParams(form),
});
const twiml = await signed.text();
check(
  "POST /twiml signed -> ConversationRelay TwiML",
  signed.status === 200 && twiml.includes("<ConversationRelay") && twiml.includes("call=CA-local-test"),
  twiml.slice(0, 160),
);

// Dashboard socket collects events during the call.
const dashboardEvents = [];
const dashboard = new WebSocket(`${BASE.replace("http", "ws")}/dashboard-ws`);
await new Promise((resolve, reject) => {
  dashboard.once("open", resolve);
  dashboard.once("error", reject);
});
dashboard.on("message", (data) => {
  try {
    const msg = JSON.parse(data.toString());
    if (msg.kind === "event") dashboardEvents.push(msg.event);
    else if (msg.kind === "snapshot") {
      for (const s of msg.sessions) dashboardEvents.push(...(s.events ?? []));
      dashboardEvents.push({ kind: "_snapshot", sessions: msg.sessions });
    } else if (msg.kind === "sessions") {
      dashboardEvents.push({ kind: "_sessions", sessions: msg.sessions });
    }
  } catch {}
});
check("WS /dashboard-ws connected", dashboard.readyState === WebSocket.OPEN);

// Relay socket unsigned must be rejected.
const unsignedRelayStatus = await new Promise((resolve) => {
  const ws = new WebSocket(WS_URL);
  ws.once("open", () => {
    ws.close();
    resolve(101);
  });
  ws.once("error", (err) => resolve(err.message.includes("403") ? 403 : err.message));
});
check("WS /relay unsigned -> 403", unsignedRelayStatus === 403, `got ${unsignedRelayStatus}`);

// Relay socket signed: replay the knowledge Q&A script.
const relay = new WebSocket(WS_URL, {
  headers: { "x-twilio-signature": sign(WS_URL) },
});
const outbound = [];
relay.on("message", (data) => {
  try {
    outbound.push(JSON.parse(data.toString()));
  } catch {}
});
await new Promise((resolve, reject) => {
  relay.once("open", resolve);
  relay.once("error", reject);
});
check("WS /relay signed connected", relay.readyState === WebSocket.OPEN);

const script = [
  {
    type: "setup",
    sessionId: "VX-local",
    accountSid: "AC-local",
    callSid: "CA-local-tokyo",
    from: "+15550001001",
    to: "+15550001002",
    direction: "inbound",
    callStatus: "RINGING",
    customParameters: {},
  },
  { type: "prompt", voicePrompt: "Hi, what are your opening hours on weekends?", lang: "en-US", last: true },
  { type: "prompt", voicePrompt: "And where is your office located?", lang: "en-US", last: true },
  { type: "prompt", voicePrompt: "Do you offer refunds if I cancel?", lang: "en-US", last: true },
  { type: "dtmf", digit: "0" },
];

async function waitFor(predicate, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  console.log(`  (timed out waiting for ${label})`);
  return false;
}

// Second concurrent caller in its own room (multi-user isolation).
const relayB = new WebSocket(WS_URL_B, {
  headers: { "x-twilio-signature": sign(WS_URL_B) },
});
const outboundB = [];
relayB.on("message", (data) => {
  try { outboundB.push(JSON.parse(data.toString())); } catch {}
});
await new Promise((resolve, reject) => {
  relayB.once("open", resolve);
  relayB.once("error", reject);
});
check("WS /relay second caller connected", relayB.readyState === WebSocket.OPEN);
relayB.send(JSON.stringify({
  type: "setup", sessionId: "VX-local-b", accountSid: "AC-local",
  callSid: "CA-local-seoul", from: "+84900000731", to: "+15550001002",
  direction: "inbound", callStatus: "RINGING", customParameters: {},
}));
relayB.send(JSON.stringify({
  type: "prompt",
  voicePrompt: "Hi, do you deliver to my hotel?",
  lang: "en-US", last: true,
}));

let turnsDone = 0;
for (const msg of script) {
  relay.send(JSON.stringify(msg));
  if (msg.type === "prompt") {
    turnsDone++;
    const expected = turnsDone;
    await waitFor(
      () => outbound.filter((m) => m.type === "text" && m.last).length >= expected,
      5000,
      `agent turn ${expected}`,
    );
  }
}
const gotEnd = await waitFor(() => outbound.some((m) => m.type === "end"), 5000, "end message");
const textTokens = outbound.filter((m) => m.type === "text").length;
check("Relay session ended with end message", gotEnd);
check("Relay streamed text tokens", textTokens > 0, `${textTokens} tokens`);

await waitFor(
  () => dashboardEvents.some((e) => e.kind === "call_ended"),
  5000,
  "dashboard call_ended",
);
check(
  "Dashboard has no demo checklist events",
  !dashboardEvents.some((e) => e.kind === "checklist" || e.kind === "tool_call"),
);
check(
  "Dashboard saw call_started + transcripts",
  dashboardEvents.some((e) => e.kind === "call_started") &&
    dashboardEvents.filter((e) => e.kind === "transcript").length >= 4,
  `${dashboardEvents.length} events`,
);

const tokyoEvents = dashboardEvents.filter((e) => e.callSid === "CA-local-tokyo");
const seoulEvents = dashboardEvents.filter((e) => e.callSid === "CA-local-seoul");
check(
  "Multi-user: transcripts isolated per session",
  tokyoEvents.some((e) => e.kind === "transcript" && /opening hours/.test(e.text ?? "")) &&
    !tokyoEvents.some((e) => /deliver to my hotel/.test(e.text ?? "")) &&
    seoulEvents.some((e) => e.kind === "transcript" && /deliver to my hotel/.test(e.text ?? "")) &&
    !seoulEvents.some((e) => /opening hours/.test(e.text ?? "")),
  `tokyo=${tokyoEvents.length} seoul=${seoulEvents.length}`,
);
const sessionsMsg = [...dashboardEvents].reverse().find((e) => e.kind === "_sessions");
check(
  "Multi-user: session list has both calls, numbers masked",
  Boolean(sessionsMsg) &&
    sessionsMsg.sessions.length >= 2 &&
    sessionsMsg.sessions.every((s) => !/84900000731|15550001001/.test(s.maskedFrom)) &&
    sessionsMsg.sessions.some((s) => s.maskedFrom.includes("731")),
  JSON.stringify(sessionsMsg?.sessions?.map((s) => [s.code, s.maskedFrom, s.status])),
);
check(
  "Multi-user: second caller got its own agent reply",
  outboundB.some((m) => m.type === "text" && m.last),
  `${outboundB.length} messages`,
);

relay.close();
relayB.close();
dashboard.close();
console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
