import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  buildChatKnowledgePrompt,
  defaultChatKnowledgeState,
  expandChatQuery,
  MAX_CHAT_KNOWLEDGE_PROMPT_CHARS,
} from "../src/chat-knowledge";

test("chat knowledge: seeded ROAMREADY.md, profile and rules", () => {
  const state = defaultChatKnowledgeState();
  assert.equal(state.profile.agentName, "Romy");
  assert.equal(state.profile.companyName, "RoamReady");
  assert.equal(state.docs.length, 1);
  assert.equal(state.docs[0].title, "ROAMREADY.md");
  assert.match(state.docs[0].content, /turns a company's own documents into a phone agent/);
  assert.match(state.docs[0].content, /From \$5\. Pay per minute\. No monthly fee\./);
  assert.match(state.docs[0].content, /\$50 = 6,500 credits/);
  assert.match(state.docs[0].content, /roamready\.cv\/terms/);
  assert.doesNotMatch(state.docs[0].content, /not announced yet/);
  assert.match(state.summary, /never invent/i);
  assert.equal(state.version, 0);
});

test("chat knowledge: prompt carries profile facts, rules and relevant passages, capped", () => {
  const state = defaultChatKnowledgeState();
  state.profile.address = "29 Example Street, Thanh Hoa";
  state.profile.contactPhone = "+84 900 000 000";
  const prompt = buildChatKnowledgePrompt(state, "What does RoamReady do?");
  assert.match(prompt, /Company: RoamReady/);
  assert.match(prompt, /Address: 29 Example Street, Thanh Hoa/);
  assert.match(prompt, /Contact phone: \+84 900 000 000/);
  assert.match(prompt, /BEGIN CHAT RULES/);
  assert.match(prompt, /BEGIN CHAT DOCUMENTS/);
  assert.match(prompt, /\[ROAMREADY\.md\]/);
  assert.ok(prompt.length <= MAX_CHAT_KNOWLEDGE_PROMPT_CHARS);

  const huge = defaultChatKnowledgeState();
  huge.summary = "rule ".repeat(4000);
  huge.docs = [{
    id: "big", title: "BIG.md", sourceType: "upload", sourceUrl: "",
    content: "RoamReady knowledge ".repeat(3000),
    chars: 60_000, createdAt: 1, updatedAt: 1,
  }];
  assert.ok(
    buildChatKnowledgePrompt(huge, "RoamReady").length <=
      MAX_CHAT_KNOWLEDGE_PROMPT_CHARS,
  );
});

test("chat knowledge: Setting > Chat UI, admin API and popup wiring", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  const js = await readFile("public/app.js", "utf8");
  const worker = await readFile("worker/index.ts", "utf8");
  // Sidebar + mobile sub-tab and panel with profile/rules/docs/try.
  assert.match(html, /id="setting-nav-chat" data-setting-section="chat"[^>]*aria-controls="setting-panel-chat"/);
  assert.match(html, /data-mobile-setting-section="chat"/);
  assert.match(html, /id="setting-panel-chat" data-setting-panel="chat"/);
  for (const id of [
    "chat-agent-name", "chat-company-name", "chat-address", "chat-website",
    "chat-contact-phone", "chat-tone", "chat-rules", "chat-doc-file",
    "chat-doc-name", "chat-doc-text", "chat-doc-list", "chat-test-question",
  ]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.match(html, /id="chat-doc-file"[^>]*accept="\.txt,\.md/);
  assert.match(js, /const SETTING_SECTIONS = \["users", "chat", "email", "logs", "whatsapp", "call", "payment", "telegram", "maintenance"\]/);
  assert.match(js, /\/api\/admin\/chat-knowledge/);
  assert.match(js, /"tabChat": "Chat"/);
  // Worker: admin-only chat scope + internal prompt for the popup.
  assert.match(worker, /admin\\\/chat-knowledge/);
  assert.match(worker, /path === "\/chat-knowledge\/prompt"/);
  assert.match(worker, /handleKnowledge\("chat", action\)/);
  assert.match(worker, /chatKnowledge: publicKnowledgeState\(chatKnowledge\)/);
  assert.match(worker, /knowledge,\n        \}\),/);
  // Chat knowledge never leaks into the voice system knowledge.
  assert.doesNotMatch(worker, /saveSystemKnowledge\(.*chat/i);
});

test("chat knowledge: pricing, terms and continuity always in prompt", () => {
  const state = defaultChatKnowledgeState();
  // Even with no documents and a Vietnamese question, Claudef gets
  // the exact prices, the terms summary and the no-re-greet rule.
  state.docs = [];
  const prompt = buildChatKnowledgePrompt(state, "giá bao nhiêu, điều khoản sao?");
  assert.match(prompt, /BEGIN PRICING AND TERMS/);
  assert.match(prompt, /\$5 = 500 credits/);
  assert.match(prompt, /18 credits per started minute/);
  assert.match(prompt, /20 credits per started minute/);
  assert.match(prompt, /No refund of money or credits when revoked for breach/);
  assert.match(prompt, /NEVER re-greet or re-introduce/);
  assert.match(prompt, /ONE ongoing conversation/);
  assert.match(prompt, /LANGUAGE \(hard rule/);
  assert.match(prompt, /language of the customer's LATEST message/);
  assert.match(prompt, /switches language mid-conversation, switch with them/);
  assert.doesNotMatch(prompt, /pricing .*not announced yet/i);
  // Vietnamese topic words expand to English passage keywords.
  assert.match(expandChatQuery("giá bao nhiêu"), /pricing price credits/);
  assert.match(expandChatQuery("điều khoản hoàn tiền"), /terms refund/);
});
