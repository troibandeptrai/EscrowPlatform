import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { assertExpectedPostgresBackend, assertNoPostgresHostOverrides, isLoopbackPostgresAddress } from "../src/database/disposable-database.policy";

function requireDisposableDatabaseUrl(): string {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Ledger database tests are disabled in production.");
  }
  if (process.env.NGUOITRUNGGIAN_CONFIRM_LEDGER_TEST_DATABASE !== "true") {
    throw new Error("Set NGUOITRUNGGIAN_CONFIRM_LEDGER_TEST_DATABASE=true to run disposable Ledger database tests.");
  }
  const connectionString = process.env.NGUOITRUNGGIAN_LEDGER_TEST_DATABASE_URL;
  const expectedDatabase = process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME;
  if (!connectionString || !expectedDatabase) {
    throw new Error("NGUOITRUNGGIAN_LEDGER_TEST_DATABASE_URL and NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME are required.");
  }
  assertNoPostgresHostOverrides(connectionString);
  const url = new URL(connectionString);
  const urlHost = url.hostname.replace(/^\[|\]$/g, "");
  if (!isLoopbackPostgresAddress(urlHost)) {
    throw new Error("Ledger test database must use a literal loopback IP address.");
  }
  const databaseFromUrl = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (databaseFromUrl !== expectedDatabase || !/(^|_)test(_|$)/i.test(databaseFromUrl)) {
    throw new Error("Database name must exactly match the expected disposable test database and include _test_.");
  }
  return connectionString;
}

async function withTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* transaction may already be aborted */ }
    throw error;
  } finally {
    client.release();
  }
}

async function insertJournal(
  client: PoolClient,
  input: {
    sourceType: string;
    sourceId: string;
    postingCode: string;
    sourceFingerprint: string;
    postingFingerprint: string;
    totalAmount: string;
    debitAccountId: string;
    creditAccountId: string;
  },
): Promise<string | null> {
  const inserted = await client.query<{ id: string }>(`
    INSERT INTO ledger_journals (
      journal_kind, currency, total_amount, source_type, source_id,
      posting_code, source_fingerprint, posting_fingerprint,
      posting_rule_version, effective_at
    ) VALUES ('STANDARD', 'VND', $1::bigint, $2, $3, $4, $5, $6, 'INTEGRATION_TEST_V1', now())
    ON CONFLICT (source_type, source_id, posting_code) DO NOTHING
    RETURNING id
  `, [input.totalAmount, input.sourceType, input.sourceId, input.postingCode,
      input.sourceFingerprint, input.postingFingerprint]);

  if (inserted.rows[0]) {
    const journalId = inserted.rows[0].id;
    await client.query(`
      INSERT INTO ledger_entry_lines (journal_id, line_number, account_id, side, amount)
      VALUES ($1, 1, $2, 'DEBIT', $4::bigint),
             ($1, 2, $3, 'CREDIT', $4::bigint)
    `, [journalId, input.debitAccountId, input.creditAccountId, input.totalAmount]);
    return journalId;
  }

  const existing = await client.query<{ id: string; source_fingerprint: string; posting_fingerprint: string }>(`
    SELECT id, source_fingerprint, posting_fingerprint
    FROM ledger_journals
    WHERE source_type = $1 AND source_id = $2 AND posting_code = $3
  `, [input.sourceType, input.sourceId, input.postingCode]);
  assert.equal(existing.rowCount, 1);
  assert.equal(existing.rows[0].source_fingerprint, input.sourceFingerprint);
  assert.equal(existing.rows[0].posting_fingerprint, input.postingFingerprint);
  return existing.rows[0].id;
}

