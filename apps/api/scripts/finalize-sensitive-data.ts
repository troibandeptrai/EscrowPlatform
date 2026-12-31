import "dotenv/config";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";
import { assertPersonalDataEncryptionKeyConfigured, decryptParticipantPersonalData } from "../src/common/personal-data.crypto";

const LOCK_ID = 2026121001;
const BACKFILL_MIGRATION = "0009_sensitive_data_encryption.sql";
const FINAL_MIGRATION = "0010_remove_legacy_plaintext_sensitive_data.sql";

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("This local finalizer is disabled in production. Use a separately reviewed production migration runbook.");
  }
  if (process.env.NGUOITRUNGGIAN_CONFIRM_SENSITIVE_DATA_FINALIZATION !== "true") {
    throw new Error("Explicit confirmation required: set NGUOITRUNGGIAN_CONFIRM_SENSITIVE_DATA_FINALIZATION=true after verifying the development database backfill output.");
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
    throw new Error("Remote database finalization is blocked by default. Set NGUOITRUNGGIAN_ALLOW_REMOTE_DEV_DATABASE=true only after independently confirming this is a development database.");
  }
  const migrationPath = resolve(process.cwd(), "db", "migrations", FINAL_MIGRATION);
  const migrationSql = await readFile(migrationPath, "utf8");
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 });
  const client = await pool.connect();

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
    await client.query("BEGIN");
    try {
      await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_ID]);
      const [backfill] = (await client.query(
        "SELECT 1 FROM schema_migrations WHERE name = $1",
        [BACKFILL_MIGRATION],
      )).rows;
      if (!backfill) throw new Error("Migration 0009 is not recorded; refusing to finalize.");

      const [alreadyApplied] = (await client.query(
        "SELECT 1 FROM schema_migrations WHERE name = $1",
        [FINAL_MIGRATION],
      )).rows;
      if (alreadyApplied) {
        await client.query("COMMIT");
        process.stdout.write("Sensitive data finalization: SKIP (already applied).\n");
        return;
      }

      const check = await client.query<{
        legacy_participants: string;
        incomplete_participants: string;
      }>(`
        SELECT
          (SELECT count(*)::text FROM room_participants WHERE display_name IS NOT NULL OR phone_number IS NOT NULL) AS legacy_participants,
          (SELECT count(*)::text FROM room_participants WHERE encrypted_personal_data_payload IS NULL OR personal_data_iv IS NULL OR personal_data_auth_tag IS NULL) AS incomplete_participants
      `);
      const row = check.rows[0];
      if (!row || Object.values(row).some((value) => Number(value) !== 0)) {
        throw new Error("Finalization blocked: legacy plaintext or incomplete ciphertext remains. Run and verify backfill first.");
      }

      // Verify every persisted authentication tag before permanently dropping plaintext.
      let lastId: string | null = null;
      let verifiedParticipants = 0;
      while (true) {
        const batch = await client.query<{
          id: string;
          room_id: string;
          encrypted_personal_data_payload: string;
          personal_data_iv: string;
          personal_data_auth_tag: string;
        }>(
          `SELECT id, room_id, encrypted_personal_data_payload, personal_data_iv, personal_data_auth_tag
           FROM room_participants
           WHERE ($1::uuid IS NULL OR id > $1::uuid)
           ORDER BY id
           LIMIT 100`,
          [lastId],
        );
        if (batch.rows.length === 0) break;
        for (const participant of batch.rows) {
          decryptParticipantPersonalData({
            encryptedPersonalDataPayload: participant.encrypted_personal_data_payload,
            personalDataIv: participant.personal_data_iv,
            personalDataAuthTag: participant.personal_data_auth_tag,
          }, participant.room_id, participant.id);
        }
        lastId = batch.rows[batch.rows.length - 1]!.id;
        verifiedParticipants += batch.rows.length;
      }

      await client.query(migrationSql);
      await client.query(
        "INSERT INTO schema_migrations (name) VALUES ($1)",
        [FINAL_MIGRATION],
      );
      await client.query("COMMIT");
      process.stdout.write(`Sensitive data finalization: PASS. Verified ${verifiedParticipants} participant ciphertext records; legacy plaintext columns were removed.\n`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    client.release();
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Sensitive data finalization failed."}\n`);
  process.exitCode = 1;
});
