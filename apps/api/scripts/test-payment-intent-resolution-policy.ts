import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { commands, responseStatus, requestHash, hashIdempotencyKey } from "../src/resolutions/resolution.policy";

const proposalId = randomUUID();
for (const type of ["COMPLETION", "REFUND"] as const) {
  assert.ok(commands.proposal.safeParse({ type }).success);
  assert.ok(!commands.proposal.safeParse({ type, actorId: randomUUID() }).success);
  const accept = { action: "respond", proposalId, decision: "ACCEPT" } as const;
  const decline = { ...accept, decision: "DECLINE" } as const;
  assert.equal(responseStatus(type, accept), type + "_READY");
  assert.equal(responseStatus(type, decline), "DECLINED");
  assert.equal(responseStatus(type, { action: "cancel", proposalId }), "CANCELLED");
  assert.notEqual(requestHash(accept), requestHash(decline));
  assert.notEqual(requestHash(accept), requestHash({ ...accept, proposalId: randomUUID() }));
}
assert.ok(!commands.respond.safeParse({ decision: "ACCEPT" }).success);
assert.ok(!commands.respond.safeParse({ proposalId, decision: "REFUND" }).success);
assert.ok(!commands.cancel.safeParse({ proposalId, status: "CANCELLED" }).success);
assert.match(hashIdempotencyKey("test-idempotency"), /^[0-9a-f]{64}$/);
console.log("FE-4E.1 resolution policy tests: PASS");
