import "dotenv/config";
import { createDecipheriv } from "node:crypto";
import { Pool } from "pg";

const [operation, roomId] = process.argv.slice(2);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXPECTED = {
  SELLER: {
    accountNumber: "123456789012",
    accountHolderName: "NGUYEN VAN SELLER TEST",
  },
  BUYER: {
    accountNumber: "987654321098",
    accountHolderName: "TRAN THI BUYER TEST",
  },
} as const;

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function decodeCanonicalBase64(value: string, label: string): Buffer {
  const decoded = Buffer.from(value, "base64");
  assert(decoded.length > 0, `${label} is empty.`);
  assert(decoded.toString("base64") === value, `${label} is not canonical base64.`);
  return decoded;
}

function getEncryptionKey(): Buffer {
  const encoded = process.env.BANK_DESTINATION_ENCRYPTION_KEY;
  assert(
    encoded !== undefined && /^[A-Za-z0-9+/]{43}=$/.test(encoded),
    "Bank destination encryption key is missing or malformed.",
  );

  const key = Buffer.from(encoded, "base64");
  assert(
    key.length === 32 && key.toString("base64") === encoded,
    "Bank destination encryption key must decode to exactly 32 canonical bytes.",
  );
  return key;
}

function decryptPayload(
  ciphertext: Buffer,
  iv: Buffer,
  authTag: Buffer,
  aad: Buffer,
  encryptionKey: Buffer,
): unknown {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString("utf8")) as unknown;
}
async function main(): Promise<void> {
  if (operation !== "inspect" || !roomId || !UUID_PATTERN.test(roomId)) {
    throw new Error("Usage: fe4a-bank-destination-test-db.ts inspect <room-uuid>");
  }
  if (process.env.NODE_ENV === "production" || process.env.ALLOW_FE4A_TEST_DB_READS !== "true") {
    throw new Error("This read-only helper is restricted to explicitly enabled local tests.");
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");

  let databaseHost: string;
  try {
    databaseHost = new URL(connectionString).hostname.toLowerCase();
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
  }
  assert(
    ["127.0.0.1", "localhost", "::1", "[::1]"].includes(databaseHost),
    "This helper only permits loopback database hosts.",
  );

  const encryptionKey = getEncryptionKey();

  const pool = new Pool({ connectionString, max: 1 });
  try {
    const result = await pool.query<{
      role: string;
      participant_id: string;
      encrypted_payload: string;
      iv: string;
      auth_tag: string;
      bank_code: string;
      bank_name: string;
      encryption_version: number;
    }>(
      `SELECT p.id AS participant_id, p.role, d.encrypted_payload, d.iv, d.auth_tag,
              d.bank_code, d.bank_name, d.encryption_version
       FROM participant_bank_destinations AS d
       INNER JOIN room_participants AS p
         ON p.id = d.participant_id AND p.room_id = d.room_id
       WHERE d.room_id = $1
       ORDER BY p.role`,
      [roomId],
    );

    assert(result.rowCount === 2, "Expected exactly two room-scoped bank destinations.");
    const roles = new Set(result.rows.map((row) => row.role));
    assert(roles.size === 2 && roles.has("SELLER") && roles.has("BUYER"), "Expected one SELLER and one BUYER destination.");

    for (const row of result.rows) {
      const expected = EXPECTED[row.role as keyof typeof EXPECTED];
      assert(expected, "Unexpected participant role in bank destination rows.");

      const ciphertext = decodeCanonicalBase64(row.encrypted_payload, "Encrypted payload");
      const iv = decodeCanonicalBase64(row.iv, "AES-GCM IV");
      const authTag = decodeCanonicalBase64(row.auth_tag, "AES-GCM authentication tag");
      assert(iv.length === 12, "AES-GCM IV must be 12 bytes.");
      assert(authTag.length === 16, "AES-GCM authentication tag must be 16 bytes.");
      assert(!ciphertext.includes(Buffer.from(expected.accountNumber, "utf8")), "Plain account number found in encrypted payload.");
      assert(!ciphertext.includes(Buffer.from(expected.accountHolderName, "utf8")), "Plain account-holder name found in encrypted payload.");

      const aad = row.encryption_version === 1
        ? Buffer.from(`escrow:bank-destination:v1:${roomId}:${row.participant_id}`, "utf8")
        : Buffer.from(JSON.stringify([
            "escrow:bank-destination:v2", roomId, row.participant_id, row.bank_code, row.bank_name,
          ]), "utf8");
      const plaintext = decryptPayload(ciphertext, iv, authTag, aad, encryptionKey);
      assert(
        typeof plaintext === "object" && plaintext !== null && !Array.isArray(plaintext),
        "Decrypted bank destination payload must be an object.",
      );
      const decrypted = plaintext as Record<string, unknown>;
      assert(decrypted.accountNumber === expected.accountNumber, "Decrypted account number does not match the synthetic test value.");
      assert(decrypted.accountHolderName === expected.accountHolderName, "Decrypted account-holder name does not match the synthetic test value.");
      if (row.encryption_version === 2) {
        assert(decrypted.bankCode === row.bank_code, "Authenticated bank code does not match the database column.");
        assert(decrypted.bankName === row.bank_name, "Authenticated bank name does not match the database column.");
      } else {
        assert(row.encryption_version === 1, "Unsupported bank destination encryption version.");
      }

      const alteredTag = Buffer.from(authTag);
      alteredTag[0] = (alteredTag[0] ?? 0) ^ 0x01;
      let alteredTagRejected = false;
      try {
        decryptPayload(ciphertext, iv, alteredTag, aad, encryptionKey);
      } catch {
        alteredTagRejected = true;
      }
      assert(alteredTagRejected, "AES-GCM accepted a modified authentication tag.");

      const wrongRoomAad = Buffer.from(
        `escrow:bank-destination:v1:${roomId}-wrong:${row.participant_id}`,
        "utf8",
      );
      let wrongRoomAadRejected = false;
      try {
        decryptPayload(ciphertext, iv, authTag, wrongRoomAad, encryptionKey);
      } catch {
        wrongRoomAadRejected = true;
      }
      assert(wrongRoomAadRejected, "AES-GCM accepted an incorrect room-bound AAD.");

      const wrongParticipantAad = Buffer.from(
        `escrow:bank-destination:v1:${roomId}:${row.participant_id}-wrong`,
        "utf8",
      );
      let wrongParticipantAadRejected = false;
      try {
        decryptPayload(ciphertext, iv, authTag, wrongParticipantAad, encryptionKey);
      } catch {
        wrongParticipantAadRejected = true;
      }
      assert(wrongParticipantAadRejected, "AES-GCM accepted an incorrect participant-bound AAD.");
    }

    process.stdout.write("PASS: exactly two room-scoped bank destination rows exist (BUYER and SELLER).\n");
    process.stdout.write("PASS: both records decrypt to the exact expected synthetic account data.\n");
    process.stdout.write("PASS: modified AES-GCM authentication tags are rejected.\n");
    process.stdout.write("PASS: incorrect room-bound AAD is rejected.\n");
    process.stdout.write("PASS: incorrect participant-bound AAD is rejected.\n");
    process.stdout.write("PASS: ciphertext does not contain the raw synthetic account values.\n");
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
