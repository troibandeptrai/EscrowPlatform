import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool, type PoolClient } from "pg";
import { assertPersonalDataEncryptionKeyConfigured } from "../common/personal-data.crypto";
import {
  assertExpectedPostgresBackend,
  assertNoPostgresHostOverrides,
  isLoopbackPostgresAddress,
  isLoopbackPostgresHost,
} from "./disposable-database.policy";

const MIGRATION_LOCK_ID = 2026121001;

async function assertSensitiveMigrationTarget(client: PoolClient): Promise<void> {
  assertPersonalDataEncryptionKeyConfigured();
  if (process.env.NODE_ENV === "production") {
    throw new Error("Sensitive-data migration 0009 is disabled in production.");
  }
  if (process.env.NGUOITRUNGGIAN_CONFIRM_SENSITIVE_DATA_MIGRATION !== "true") {
    throw new Error("Sensitive-data migration 0009 requires NGUOITRUNGGIAN_CONFIRM_SENSITIVE_DATA_MIGRATION=true.");
  }

  const expectedDatabaseName = process.env.NGUOITRUNGGIAN_EXPECTED_DATABASE_NAME?.trim();
  if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)) {
    throw new Error("Set NGUOITRUNGGIAN_EXPECTED_DATABASE_NAME to the exact development database name before applying migration 0009.");
  }
  const actualDatabase = await client.query<{ database_name: string; server_address: string | null }>(
    "SELECT current_database() AS database_name, host(inet_server_addr()) AS server_address",
  );
  if (actualDatabase.rows[0]?.database_name !== expectedDatabaseName) {
    throw new Error("Connected database does not match NGUOITRUNGGIAN_EXPECTED_DATABASE_NAME; refusing sensitive-data migration.");
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  assertNoPostgresHostOverrides(connectionString);
  const effectiveHost = (client as unknown as {
    connectionParameters?: { host?: unknown };
  }).connectionParameters?.host;
  const isLoopback = isLoopbackPostgresHost(effectiveHost)
    && isLoopbackPostgresAddress(actualDatabase.rows[0]?.server_address);
  if (!isLoopback && process.env.NGUOITRUNGGIAN_ALLOW_REMOTE_DEV_DATABASE !== "true") {
    throw new Error("Remote migration is blocked by default. Set NGUOITRUNGGIAN_ALLOW_REMOTE_DEV_DATABASE=true only after independently confirming this is a development database.");
  }
}

async function assertLedgerMigrationTarget(
  client: PoolClient,
  connectionString: string,
  expectedDatabaseName: string,
  migrationName: string,
): Promise<void> {
  assertNoPostgresHostOverrides(connectionString);
  const target = await client.query<{
    database_name: string;
    server_address: string | null;
    server_port: number | null;
  }>(
    "SELECT current_database() AS database_name, host(inet_server_addr()) AS server_address, inet_server_port() AS server_port",
  );
  if (target.rows[0]?.database_name !== expectedDatabaseName) {
    throw new Error(`Connected database does not match the expected disposable Ledger database for migration ${migrationName}.`);
  }
  const effectiveHost = (client as unknown as {
    connectionParameters?: { host?: unknown };
  }).connectionParameters?.host;
  if (!isLoopbackPostgresHost(effectiveHost)) {
    throw new Error(`FE-4D migration ${migrationName} requires a literal loopback client endpoint.`);
  }
  assertExpectedPostgresBackend({
    serverAddress: target.rows[0]?.server_address,
    serverPort: target.rows[0]?.server_port,
    expectedAddress: process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_SERVER_ADDRESS,
    expectedPort: process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_SERVER_PORT,
  });
}

