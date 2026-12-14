import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool, type PoolClient } from "pg";
import { assertPersonalDataEncryptionKeyConfigured } from "../common/personal-data.crypto";

const MIGRATION_LOCK_ID = 2026121001;

async function assertSensitiveMigrationTarget(client: PoolClient): Promise<void> {
  assertPersonalDataEncryptionKeyConfigured();
  if (process.env.NODE_ENV === "production") {
    throw new Error("Sensitive-data migration 0009 is disabled in production.");
  }
  if (process.env.LOWPAY_CONFIRM_SENSITIVE_DATA_MIGRATION !== "true") {
    throw new Error("Sensitive-data migration 0009 requires LOWPAY_CONFIRM_SENSITIVE_DATA_MIGRATION=true.");
  }

  const expectedDatabaseName = process.env.LOWPAY_EXPECTED_DATABASE_NAME?.trim();
  if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)) {
    throw new Error("Set LOWPAY_EXPECTED_DATABASE_NAME to the exact development database name before applying migration 0009.");
  }
  const actualDatabase = await client.query<{ database_name: string }>(
    "SELECT current_database() AS database_name",
  );
  if (actualDatabase.rows[0]?.database_name !== expectedDatabaseName) {
    throw new Error("Connected database does not match LOWPAY_EXPECTED_DATABASE_NAME; refusing sensitive-data migration.");
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  let hostname: string;
  try {
    hostname = new URL(connectionString).hostname.toLowerCase();
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
  }
  const isLoopback = /^(localhost|127\.0\.0\.1|\[::1\]|::1)$/.test(hostname);
  if (!isLoopback && process.env.LOWPAY_ALLOW_REMOTE_DEV_DATABASE !== "true") {
    throw new Error("Remote migration is blocked by default. Set LOWPAY_ALLOW_REMOTE_DEV_DATABASE=true only after independently confirming this is a development database.");
  }
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");

  const migrationDirectory = resolve(process.cwd(), "db", "migrations");
  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);

    try {
      const files = (await readdir(migrationDirectory))
        .filter((name) => /^\d+_[a-z0-9_]+\.sql$/i.test(name))
        .sort();

      for (const name of files) {
        if (name === "0010_remove_legacy_plaintext_sensitive_data.sql") {
          const finalized = await client.query(
            "SELECT 1 FROM schema_migrations WHERE name = $1",
            [name],
          );
          if (finalized.rowCount) {
            process.stdout.write(`Database migration ${name}: SKIP (already applied)\n`);
          } else {
            process.stdout.write(`Database migration ${name}: DEFERRED (run db:finalize-sensitive-data after verified backfill)\n`);
          }
          continue;
        }

        const alreadyApplied = await client.query(
          "SELECT 1 FROM schema_migrations WHERE name = $1",
          [name],
        );

        if (alreadyApplied.rowCount) {
          process.stdout.write(`Database migration ${name}: SKIP (already applied)\n`);
          continue;
        }

        if (name === "0009_sensitive_data_encryption.sql") {
          if (
            process.env.NODE_ENV === "production"
            || process.env.LOWPAY_CONFIRM_SENSITIVE_DATA_MIGRATION !== "true"
          ) {
            process.stdout.write(`Database migration ${name}: DEFERRED (requires explicit development-database confirmation)\n`);
            continue;
          }
          await assertSensitiveMigrationTarget(client);
        }

                if (name === "0013_immutable_ledger.sql") {
          if (
            process.env.NODE_ENV === "production"
            || process.env.LOWPAY_CONFIRM_LEDGER_MIGRATION !== "true"
          ) {
            process.stdout.write(`Database migration ${name}: DEFERRED (requires explicit disposable test-database confirmation)\n`);
            continue;
          }

          const expectedDatabaseName = process.env.LOWPAY_EXPECTED_LEDGER_TEST_DATABASE_NAME?.trim();
          if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)
              || !/(^|_)test(_|$)/i.test(expectedDatabaseName)) {
            throw new Error("Set LOWPAY_EXPECTED_LEDGER_TEST_DATABASE_NAME to the exact disposable test database name before applying migration 0013.");
          }
          const actualLedgerDatabase = await client.query<{ database_name: string }>(
            "SELECT current_database() AS database_name",
          );
          if (actualLedgerDatabase.rows[0]?.database_name !== expectedDatabaseName) {
            throw new Error("Connected database does not match LOWPAY_EXPECTED_LEDGER_TEST_DATABASE_NAME; refusing Ledger migration.");
          }
          let ledgerDatabaseHost: string;
          try {
            ledgerDatabaseHost = new URL(connectionString).hostname.toLowerCase();
          } catch {
            throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
          }
          if (!/^(localhost|127\.0\.0\.1|\[::1\]|::1)$/.test(ledgerDatabaseHost)) {
            throw new Error("FE-4D migration 0013 is restricted to a loopback disposable database.");
          }
        }
        if (name === "0014_ledger_security_hardening.sql") {
          if (
            process.env.NODE_ENV === "production"
            || process.env.LOWPAY_CONFIRM_LEDGER_MIGRATION !== "true"
            || process.env.LOWPAY_CONFIRM_LEDGER_TEST_DATABASE !== "true"
          ) {
            process.stdout.write(`Database migration ${name}: DEFERRED (requires explicit disposable test-database confirmation)\n`);
            continue;
          }

          const expectedDatabaseName = process.env.LOWPAY_EXPECTED_LEDGER_TEST_DATABASE_NAME?.trim();
          if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)
              || !/(^|_)test(_|$)/i.test(expectedDatabaseName)) {
            throw new Error("Set LOWPAY_EXPECTED_LEDGER_TEST_DATABASE_NAME to the exact disposable test database name before applying migration 0014.");
          }
          const actualLedgerDatabase = await client.query<{ database_name: string }>(
            "SELECT current_database() AS database_name",
          );
          if (actualLedgerDatabase.rows[0]?.database_name !== expectedDatabaseName) {
            throw new Error("Connected database does not match LOWPAY_EXPECTED_LEDGER_TEST_DATABASE_NAME; refusing Ledger migration 0014.");
          }
          let ledgerDatabaseHost: string;
          try {
            ledgerDatabaseHost = new URL(connectionString).hostname.toLowerCase();
          } catch {
            throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
          }
          if (!/^(localhost|127\.0\.0\.1|\[::1\]|::1)$/.test(ledgerDatabaseHost)) {
            throw new Error("FE-4D migration 0014 is restricted to a loopback disposable database.");
          }
        }

        const migration = await readFile(
          resolve(migrationDirectory, name),
          "utf8",
        );

        await client.query("BEGIN");
        try {
          await client.query(migration);
          await client.query(
            "INSERT INTO schema_migrations (name) VALUES ($1)",
            [name],
          );
          await client.query("COMMIT");
          process.stdout.write(`Database migration ${name}: PASS\n`);
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      }
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
    }
  } finally {
    client.release();
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
