import assert from "node:assert/strict";
import {
  computeResolutionRequestHash,
  deriveResolution,
  hashIdempotencyKey,
} from "../src/resolutions/resolution.policy";

assert.deepEqual(deriveResolution(null, null), {
  status: "PENDING", outcome: null, resolved: false,
});
assert.deepEqual(deriveResolution("COMPLETION", null), {
  status: "PENDING", outcome: null, resolved: false,
});
assert.deepEqual(deriveResolution("COMPLETION", "REFUND"), {
  status: "PENDING", outcome: null, resolved: false,
});
assert.deepEqual(deriveResolution("COMPLETION", "COMPLETION"), {
  status: "COMPLETION_READY", outcome: "COMPLETION", resolved: true,
});
assert.deepEqual(deriveResolution("REFUND", "REFUND"), {
  status: "REFUND_READY", outcome: "REFUND", resolved: true,
});
assert.deepEqual(deriveResolution("REFUND", "COMPLETION"), {
  status: "PENDING", outcome: null, resolved: false,
});

const key = "fe4e1-test-idempotency-key";
assert.equal(hashIdempotencyKey(key), hashIdempotencyKey(key));
assert.notEqual(hashIdempotencyKey(key), key);
const fingerprint = computeResolutionRequestHash({
  roomId: "room-a",
  paymentIntentId: "intent-a",
  participantId: "participant-a",
  choice: "REFUND",
});
assert.match(fingerprint, /^[0-9a-f]{64}$/);
assert.notEqual(fingerprint, computeResolutionRequestHash({
  roomId: "room-a",
  paymentIntentId: "intent-a",
  participantId: "participant-a",
  choice: "COMPLETION",
}));

process.stdout.write("FE-4E.1 resolution policy tests: PASS\n");