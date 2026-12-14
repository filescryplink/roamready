import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  ackInboxRecord,
  addInboxRecord,
  createInboxRecord,
  inboxForScope,
  parseInboxRecords,
  publicInboxRecord,
  verifyInboxSecret,
} from "../src/muse-inbox";

function record(id: string, scope: "user" | "system", ownerSub: string) {
  return createInboxRecord({
    id,
    scope,
    ownerSub,
    submittedBy: "owner@example.com",
    sourceUrl: "https://example.com",
    pages: [
      { pageType: "Home", title: "Home", url: "https://example.com/", chars: 100, docId: "d1" },
      { pageType: "Pricing", title: "Pricing", url: "https://example.com/pricing", chars: 50, docId: "d2" },
    ],
    now: 1000,
  });
}

test("URL submission becomes a pending Muse review record", () => {
  const r = record("r1", "system", "admin-sub");
  assert.equal(r.status, "pending_review");
  assert.equal(r.totalChars, 150);
  assert.equal(r.pages.length, 2);
  const failed = createInboxRecord({
    id: "r2", scope: "user", ownerSub: "u1", submittedBy: "",
    sourceUrl: "https://bad.example", pages: [], error: "HTTP 404", now: 2000,
  });
  assert.equal(failed.status, "failed");
  assert.equal(failed.error, "HTTP 404");
});

test("ack marks reviewed with note; unknown id rejected", () => {
  const records = addInboxRecord([], record("r1", "system", "admin-sub"));
  const acked = ackInboxRecord(records, "r1", "Checked: pricing page OK.", 3000);
  assert.ok(acked.ok);
  if (acked.ok) {
    assert.equal(acked.record.status, "reviewed");
    assert.equal(acked.record.reviewedAt, 3000);
    assert.equal(acked.record.reviewNote, "Checked: pricing page OK.");
  }
  assert.equal(ackInboxRecord(records, "nope", "", 3000).ok, false);
  assert.equal(ackInboxRecord(records, "", "", 3000).ok, false);
});

test("dashboard scope view never leaks another user's submissions", () => {
  const records = [
    record("sys", "system", "admin-sub"),
    record("mine", "user", "u1"),
    record("theirs", "user", "u2"),
  ];
  assert.deepEqual(
    inboxForScope(records, "user", "u1").map((r) => r.id),
    ["mine"],
  );
  assert.deepEqual(
    inboxForScope(records, "system", "anyone").map((r) => r.id),
    ["sys"],
  );
  const pub = publicInboxRecord(records[0]) as Record<string, unknown>;
  assert.equal("ownerSub" in pub, false);
  assert.equal("submittedBy" in pub, false);
});

test("stored records parse defensively", () => {
  assert.deepEqual(parseInboxRecords("garbage"), []);
  const parsed = parseInboxRecords([{ id: "x", status: "weird", pages: "no" }]);
  assert.equal(parsed[0].status, "pending_review");
  assert.deepEqual(parsed[0].pages, []);
});

test("inbox secret check: only the exact secret passes", async () => {
  assert.equal(await verifyInboxSecret("s3cret-value", "s3cret-value"), true);
  assert.equal(await verifyInboxSecret("wrong", "s3cret-value"), false);
  assert.equal(await verifyInboxSecret("", "s3cret-value"), false);
  assert.equal(await verifyInboxSecret("s3cret-value", undefined), false);
  assert.equal(await verifyInboxSecret("s3cret-value", ""), false);
});

test("internal endpoint requires the dedicated secret, UI shows status", async () => {
  const worker = await readFile("worker/index.ts", "utf8");
  assert.match(worker, /\/api\/internal\/knowledge-inbox/);
  assert.match(worker, /verifyInboxSecret\(token, env\.MUSE_INBOX_SECRET\)/);
  assert.match(worker, /status: 401|401\)/);
  // Crawl submissions are recorded for Muse in both scopes.
  assert.match(worker, /createInboxRecord/);
  assert.match(worker, /pending_review|recordInbox/);
  const html = await readFile("public/dashboard.html", "utf8");
  assert.match(html, /id="user-inbox-list"/);
  assert.match(html, /id="system-inbox-list"/);
  const js = await readFile("public/app.js", "utf8");
  assert.match(js, /inboxPending/);
  assert.match(js, /Chờ Muse kiểm tra/);
  assert.match(js, /Muse đã kiểm tra/);
});
