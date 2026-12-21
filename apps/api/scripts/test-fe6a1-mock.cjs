"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { buildSync } = require("esbuild");

async function check() {
  const result = buildSync({
    entryPoints: [path.resolve(__dirname, "../../web/src/domain/rules.ts")],
    format: "esm",
    write: false,
  });
  const { ROOM_STATUS_META, mockRoomUnlocked } = await import(
    "data:text/javascript;base64," +
      Buffer.from(result.outputFiles[0].contents).toString("base64")
  );
  const members = ["BUYER", "SELLER"].map((role) => ({
    id: role,
    principalId: role,
    role,
    roomId: "room",
    termsAcceptedVersion: 2,
  }));
  const room = {
    id: "room",
    buyerParticipantId: "BUYER",
    sellerParticipantId: "SELLER",
    termsVersion: 2,
    termsAcceptedBy: { BUYER: 2, SELLER: 2 },
    paymentVerifiedAt: "2026-12-21T00:00:00Z",
  };
  const statuses = Object.keys(ROOM_STATUS_META);
  for (const status of statuses) {
    for (const payment of [
      "NOT_STARTED",
      "PENDING",
      "DETECTED",
      "FAILED",
      "CONFIRMED",
    ]) {
      const sample = { ...room, status, payment: { status: payment } };
      assert.equal(
        mockRoomUnlocked(sample, members),
        payment === "CONFIRMED" &&
          ["AWAITING_RESOLUTION", "DISPUTED"].includes(status),
      );
      assert.equal(
        mockRoomUnlocked({ ...sample, paymentVerifiedAt: null }, members),
        false,
      );
      for (const i of [0, 1]) {
        assert.equal(mockRoomUnlocked(sample, [members[i]]), false);
        assert.equal(
          mockRoomUnlocked(sample, [
            members[i],
            { ...members[1 - i], termsAcceptedVersion: 1 },
          ]),
          false,
        );
        assert.equal(
          mockRoomUnlocked(sample, [
            members[i],
            { ...members[1 - i], principalId: members[i].principalId },
          ]),
          false,
        );
      }
    }
  }
  console.log(
    "PASS FE6A.1 mock:",
    statuses.length,
    "room states, 5 payment labels, stale terms and membership",
  );
}
check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
