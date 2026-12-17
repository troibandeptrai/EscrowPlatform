import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import {
  assertBankDestinationIntegrity,
  encryptBankDestination,
  toSafeBankDestination,
} from "../src/rooms/bank-destination.crypto";

const previousKey = process.env.BANK_DESTINATION_ENCRYPTION_KEY;
const testKey = randomBytes(32).toString("base64");
process.env.BANK_DESTINATION_ENCRYPTION_KEY = testKey;

function makeLegacyRecord(roomId: string, participantId: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(testKey, "base64"), iv);
  cipher.setAAD(Buffer.from(`escrow:bank-destination:v1:${roomId}:${participantId}`, "utf8"));
  const plaintext = Buffer.from(JSON.stringify({
    accountNumber: "123456789012",
    accountHolderName: "NGUYEN VAN TEST",
  }), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    encryptionVersion: 1,
    bankCode: "VCB",
    bankName: "Vietcombank",
    encryptedPayload: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    createdAt: new Date(),
  };
}

try {
  const roomId = "10000000-0000-4000-8000-000000000001";
  const participantId = "20000000-0000-4000-8000-000000000002";
  const encrypted = encryptBankDestination({
    bankCode: "VCB",
    bankName: "Vietcombank",
    accountNumber: "123456789012",
    accountHolderName: "NGUYEN VAN TEST",
  }, roomId, participantId);
  const record = { ...encrypted, createdAt: new Date() };

  assert.equal(record.encryptionVersion, 2);
  assert.doesNotThrow(() => assertBankDestinationIntegrity(record, roomId, participantId));
  assert.equal(record.encryptedPayload.includes("123456789012"), false);
  assert.equal(toSafeBankDestination(record, roomId, participantId).integrityVerified, true);

  assert.throws(() => assertBankDestinationIntegrity(
    { ...record, bankCode: "MB" }, roomId, participantId,
  ));
  assert.throws(() => assertBankDestinationIntegrity(
    { ...record, bankName: "Tampered Bank" }, roomId, participantId,
  ));
  assert.throws(() => assertBankDestinationIntegrity(record, `${roomId}-wrong`, participantId));
  assert.throws(() => assertBankDestinationIntegrity(record, roomId, `${participantId}-wrong`));

  const legacy = makeLegacyRecord(roomId, participantId);
  const legacySafe = toSafeBankDestination(legacy, roomId, participantId);
  assert.equal(legacySafe.integrityVerified, false);
  assert.equal(legacySafe.bankCode, "UNVERIFIED");
  assert.throws(() => assertBankDestinationIntegrity(legacy, roomId, participantId));

  process.stdout.write("FE-4E.1 bank destination AES-GCM v2 tests: PASS\n");
} finally {
  if (previousKey === undefined) delete process.env.BANK_DESTINATION_ENCRYPTION_KEY;
  else process.env.BANK_DESTINATION_ENCRYPTION_KEY = previousKey;
}