async function assertFe4e1MigrationTarget(
  client: PoolClient,
  connectionString: string,
  expectedDatabaseName: string,
  migrationName: string,
): Promise<void> {
  assertNoPostgresHostOverrides(connectionString);
  const target = await client.query<{
    database_name: string;
    server_address: string | null;
    server_port: number | null;
  }>(
    "SELECT current_database() AS database_name, host(inet_server_addr()) AS server_address, inet_server_port() AS server_port",
  );
  if (target.rows[0]?.database_name !== expectedDatabaseName) {
    throw new Error(`Connected database does not match the expected FE-4E.1 test database for migration ${migrationName}.`);
  }
  const effectiveHost = (client as unknown as {
    connectionParameters?: { host?: unknown };
  }).connectionParameters?.host;
  if (!isLoopbackPostgresHost(effectiveHost)) {
    throw new Error(`FE-4E.1 migration ${migrationName} requires a literal loopback client endpoint.`);
  }
  assertExpectedPostgresBackend({
    serverAddress: target.rows[0]?.server_address,
    serverPort: target.rows[0]?.server_port,
    expectedAddress: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_ADDRESS,
    expectedPort: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_PORT,
  });
}
async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  assertNoPostgresHostOverrides(connectionString);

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
            || process.env.NGUOITRUNGGIAN_CONFIRM_SENSITIVE_DATA_MIGRATION !== "true"
          ) {
            process.stdout.write(`Database migration ${name}: DEFERRED (requires explicit development-database confirmation)\n`);
            continue;
          }
          await assertSensitiveMigrationTarget(client);
        }

                if (name === "0013_immutable_ledger.sql") {
          if (
            process.env.NODE_ENV === "production"
            || process.env.NGUOITRUNGGIAN_CONFIRM_LEDGER_MIGRATION !== "true"
          ) {
            process.stdout.write(`Database migration ${name}: DEFERRED (requires explicit disposable test-database confirmation)\n`);
            continue;
          }

          const expectedDatabaseName = process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME?.trim();
          if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)
              || !/(^|_)test(_|$)/i.test(expectedDatabaseName)) {
            throw new Error("Set NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME to the exact disposable test database name before applying migration 0013.");
          }
          await assertLedgerMigrationTarget(client, connectionString, expectedDatabaseName, "0013");
        }
        if (name === "0014_ledger_security_hardening.sql") {
          if (
            process.env.NODE_ENV === "production"
            || process.env.NGUOITRUNGGIAN_CONFIRM_LEDGER_MIGRATION !== "true"
            || process.env.NGUOITRUNGGIAN_CONFIRM_LEDGER_TEST_DATABASE !== "true"
          ) {
            process.stdout.write(`Database migration ${name}: DEFERRED (requires explicit disposable test-database confirmation)\n`);
            continue;
          }

          const expectedDatabaseName = process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME?.trim();
          if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)
              || !/(^|_)test(_|$)/i.test(expectedDatabaseName)) {
            throw new Error("Set NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME to the exact disposable test database name before applying migration 0014.");
          }
          await assertLedgerMigrationTarget(client, connectionString, expectedDatabaseName, "0014");
        }

        // FE-4E prerequisite migration 0015 is restricted to a confirmed disposable database.
        if (name === "0015_immutable_payment_evidence.sql") {
          if (
            process.env.NODE_ENV === "production"
            || process.env.NGUOITRUNGGIAN_CONFIRM_LEDGER_MIGRATION !== "true"
            || process.env.NGUOITRUNGGIAN_CONFIRM_LEDGER_TEST_DATABASE !== "true"
          ) {
            process.stdout.write(`Database migration ${name}: DEFERRED (requires explicit disposable test-database confirmation)\n`);
            continue;
          }

          const expectedDatabaseName = process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME?.trim();
          if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)
              || !/(^|_)test(_|$)/i.test(expectedDatabaseName)) {
            throw new Error("Set NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME to the exact disposable test database name before applying migration 0015.");
          }
          await assertLedgerMigrationTarget(client, connectionString, expectedDatabaseName, "0015");
        }
        // FE-4E strict provider inbox immutability is restricted to a confirmed disposable database.
        if (name === "0016_strict_payment_inbox_immutability.sql") {
          if (
            process.env.NODE_ENV === "production"
            || process.env.NGUOITRUNGGIAN_CONFIRM_LEDGER_MIGRATION !== "true"
            || process.env.NGUOITRUNGGIAN_CONFIRM_LEDGER_TEST_DATABASE !== "true"
          ) {
            process.stdout.write(`Database migration ${name}: DEFERRED (requires explicit disposable test-database confirmation)\n`);
            continue;
          }

          const expectedDatabaseName = process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME?.trim();
          if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)
              || !/(^|_)test(_|$)/i.test(expectedDatabaseName)) {
            throw new Error("Set NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME to the exact disposable test database name before applying migration 0016.");
          }
          await assertLedgerMigrationTarget(client, connectionString, expectedDatabaseName, "0016");
        }
        if (
          name === "0017_bank_destination_integrity_v2.sql"
          || name === "0018_payment_intent_resolution.sql"
          || name === "0019_resolution_proposals.sql"
        ) {
          if (
            process.env.NODE_ENV !== "test"
            || (name.startsWith("0019_") && process.env.NGUOITRUNGGIAN_CONFIRM_FE4E1_PROPOSALS !== "true")
            || process.env.NGUOITRUNGGIAN_CONFIRM_FE4E1_MIGRATION !== "true"
            || process.env.NGUOITRUNGGIAN_CONFIRM_FE4E1_TEST_DATABASE !== "true"
          ) {
            process.stdout.write(`Database migration ${name}: DEFERRED (requires explicit FE-4E.1 disposable test-database confirmation)\n`);
            continue;
          }

          const expectedDatabaseName = process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_DATABASE_NAME?.trim();
          if (!expectedDatabaseName || !/^[A-Za-z0-9_-]{1,63}$/.test(expectedDatabaseName)
              || !/(^|_)test(_|$)/i.test(expectedDatabaseName)) {
            throw new Error("Set NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_DATABASE_NAME to the exact disposable test database name before applying an FE-4E.1 migration.");
          }
          if (name.startsWith("0019_") && (expectedDatabaseName !== "escrow_platform_test_fe4e"
              || assertNoPostgresHostOverrides(connectionString).port !== "55433")) {
            throw new Error("Resolution proposals require the dedicated FE-4E test endpoint.");
          }
          await assertFe4e1MigrationTarget(client, connectionString, expectedDatabaseName, name.slice(0, 4));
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
