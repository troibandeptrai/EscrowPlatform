import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

const MIGRATION_LOCK_ID = 2026121001;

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
        const alreadyApplied = await client.query(
          "SELECT 1 FROM schema_migrations WHERE name = $1",
          [name],
        );

        if (alreadyApplied.rowCount) {
          process.stdout.write(`Database migration ${name}: SKIP (already applied)\n`);
          continue;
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