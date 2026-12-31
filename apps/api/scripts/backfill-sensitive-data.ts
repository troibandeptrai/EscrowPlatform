import "dotenv/config";
import { Pool, type PoolClient } from "pg";
import {
  assertPersonalDataEncryptionKeyConfigured,
  decryptParticipantPersonalData,
  encryptParticipantPersonalData,
} from "../src/common/personal-data.crypto";

const BATCH_SIZE = 100;
const MIGRATION_NAME = "0009_sensitive_data_encryption.sql";

type LegacyParticipantRow = {
  id: string;
  room_id: string;
  display_name: string;
  phone_number: string;
};

async function backfillParticipants(client: PoolClient): Promise<number> {
  const rows = await client.query<LegacyParticipantRow>(
    `SELECT id, room_id, display_name, phone_number
     FROM room_participants
     WHERE display_name IS NOT NULL OR phone_number IS NOT NULL
     ORDER BY id
     LIMIT $1
     FOR UPDATE SKIP LOCKED`,
    [BATCH_SIZE],
  );

  for (const row of rows.rows) {
    if (row.display_name === null || row.phone_number === null) {
      throw new Error("A legacy participant row contains incomplete personal data; refusing to guess missing values.");
    }
    const encrypted = encryptParticipantPersonalData({
      displayName: row.display_name,
      phoneNumber: row.phone_number,
    }, row.room_id, row.id);
    const updated = await client.query<{
      id: string;
      room_id: string;
      encrypted_personal_data_payload: string;
      personal_data_iv: string;
      personal_data_auth_tag: string;
    }>(
      `UPDATE room_participants
       SET encrypted_personal_data_payload = $3,
           personal_data_iv = $4,
           personal_data_auth_tag = $5,
           display_name = NULL,
           phone_number = NULL
       WHERE id = $1 AND room_id = $2
         AND display_name IS NOT NULL AND phone_number IS NOT NULL
       RETURNING id, room_id, encrypted_personal_data_payload, personal_data_iv, personal_data_auth_tag`,
      [row.id, row.room_id, encrypted.encryptedPersonalDataPayload, encrypted.personalDataIv, encrypted.personalDataAuthTag],
    );
    if (updated.rowCount !== 1 || !updated.rows[0]) {
      throw new Error("Participant personal-data backfill lost its row lock or encountered a concurrent write.");
    }
    const persisted = updated.rows[0];
    const roundTrip = decryptParticipantPersonalData({
      encryptedPersonalDataPayload: persisted.encrypted_personal_data_payload,
      personalDataIv: persisted.personal_data_iv,
      personalDataAuthTag: persisted.personal_data_auth_tag,
    }, persisted.room_id, persisted.id);
    if (roundTrip.displayName !== row.display_name || roundTrip.phoneNumber !== row.phone_number) {
      throw new Error("Participant personal-data round-trip verification failed; rolling back the current batch.");
    }
  }
  return rows.rowCount ?? 0;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("This local backfill helper is disabled in production. Use a separately reviewed production migration runbook.");
  }
  if (process.env.NGUOITRUNGGIAN_ALLOW_SENSITIVE_DATA_BACKFILL !== "true") {
    throw new Error("Explicit confirmation required: set NGUOITRUNGGIAN_ALLOW_SENSITIVE_DATA_BACKFILL=true after confirming DATABASE_URL targets a development database and the API is stopped.");
  }
  assertPersonalDataEncryptionKeyConfigured();

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  let databaseHost: string;
  try {
    databaseHost = new URL(connectionString).hostname.toLowerCase();
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
  }
  if (!/^(localhost|127\.0\.0\.1|\[::1\]|::1)$/.test(databaseHost)
      && process.env.NGUOITRUNGGIAN_ALLOW_REMOTE_DEV_DATABASE !== "true") {
    throw new Error("Remote database backfill is blocked by default. Set NGUOITRUNGGIAN_ALLOW_REMOTE_DEV_DATABASE=true only after independently confirming this is a development database.");
  }
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 });
  const client = await pool.connect();
  let participantsCount = 0;

  try {
    const expectedDatabaseName = process.env.NGUOITRUNGGIAN_EXPECTED_DATABASE_NAME?.trim();
    if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)) {
      throw new Error("Set NGUOITRUNGGIAN_EXPECTED_DATABASE_NAME to the exact development database name.");
    }
    const actualDatabase = await client.query<{ database_name: string }>(
      "SELECT current_database() AS database_name",
    );
    if (actualDatabase.rows[0]?.database_name !== expectedDatabaseName) {
      throw new Error("Connected database does not match NGUOITRUNGGIAN_EXPECTED_DATABASE_NAME; refusing sensitive-data operation.");
    }
    const migration = await client.query(
      "SELECT 1 FROM schema_migrations WHERE name = $1",
      [MIGRATION_NAME],
    );
    if (migration.rowCount !== 1) throw new Error("Migration 0009 must be applied before backfill.");

    while (true) {
      await client.query("BEGIN");
      try {
        const participantBatch = await backfillParticipants(client);
        await client.query("COMMIT");
        participantsCount += participantBatch;
        if (participantBatch === 0) break;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }

    const verification = await client.query<{
      legacy_participants: string;
      incomplete_participants: string;
    }>(`
      SELECT
        (SELECT count(*)::text FROM room_participants WHERE display_name IS NOT NULL OR phone_number IS NOT NULL) AS legacy_participants,
        (SELECT count(*)::text FROM room_participants WHERE encrypted_personal_data_payload IS NULL OR personal_data_iv IS NULL OR personal_data_auth_tag IS NULL) AS incomplete_participants
    `);
    const result = verification.rows[0];
    if (!result || Object.values(result).some((value) => Number(value) !== 0)) {
      throw new Error("Backfill verification failed. Legacy plaintext or missing ciphertext remains; do not start the API or finalize migration 0010.");
    }

    process.stdout.write(`Participant personal-data backfill: PASS (participants=${participantsCount}).\n`);
    process.stdout.write("Verification: no participant plaintext remains and all participant rows have ciphertext, IV and authentication tag.\n");
    process.stdout.write("Next: run db:finalize-sensitive-data with its explicit confirmation flag.\n");
  } finally {
    client.release();
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  const errorType = error instanceof Error ? error.name : "UnknownError";
  process.stderr.write(`Sensitive data backfill failed (${errorType}). Do not share raw database or validation errors.\n`);
  process.exitCode = 1;
});
