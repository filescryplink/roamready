import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

/* Lee 23/12/2026: reloading the whole webapp must stay on the page
   currently being accessed — main tab, section and every sub-tab. */

test("reload: every sub-tab is persisted and restored validated", async () => {
  const js = await readFile("public/app.js", "utf8");
  const cases: Array<[string, string, string]> = [
    // [allowed list, storage key, select function]
    ["OUTBOUND_SUBTABS", "roamreadyOutboundSubTab", "selectOutboundSubTab"],
    ["OUTBOUND_SETUP_SUBTABS", "roamreadyOutboundSetupSubTab",
      "selectOutboundSetupSubTab"],
    ["EMAIL_SUBTABS", "roamreadyEmailSubTab", "selectEmailSubtab"],
    ["MSG_TABS", "roamreadyMsgTab", "selectMsgTab"],
    ["USERS_SUBTABS", "roamreadyUsersSubTab", "selectUsersSubTab"],
    ["OWNED_OWNER_TABS", "roamreadyOwnedOwnerTab", "ownedOwnerTab"],
  ];
  for (const [list, key] of cases) {
    assert.match(js, new RegExp(
      list + "\\.includes\\(\\s*storageGet\\(\"localStorage\", \"" + key + "\"\\)\\)"),
      key + " restored validated against " + list);
    assert.match(js, new RegExp(
      "storageSet\\(\"localStorage\", \"" + key + "\""),
      key + " persisted on select");
  }
  // Restored values are applied at init, not just stored.
  assert.match(js, /selectMsgTab\(msgTab, false\);/);
  assert.match(js, /selectUsersSubTab\(usersSubTab\);/);
  assert.match(js, /tab\.dataset\.emailSubtab === emailSubTab/);
  assert.match(js, /panel\.dataset\.emailPanel !== emailSubTab/);
  assert.match(js, /selectOutboundSubTab\(outboundSubTab, false\);/);
  assert.match(js, /selectOutboundSetupSubTab\(outboundSetupSubTab, false\);/);
  // Owned numbers: restored owner tab wins, empty side falls back.
  assert.match(js, /const effectiveOwnedTab = ownedTabCounts\[ownedOwnerTab\] > 0/);
  assert.match(js, /row\.dataset\.ownerType !== effectiveOwnedTab/);
});

test("reload: Setting > Email loads the restored subtab, not Leads", async () => {
  const js = await readFile("public/app.js", "utf8");
  assert.match(js, /if \(name === "email"\) selectEmailSubtab\(emailSubTab\);/);
  assert.doesNotMatch(js, /if \(name === "email"\) loadEmailLeads\(\);/);
  // Each subtab still loads its own data when restored/selected.
  assert.match(js, /if \(name === "leads"\) loadEmailLeads\(\);/);
  assert.match(js, /if \(name === "reports"\) loadEmailReports\(\);/);
  assert.match(js, /if \(name === "sender"\) \{ loadSenderSettings\(\);/);
  // Invalid stored values fall back to Leads.
  assert.match(js, /const EMAIL_SUBTABS = \["leads", "sender", "reports"\];/);
  assert.match(js, /if \(!EMAIL_SUBTABS\.includes\(name\)\) name = "leads";/);
});

test("reload: role guards wait for bootstrap and never erase the saved page", async () => {
  const js = await readFile("public/app.js", "utf8");
  // Role unknown at script init: guards must not fire yet.
  assert.match(js, /let bootstrapRoleKnown = false;/);
  assert.match(js, /bootstrapRoleKnown = true;/);
  assert.match(js,
    /const roleFallback = name === "setting" && bootstrapRoleKnown && !isAdminUser;/);
  assert.match(js,
    /const roleFallback = bootstrapRoleKnown && !isAdminUser &&\s*\(name === "inbox" \|\| name === "export"\);/);
  assert.match(js, /bootstrapRoleKnown &&\s*\(\(!isAdminUser && \["overview","hours","limits"\]/);
  assert.match(js, /\(name === "call" && !callTabVisible\(\)\)/);
  assert.match(js,
    /const roleFallback = name === "rule" && bootstrapRoleKnown && !isAdminUser;/);
  // A role-forced fallback is shown but not persisted over the
  // saved place, so the admin's page survives a guest/user reload.
  assert.match(js, /if \(!roleFallback\) storageSet\("localStorage", "roamreadyTab", name\);/);
  assert.match(js, /if \(!roleFallback\) \{\s*storageSet\("localStorage", "roamreadyKnowledgeSection", name\);/);
  assert.match(js, /if \(!roleFallback\) \{\s*storageSet\("localStorage", "roamreadyPhoneSection", name\);/);
  assert.match(js, /if \(!roleFallback\) \{\s*storageSet\("localStorage", "roamreadyOutboundSubTab", name\);/);
  // After bootstrap the restored place is re-applied with the real
  // role (guards enforced, sub-page data loaded).
  assert.match(js, /selectKnowledgeSection\(knowledgeSection, false, null, false\);/);
  assert.match(js, /selectPhoneSection\(phoneSection, false\);/);
  assert.match(js, /if \(restoredTab\) activateTab\(restoredTab, false\);/);
});

test("reload: billing deep link still wins over the saved page", async () => {
  const js = await readFile("public/app.js", "utf8");
  assert.match(js, /if \(!restoreBillingReturn\(false\)\) \{\s*activateTab\(storageGet\("localStorage", "roamreadyTab"\)/);
  // Bootstrap re-apply happens before the billing hash is consumed.
  const reapply = js.indexOf("if (restoredTab) activateTab(restoredTab, false);");
  const billing = js.indexOf("restoreBillingReturn(true);");
  assert.ok(reapply > 0 && billing > reapply,
    "billing return must run after the restored-place re-apply");
});

test("reload: dashboard asset version bumped for cache-bust", async () => {
  const html = await readFile("public/dashboard.html", "utf8");
  assert.match(html, /app\.js\?v=20261224directweb5/);
  assert.match(html, /styles\.css\?v=20261224directweb5/);
});
