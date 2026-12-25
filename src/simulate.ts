import { RateLimiter } from "./guards";
import {
  defaultKnowledgeState,
  KnowledgeState,
} from "./knowledge";
import { MockLlm } from "./mock";
import { DashboardEvent, RelaySession } from "./session";
import { InboundMessage, OutboundMessage } from "./types";

/**
 * Local simulation: replays a scripted Conversation Relay session
 * against the mock LLM with a small sample company knowledge base.
 * No Twilio account, no Gemini key, no network. Prints transcript.
 *
 * Run: npm run simulate
 */

const SAMPLE_KNOWLEDGE: KnowledgeState = {
  ...defaultKnowledgeState(),
  profile: {
    agentName: "Mia",
    companyName: "Example Travel Co",
    address: "12 Example Street",
    website: "https://example.com",
    contactPhone: "+1 555 000 1111",
    greeting: "Hello, this is Mia from Example Travel Co. How can I help?",
    tone: "Friendly",
    language: "en-US",
    voice: "",
    forwarding: { enabled: false, number: "", onHumanRequest: true, onDtmfZero: true },
  },
  summary:
    "Example Travel Co sells guided city tours. The Tokyo day tour costs 80 dollars per person and includes hotel pickup.",
  docs: [
    {
      id: "sample-1",
      title: "tours.txt",
      sourceType: "upload",
      sourceUrl: "",
      content:
        "The Tokyo day tour costs 80 dollars per person and includes hotel pickup. Tours run every day except Monday. Cancellation is free up to 24 hours before the tour.",
      chars: 160,
      createdAt: 0,
      updatedAt: 0,
    },
  ],
  version: 1,
};

const SCRIPT: InboundMessage[] = [
  {
    type: "setup",
    sessionId: "VX-simulated",
    accountSid: "AC-simulated",
    callSid: "CA-simulated-knowledge",
    from: "+15550001001",
    to: "+15550001002",
    direction: "inbound",
    callStatus: "RINGING",
    customParameters: {},
  },
  {
    type: "prompt",
    voicePrompt: "Hi, how much does the Tokyo day tour cost?",
    lang: "en-US",
    last: true,
  },
  {
    type: "prompt",
    voicePrompt: "What is your cancellation policy?",
    lang: "en-US",
    last: true,
  },
  {
    type: "prompt",
    voicePrompt: "Do you sell flights to Mars?",
    lang: "en-US",
    last: true,
  },
  { type: "dtmf", digit: "0" },
];

async function main(): Promise<void> {
  const sent: OutboundMessage[] = [];
  const events: DashboardEvent[] = [];
  const session = new RelaySession({
    llm: new MockLlm(),
    rateLimiter: new RateLimiter(5),
    maxCallDurationSeconds: 240,
    maxTokensPerCall: 4000,
    knowledge: SAMPLE_KNOWLEDGE,
    send: (msg) => sent.push(msg),
    onDashboardEvent: (event) => events.push(event),
    log: (m) => console.log(`  [log] ${m}`),
  });

  console.log("=== RoamReady local simulation (mock LLM, company knowledge) ===\n");

  for (const msg of SCRIPT) {
    if (msg.type === "prompt") console.log(`Caller: ${msg.voicePrompt}`);
    if (msg.type === "dtmf") console.log(`Caller: [pressed ${msg.digit}]`);
    const before = session.agentUtterances.length;
    await session.handleMessage(msg);
    for (const utterance of session.agentUtterances.slice(before)) {
      console.log(`Agent:  ${utterance}`);
    }
  }

  const textTokens = sent.filter((m) => m.type === "text").length;
  const endMessages = sent.filter((m) => m.type === "end");
  console.log(`\n--- Wire summary ---`);
  console.log(`Text token messages sent to Twilio: ${textTokens}`);
  console.log(`End messages: ${endMessages.length}`);
  console.log(`Dashboard events emitted: ${events.length}`);
  const answered = session.agentUtterances.some((u) => u.includes("80 dollars"));
  console.log(answered ? "Simulation PASSED: answered from knowledge." : "Simulation INCOMPLETE.");
  if (!answered) process.exitCode = 1;
}

void main();
