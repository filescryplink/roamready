import { test } from "node:test";
import assert from "node:assert/strict";
import { mapDiditStatus, parseDiditEvent, diditSessionBody } from "../src/didit";

test("didit: status mapping + event parse + session body", () => {
  assert.equal(mapDiditStatus("Approved"), "approved");
  assert.equal(mapDiditStatus("In Review"), "in_review");
  assert.equal(mapDiditStatus("Awaiting User"), "in_progress");
  assert.equal(mapDiditStatus("Declined"), "declined");
  assert.deepEqual(parseDiditEvent({ session_id: "s1", vendor_data: "u1", status: "Approved" }),
    { sessionId: "s1", vendorData: "u1", status: "approved" });
  const body = diditSessionBody({ workflowId: "w", vendorData: "u", callback: "https://x" });
  assert.equal(body.workflow_id, "w");
  assert.equal(body.vendor_data, "u");
});
