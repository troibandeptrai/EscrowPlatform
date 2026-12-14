import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";

function requireDisposableDatabaseUrl(): string {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Ledger database tests are disabled in production.");
  }
  if (process.env.LOWPAY_CONFIRM_LEDGER_TEST_DATABASE !== "true") {
    throw new Error("Set LOWPAY_CONFIRM_LEDGER_TEST_DATABASE=true to run disposable Ledger database tests.");
  }
  const connectionString = process.env.LOWPAY_LEDGER_TEST_DATABASE_URL;
  const expectedDatabase = process.env.LOWPAY_EXPECTED_LEDGER_TEST_DATABASE_NAME;
  if (!connectionString || !expectedDatabase) {
    throw new Error("LOWPAY_LEDGER_TEST_DATABASE_URL and LOWPAY_EXPECTED_LEDGER_TEST_DATABASE_NAME are required.");
  }
  const url = new URL(connectionString);
  if (!/^(localhost|127\.0\.0\.1|\[::1\]|::1)$/i.test(url.hostname)) {
    throw new Error("Ledger test database must use a loopback host.");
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

async function main(): Promise<void> {
  const pool = new Pool({ connectionString: requireDisposableDatabaseUrl(), max: 5 });
  try {
    const database = await pool.query<{ name: string }>("SELECT current_database() AS name");
    assert.equal(database.rows[0]?.name, process.env.LOWPAY_EXPECTED_LEDGER_TEST_DATABASE_NAME);
    const tables = await pool.query<{ table_name: string }>(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('ledger_accounts', 'ledger_journals', 'ledger_entry_lines')
    `);
    assert.equal(tables.rowCount, 3, "Apply migration 0013 before running Ledger PostgreSQL tests.");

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