async function assertProviderInboxImmutability(pool: Pool): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const providerEventId = randomUUID();
    const inserted = await client.query<{ id: string }>(`
      INSERT INTO payment_provider_event_inbox (
        provider,
        provider_event_id,
        event_type,
        provider_reference,
        amount,
        currency,
        occurred_at,
        payload_hash,
        signed_at,
        processing_status,
        attempt_count,
        received_at
      ) VALUES (
        'TEST_PROVIDER',
        $1,
        'PAYMENT_CONFIRMED',
        $2,
        10000,
        'VND',
        now(),
        repeat('a', 64),
        now(),
        'RECEIVED',
        0,
        now()
      )
      RETURNING id
    `, [providerEventId, `TEST_REF_${providerEventId}`]);

    const inboxId = inserted.rows[0]?.id;
    assert.ok(inboxId, "Provider inbox test row must be inserted.");

    // All seven explicitly permitted operational fields must remain mutable.
    const claimToken = randomUUID();
    await client.query(`
      UPDATE payment_provider_event_inbox
      SET
        processing_status = 'PROCESSING',
        attempt_count = attempt_count + 1,
        next_attempt_at = now(),
        processing_lease_until = now() + interval '1 minute',
        processing_claim_token = $2::uuid,
        last_error_code = 'TEST_RETRY',
        processed_at = now()
      WHERE id = $1
    `, [inboxId, claimToken]);

    const operational = await client.query<{
      processing_status: string;
      attempt_count: number;
      next_attempt_at: Date | null;
      processing_lease_until: Date | null;
      processing_claim_token: string;
      last_error_code: string;
      processed_at: Date | null;
    }>(`
      SELECT
        processing_status,
        attempt_count,
        next_attempt_at,
        processing_lease_until,
        processing_claim_token,
        last_error_code,
        processed_at
      FROM payment_provider_event_inbox
      WHERE id = $1
    `, [inboxId]);

    assert.equal(operational.rows[0]?.processing_status, "PROCESSING");
    assert.equal(operational.rows[0]?.attempt_count, 1);
    assert.ok(operational.rows[0]?.next_attempt_at instanceof Date);
    assert.ok(operational.rows[0]?.processing_lease_until instanceof Date);
    assert.equal(operational.rows[0]?.processing_claim_token, claimToken);
    assert.equal(operational.rows[0]?.last_error_code, "TEST_RETRY");
    assert.ok(operational.rows[0]?.processed_at instanceof Date);
    async function expectGuardRejection(
      attempt: () => Promise<unknown>,
      label: string,
    ): Promise<void> {
      await client.query("SAVEPOINT provider_inbox_guard_test");

      try {
        await assert.rejects(
          attempt(),
          (error: unknown) => {
            assert.equal(
              (error as { code?: string }).code,
              "23514",
              `${label}: expected SQLSTATE 23514`,
            );
            return true;
          },
          label,
        );
      } finally {
        await client.query("ROLLBACK TO SAVEPOINT provider_inbox_guard_test");
        await client.query("RELEASE SAVEPOINT provider_inbox_guard_test");
      }
    }

    // Immutable evidence and identity fields must reject updates.
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET id = $2::uuid WHERE id = $1", [inboxId, randomUUID()]),
      "Provider inbox immutable field id",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET provider = 'TAMPERED' WHERE id = $1", [inboxId]),
      "Provider inbox immutable field provider",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET provider_event_id = 'TAMPERED' WHERE id = $1", [inboxId]),
      "Provider inbox immutable field provider_event_id",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET event_type = 'TAMPERED' WHERE id = $1", [inboxId]),
      "Provider inbox immutable field event_type",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET provider_reference = 'TAMPERED' WHERE id = $1", [inboxId]),
      "Provider inbox immutable field provider_reference",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET amount = amount + 1 WHERE id = $1", [inboxId]),
      "Provider inbox immutable field amount",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET currency = 'USD' WHERE id = $1", [inboxId]),
      "Provider inbox immutable field currency",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET occurred_at = occurred_at + interval '1 second' WHERE id = $1", [inboxId]),
      "Provider inbox immutable field occurred_at",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET payload_hash = repeat('f', 64) WHERE id = $1", [inboxId]),
      "Provider inbox immutable field payload_hash",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET signed_at = signed_at + interval '1 second' WHERE id = $1", [inboxId]),
      "Provider inbox immutable field signed_at",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET received_at = received_at + interval '1 second' WHERE id = $1", [inboxId]),
      "Provider inbox immutable field received_at",
    );

    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET processing_status = 'RETRY_WAIT', provider = 'TAMPERED' WHERE id = $1", [inboxId]),
      "Mixed operational and immutable update must be rejected",
    );

    const inboxAfterMixedUpdate = await client.query<{
      provider: string;
      processing_status: string;
    }>(`
      SELECT provider, processing_status
      FROM payment_provider_event_inbox
      WHERE id = $1
    `, [inboxId]);

    assert.equal(inboxAfterMixedUpdate.rows[0]?.provider, "TEST_PROVIDER");
    assert.equal(inboxAfterMixedUpdate.rows[0]?.processing_status, "PROCESSING");

    // A future column must be immutable unless explicitly allowlisted.
    await client.query(`
      ALTER TABLE payment_provider_event_inbox
      ADD COLUMN fe4e_test_future_evidence text
    `);

    await expectGuardRejection(
      () => client.query("UPDATE payment_provider_event_inbox SET fe4e_test_future_evidence = 'TAMPERED' WHERE id = $1", [inboxId]),
      "Future provider inbox columns must be immutable by default",
    );
    await expectGuardRejection(
      () => client.query("DELETE FROM payment_provider_event_inbox WHERE id = $1", [inboxId]),
      "Provider inbox DELETE must be rejected",
    );

    await expectGuardRejection(
      () => client.query("TRUNCATE TABLE payment_provider_event_inbox", []),
      "Provider inbox TRUNCATE must be rejected",
    );

    process.stdout.write(
      "Provider inbox immutability tests: PASS (7 operational fields, 11 immutable fields, DELETE, TRUNCATE)\n",
    );
  } finally {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The transaction may already have been rolled back.
    }
    client.release();
  }
}
async function assertPaymentIntentEventImmutability(pool: Pool): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const principal = await client.query<{ id: string }>(
      "INSERT INTO principals DEFAULT VALUES RETURNING id",
    );
    const principalId = principal.rows[0].id;

    const roomCode = `LP-${randomUUID().replace(/-/g, "").slice(0, 5).toUpperCase()}`;
    const room = await client.query<{ id: string }>(`
      INSERT INTO rooms (
        code, creator_principal_id, amount, terms, setup_expires_at
      )
      VALUES ($1, $2, 10000, '{}'::jsonb, now() + interval '1 hour')
      RETURNING id
    `, [roomCode, principalId]);
    const roomId = room.rows[0].id;

    const participant = await client.query<{ id: string }>(`
      INSERT INTO room_participants (
        room_id, principal_id, role, display_name, phone_number
      )
      VALUES ($1, $2, 'BUYER', 'Integration Test Buyer', '0000000000')
      RETURNING id
    `, [roomId, principalId]);
    const participantId = participant.rows[0].id;

    const feeQuote = await client.query<{ id: string }>(`
      INSERT INTO fee_quotes (
        room_id, buyer_participant_id, terms_fingerprint,
        transaction_amount, fee_amount, total_amount,
        currency, policy_version, expires_at
      )
      VALUES (
        $1, $2, $3, 10000, 500, 10500,
        'VND', 'INTEGRATION_TEST_V1', now() + interval '1 hour'
      )
      RETURNING id
    `, [roomId, participantId, "a".repeat(64)]);
    const feeQuoteId = feeQuote.rows[0].id;

    const paymentIntent = await client.query<{ id: string }>(`
      INSERT INTO payment_intents (
        room_id, buyer_participant_id, fee_quote_id,
        terms_fingerprint, transaction_amount, fee_amount, total_amount,
        currency, provider, status, idempotency_key_hash,
        request_hash, expires_at
      )
      VALUES (
        $1, $2, $3, $4, 10000, 500, 10500,
        'VND', 'mock', 'CREATED', $5, $6,
        now() + interval '1 hour'
      )
      RETURNING id
    `, [
      roomId,
      participantId,
      feeQuoteId,
      "a".repeat(64),
      "b".repeat(64),
      "c".repeat(64),
    ]);
    const paymentIntentId = paymentIntent.rows[0].id;

    const event = await client.query<{ id: string }>(`
      INSERT INTO payment_intent_events (
        payment_intent_id, room_id, actor_principal_id,
        event_type, from_status, to_status, metadata
      )
      VALUES (
        $1, $2, $3, 'PAYMENT_INTENT_CREATED',
        NULL, 'CREATED', '{"source":"integration-test"}'::jsonb
      )
      RETURNING id
    `, [paymentIntentId, roomId, principalId]);
    const eventId = event.rows[0].id;

    async function expectGuardRejection(
      attempt: () => Promise<unknown>,
      label: string,
    ): Promise<void> {
      await client.query("SAVEPOINT payment_event_guard_test");

      try {
        await assert.rejects(
          attempt(),
          (error: unknown) => {
            assert.equal(
              (error as { code?: string }).code,
              "23514",
              `${label}: expected SQLSTATE 23514`,
            );
            return true;
          },
          label,
        );
      } finally {
        await client.query("ROLLBACK TO SAVEPOINT payment_event_guard_test");
        await client.query("RELEASE SAVEPOINT payment_event_guard_test");
      }
    }

    await expectGuardRejection(
      () => client.query("UPDATE payment_intent_events SET id = $2::uuid WHERE id = $1", [eventId, randomUUID()]),
      "Payment Intent event immutable field id",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_intent_events SET payment_intent_id = $2::uuid WHERE id = $1", [eventId, randomUUID()]),
      "Payment Intent event immutable field payment_intent_id",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_intent_events SET room_id = $2::uuid WHERE id = $1", [eventId, randomUUID()]),
      "Payment Intent event immutable field room_id",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_intent_events SET actor_principal_id = NULL WHERE id = $1", [eventId]),
      "Payment Intent event immutable field actor_principal_id",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_intent_events SET event_type = 'TAMPERED' WHERE id = $1", [eventId]),
      "Payment Intent event immutable field event_type",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_intent_events SET from_status = 'PENDING' WHERE id = $1", [eventId]),
      "Payment Intent event immutable field from_status",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_intent_events SET to_status = 'FAILED' WHERE id = $1", [eventId]),
      "Payment Intent event immutable field to_status",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_intent_events SET metadata = '{\"tampered\":true}'::jsonb WHERE id = $1", [eventId]),
      "Payment Intent event immutable field metadata",
    );
    await expectGuardRejection(
      () => client.query("UPDATE payment_intent_events SET created_at = created_at + interval '1 second' WHERE id = $1", [eventId]),
      "Payment Intent event immutable field created_at",
    );

    await expectGuardRejection(
      () => client.query("DELETE FROM payment_intent_events WHERE id = $1", [eventId]),
      "Payment Intent event DELETE must be rejected",
    );

    await expectGuardRejection(
      () => client.query("TRUNCATE TABLE payment_intent_events", []),
      "Payment Intent event TRUNCATE must be rejected",
    );

    process.stdout.write(
      "Payment Intent event immutability tests: PASS (9 immutable fields, DELETE, TRUNCATE)\n",
    );
  } finally {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The transaction may already have been rolled back.
    }
    client.release();
  }
}
async function main(): Promise<void> {
  const pool = new Pool({ connectionString: requireDisposableDatabaseUrl(), max: 1 });
  try {
    const targetClient = await pool.connect();
    try {
      const database = await targetClient.query<{
        name: string;
        server_address: string | null;
        server_port: number | null;
      }>(
        "SELECT current_database() AS name, host(inet_server_addr()) AS server_address, inet_server_port() AS server_port",
      );
      assert.equal(database.rows[0]?.name, process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME);
      assertExpectedPostgresBackend({
        serverAddress: database.rows[0]?.server_address,
        serverPort: database.rows[0]?.server_port,
        expectedAddress: process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_SERVER_ADDRESS,
        expectedPort: process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_SERVER_PORT,
      });
    } finally {
      targetClient.release();
    }
    const tables = await pool.query<{ table_name: string }>(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('ledger_accounts', 'ledger_journals', 'ledger_entry_lines')
    `);
    assert.equal(tables.rowCount, 3, "Apply migration 0013 before running Ledger PostgreSQL tests.");

    const evidenceMigrations = await pool.query<{ name: string }>(
      "SELECT name FROM schema_migrations WHERE name = ANY($1::text[])",
      [[
        "0015_immutable_payment_evidence.sql",
        "0016_strict_payment_inbox_immutability.sql",
      ]],
    );

    assert.deepEqual(
      evidenceMigrations.rows.map((row) => row.name).sort(),
      [
        "0015_immutable_payment_evidence.sql",
        "0016_strict_payment_inbox_immutability.sql",
      ].sort(),
      "Apply migrations 0015 and 0016 before running payment evidence tests.",
    );

    const expectedEvidenceTriggers = [
      "payment_intent_events_immutable_guard",
      "payment_intent_events_truncate_guard",
      "payment_provider_event_inbox_identity_guard",
      "payment_provider_event_inbox_truncate_guard",
    ];

    const evidenceTriggers = await pool.query<{ tgname: string }>(`
      SELECT t.tgname
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE NOT t.tgisinternal
        AND n.nspname = 'public'
        AND c.relname IN (
          'payment_intent_events',
          'payment_provider_event_inbox'
        )
        AND t.tgname = ANY($1::text[])
        AND t.tgenabled IN ('O', 'A')
    `, [expectedEvidenceTriggers]);

    assert.deepEqual(
      evidenceTriggers.rows.map((row) => row.tgname).sort(),
      [...expectedEvidenceTriggers].sort(),
      "All four payment evidence immutability triggers must be installed.",
    );


    const inboxTable = await pool.query<{ table_name: string }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = 'payment_provider_event_inbox'
    `);
    assert.equal(inboxTable.rowCount, 1, "Provider inbox table must exist.");

    await assertProviderInboxImmutability(pool);
    await assertPaymentIntentEventImmutability(pool);
    const suffix = `A${randomUUID().replace(/-/g, "").slice(0, 19).toUpperCase()}`;
    const debitAccount = await pool.query<{ id: string }>(`
      INSERT INTO ledger_accounts (code, name, account_class, normal_side, currency, is_system)
      VALUES ($1, 'Test debit account', 'ASSET', 'DEBIT', 'VND', true)
      RETURNING id
    `, [`TST_D_${suffix}`]);
    const creditAccount = await pool.query<{ id: string }>(`
      INSERT INTO ledger_accounts (code, name, account_class, normal_side, currency, is_system)
      VALUES ($1, 'Test credit account', 'LIABILITY', 'CREDIT', 'VND', true)
      RETURNING id
    `, [`TST_C_${suffix}`]);
    const debitId = debitAccount.rows[0].id;
    const creditId = creditAccount.rows[0].id;

    const balancedId = await withTransaction(pool, async (client) => insertJournal(client, {
      sourceType: "LEDGER_TEST",
      sourceId: randomUUID(),
      postingCode: "BALANCED_TEST",
      sourceFingerprint: "a".repeat(64),
      postingFingerprint: "b".repeat(64),
      totalAmount: "10000",
      debitAccountId: debitId,
      creditAccountId: creditId,
    }));
    assert.ok(balancedId);

    await assert.rejects(
      pool.query(`
        INSERT INTO ledger_entry_lines (journal_id, line_number, account_id, side, amount)
        VALUES ($1, 3, $2, 'DEBIT', 100)
      `, [balancedId, debitId]),
      /same transaction/i,
      "late line insertion must be rejected after commit",
    );

    let rejectedUnbalanced = false;
    const invalidClient = await pool.connect();
    try {
      await invalidClient.query("BEGIN");
      const journal = await invalidClient.query<{ id: string }>(`
        INSERT INTO ledger_journals (
          journal_kind, currency, total_amount, source_type, source_id,
          posting_code, source_fingerprint, posting_fingerprint,
          posting_rule_version, effective_at
        ) VALUES ('STANDARD', 'VND', 5000, 'LEDGER_TEST', $1,
                  'UNBALANCED_TEST', $2, $3, 'INTEGRATION_TEST_V1', now())
        RETURNING id
      `, [randomUUID(), "c".repeat(64), "d".repeat(64)]);
      await invalidClient.query(`
        INSERT INTO ledger_entry_lines (journal_id, line_number, account_id, side, amount)
        VALUES ($1, 1, $2, 'DEBIT', 5000)
      `, [journal.rows[0].id, debitId]);
      await invalidClient.query("COMMIT");
    } catch {
      rejectedUnbalanced = true;
      try { await invalidClient.query("ROLLBACK"); } catch { /* already rolled back */ }
    } finally {
      invalidClient.release();
    }
    assert.equal(rejectedUnbalanced, true, "Deferred database trigger must reject an unbalanced journal at COMMIT.");

    const concurrentSourceId = randomUUID();
    const attempt = () => withTransaction(pool, (client) => insertJournal(client, {
      sourceType: "LEDGER_TEST",
      sourceId: concurrentSourceId,
      postingCode: "CONCURRENT_TEST",
      sourceFingerprint: "e".repeat(64),
      postingFingerprint: "f".repeat(64),
      totalAmount: "7000",
      debitAccountId: debitId,
      creditAccountId: creditId,
    }));
    const [concurrentA, concurrentB] = await Promise.all([attempt(), attempt()]);
    assert.equal(concurrentA, concurrentB, "Concurrent idempotent posting must resolve to one journal ID.");

    await assert.rejects(
      pool.query("UPDATE ledger_journals SET total_amount = total_amount + 1 WHERE id = $1", [balancedId]),
      /immutable/i,
    );
    await assert.rejects(
      pool.query("DELETE FROM ledger_entry_lines WHERE journal_id = $1", [balancedId]),
      /immutable/i,
    );
    await assert.rejects(
      pool.query("UPDATE ledger_accounts SET name = name || '-renamed' WHERE id = $1", [debitId]),
      /immutable/i,
    );
    await assert.rejects(
      pool.query("TRUNCATE TABLE ledger_entry_lines"),
      /truncated/i,
    );
    await assert.rejects(
      pool.query(`
        INSERT INTO ledger_journals (
          journal_kind, currency, total_amount, source_type, source_id, posting_code,
          source_fingerprint, posting_fingerprint, posting_rule_version, effective_at,
          adjustment_of_journal_id, reason_code
        ) VALUES ('ADJUSTMENT', 'VND', 100, 'LEDGER_TEST', $1, 'ADJUSTMENT_DISABLED_TEST',
                  $2, $3, 'INTEGRATION_TEST_V1', now(), $4, 'TEST_ADJUSTMENT')
      `, [randomUUID(), "a".repeat(64), "b".repeat(64), balancedId]),
      /adjustment.*disabled/i,
      "Direct SQL must not insert an Adjustment journal while the policy is unapproved.",
    );

    await assert.rejects(
      pool.query(`
        INSERT INTO ledger_journals (
          journal_kind, currency, total_amount, source_type, source_id, posting_code,
          source_fingerprint, posting_fingerprint, posting_rule_version, effective_at
        ) VALUES ('STANDARD', 'VND', 100, 'LEDGER_TEST', 'test-090123456789',
                  'PII_SOURCE_ID_TEST', $1, $2, 'INTEGRATION_TEST_V1', now())
      `, ["c".repeat(64), "d".repeat(64)]),
      /check constraint/i,
      "Phone/account-like source IDs must be rejected by PostgreSQL.",
    );

    await assert.rejects(
      pool.query(`
        INSERT INTO ledger_journals (
          journal_kind, currency, total_amount, source_type, source_id, posting_code,
          source_fingerprint, posting_fingerprint, posting_rule_version, description, effective_at
        ) VALUES ('STANDARD', 'VND', 100, 'LEDGER_TEST', $1,
                  'PII_DESCRIPTION_TEST', $2, $3, 'INTEGRATION_TEST_V1', 'Buyer email buyer@example.com', now())
      `, [randomUUID(), "e".repeat(64), "f".repeat(64)]),
      /check constraint/i,
      "Free-form descriptions must be rejected by PostgreSQL.",
    );

    await assert.rejects(
      pool.query(`
        INSERT INTO ledger_journals (
          journal_kind, currency, total_amount, source_type, source_id, posting_code,
          source_fingerprint, posting_fingerprint, posting_rule_version, effective_at
        ) VALUES ('STANDARD', 'VND', 100, 'LEDGER_TEST', $1,
                  'PII_RULE_VERSION_TEST', $2, $3, 'buyer@example.com', now())
      `, [randomUUID(), "7".repeat(64), "8".repeat(64)]),
      /check constraint/i,
      "Untrusted posting-rule text must be rejected by PostgreSQL.",
    );

    await assert.rejects(
      withTransaction(pool, async (client) => {
        const header = await client.query<{ id: string }>(`
          INSERT INTO ledger_journals (
            journal_kind, currency, total_amount, source_type, source_id, posting_code,
            source_fingerprint, posting_fingerprint, posting_rule_version, effective_at
          ) VALUES ('STANDARD', 'VND', 100, 'LEDGER_TEST', $1,
                    'PII_MEMO_TEST', $2, $3, 'INTEGRATION_TEST_V1', now())
          RETURNING id
        `, [randomUUID(), "1".repeat(64), "2".repeat(64)]);
        await client.query(`
          INSERT INTO ledger_entry_lines (journal_id, line_number, account_id, side, amount, memo)
          VALUES ($1, 1, $2, 'DEBIT', 100, '0901234567'),
                 ($1, 2, $3, 'CREDIT', 100, NULL)
        `, [header.rows[0].id, debitId, creditId]);
      }),
      /check constraint/i,
      "Phone-like line memos must be rejected by PostgreSQL.",
    );

    process.stdout.write("FE-4D PostgreSQL tests: PASS (balance, idempotency, append-only, adjustment gate, metadata privacy)\\n");
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
