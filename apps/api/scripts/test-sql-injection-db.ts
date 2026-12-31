import "dotenv/config";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { decryptParticipantPersonalData } from "../src/common/personal-data.crypto";

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("This read-only SQL parameterization test is disabled in production.");
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 5_000 });
  try {
    const expectedDatabaseName = process.env.NGUOITRUNGGIAN_EXPECTED_DATABASE_NAME?.trim();
    if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)) {
      throw new Error("Set NGUOITRUNGGIAN_EXPECTED_DATABASE_NAME to the exact development database name.");
    }
    const actualDatabase = await pool.query<{ database_name: string }>(
      "SELECT current_database() AS database_name",
    );
    assert.equal(actualDatabase.rows[0]?.database_name, expectedDatabaseName, "Refusing to inspect an unexpected database.");
    const databaseHost = new URL(connectionString).hostname.toLowerCase();
    if (!/^(localhost|127\.0\.0\.1|\[::1\]|::1)$/.test(databaseHost)
        && process.env.NGUOITRUNGGIAN_ALLOW_REMOTE_DEV_DATABASE !== "true") {
      throw new Error("Remote database inspection is blocked by default; explicitly confirm a development database first.");
    }

    const probe = "' ; DROP TABLE rooms; --";
    const echoed = await pool.query<{ value: string }>(
      "SELECT $1::text AS value",
      [probe],
    );
    assert.equal(echoed.rows[0]?.value, probe);

    const relation = await pool.query<{ exists: boolean }>(
      "SELECT to_regclass('public.rooms') IS NOT NULL AS exists",
    );
    assert.equal(relation.rows[0]?.exists, true, "The rooms table must remain present.");

    const columns = await pool.query<{ table_name: string; column_name: string; data_type: string }>(
      `SELECT table_name, column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name IN ('rooms', 'room_participants', 'participant_bank_destinations')`,
    );
    const presentColumns = new Set(columns.rows.map((row) => `${row.table_name}.${row.column_name}`));
    const roomTermsColumn = columns.rows.find((row) => row.table_name === "rooms" && row.column_name === "terms");
    assert.equal(roomTermsColumn?.data_type, "jsonb", "Room terms must remain queryable JSONB, not application-encrypted ciphertext.");
    for (const required of [
      "rooms.terms",
      "room_participants.encrypted_personal_data_payload",
      "room_participants.personal_data_iv", "room_participants.personal_data_auth_tag",
      "participant_bank_destinations.encrypted_payload",
      "participant_bank_destinations.iv",
      "participant_bank_destinations.auth_tag",
    ]) {
      assert.equal(presentColumns.has(required), true, `Missing expected storage column: ${required}`);
    }
    for (const legacy of [
      "room_participants.display_name", "room_participants.phone_number",
      "participant_bank_destinations.account_number",
      "participant_bank_destinations.account_holder_name",
      "rooms.encrypted_terms_payload", "rooms.terms_iv", "rooms.terms_auth_tag",
    ]) {
      assert.equal(presentColumns.has(legacy), false, `Unexpected plaintext or out-of-scope encrypted column exists: ${legacy}`);
    }

    const invalidRows = await pool.query<{ invalid_participants: string }>(`
      SELECT
        (SELECT count(*)::text FROM room_participants
         WHERE encrypted_personal_data_payload IS NULL OR encrypted_personal_data_payload = ''
            OR personal_data_iv IS NULL OR char_length(personal_data_iv) <> 16
            OR personal_data_auth_tag IS NULL OR char_length(personal_data_auth_tag) <> 24) AS invalid_participants
    `);
    assert.equal(Number(invalidRows.rows[0]?.invalid_participants ?? "-1"), 0, "Every participant must have encrypted personal data.");

    let lastId: string | null = null;
    let verifiedParticipants = 0;
    while (true) {
      const batch = await pool.query<{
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

    process.stdout.write("PASS: PostgreSQL treated the hostile-looking probe as a bound text value; rooms table still exists.\n");
    process.stdout.write(`PASS: room terms remain queryable JSONB; ${verifiedParticipants} participant ciphertext records authenticate and decrypt successfully without printing plaintext.\n`);
    process.stdout.write("This database check is read-only and requires migrations 0009/0010 plus the verified backfill.\n");
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "SQL parameterization test failed."}\n`);
  process.exitCode = 1;
});
