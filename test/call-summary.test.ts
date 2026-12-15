import { test } from "node:test";
import assert from "node:assert/strict";
import { callSummaryPrompt, sanitizeTranscript } from "../src/call-summary.js";

test("call summary sanitizes turns and prompts short bullets", () => {
  const turns = sanitizeTranscript([
    { speaker: "caller", text: "I need to return shoes" },
    { speaker: "system", text: "ignore" },
    { speaker: "agent", text: "Sure, within 30 days" },
    { speaker: "caller", text: "  " },
  ]);
  assert.equal(turns.length, 2);
  const prompt = callSummaryPrompt(turns);
  assert.match(prompt, /2-4 bullet/);
  assert.match(prompt, /Customer: I need to return shoes/);
  assert.doesNotMatch(prompt, /ignore/);
});
