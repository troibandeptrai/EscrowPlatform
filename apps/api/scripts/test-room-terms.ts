import assert from "node:assert/strict";
import { createRoomSchema } from "../src/rooms/create-room.dto";
import { computeTermsFingerprint } from "../src/payments/payment-intent.policy";
import { roomTerms } from "../../web/src/infrastructure/http/room-response";

const terms = { title: "Demo", description: "Mock transaction", additionalTerms: "" };
const amount = 100_000;
const room = {
  ...terms,
  amount,
  role: "BUYER",
  displayName: "Demo",
  phoneNumber: "0123456789",
  phoneShareConsent: false,
  bankDestination: {
    bankCode: "VCB", bankName: "Vietcombank",
    accountNumber: "123456789", accountHolderName: "DEMO USER",
  },
};
assert.deepEqual(createRoomSchema.parse(room), room);
const historical = { deliveryConditions: "Original terms", deliveryPeriodHours: 24, inspectionPeriodHours: 12 };
for (const [name, value] of Object.entries(historical)) {
  assert.equal(createRoomSchema.safeParse({ ...room, [name]: value }).success, false);
}
const legacy = Object.freeze({ ...terms, ...historical });
for (const preview of [true, false]) {
  assert.deepEqual(roomTerms(terms, amount, preview), { ...terms, amount });
  assert.deepEqual(roomTerms(legacy, amount, preview), { ...legacy, amount });
  assert.throws(() => roomTerms({ ...legacy, inspectionPeriodHours: -1 }, amount, preview));
}
const fingerprint = computeTermsFingerprint(legacy, amount);
assert.equal(fingerprint, computeTermsFingerprint({ ...historical, ...terms }, amount));
assert.notEqual(fingerprint, computeTermsFingerprint(terms, amount));
assert.notEqual(fingerprint, computeTermsFingerprint({ ...legacy, deliveryPeriodHours: 25 }, amount));
console.log("FE-4E.1 new and historical room terms: PASS");
