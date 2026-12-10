import "dotenv/config";
import { Pool } from "pg";

const [principalId, accessLevel, confirmation] = process.argv.slice(2);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function main(): Promise<void> {
  if (!principalId || !UUID_PATTERN.test(principalId)) {
    throw new Error("Usage: admin:set-access -- <principal-uuid> USER|ADMIN --confirm-admin-access-change");
  }

  if (accessLevel !== "USER" && accessLevel !== "ADMIN") {
    throw new Error("Access level must be USER or ADMIN.");
  }

  if (confirmation !== "--confirm-admin-access-change") {
    throw new Error("Explicit confirmation flag is required.");
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");

  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const existing = await client.query<{ access_level: string }>(
      "SELECT access_level FROM principals WHERE id = $1 FOR UPDATE",
      [principalId],
    );

    if (existing.rowCount !== 1) {
      throw new Error("Principal does not exist.");
    }

    if (accessLevel === "USER" && existing.rows[0].access_level === "ADMIN") {
      const remaining = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM principals WHERE access_level = 'ADMIN' AND id <> $1",
        [principalId],
      );

      if (Number(remaining.rows[0]?.count ?? "0") < 1) {
        throw new Error("Cannot demote the last ADMIN principal.");
      }
    }

    await client.query(
      "UPDATE principals SET access_level = $2 WHERE id = $1",
      [principalId, accessLevel],
    );

    await client.query("COMMIT");

    process.stdout.write(
      `Principal ${principalId} access level set to ${accessLevel}.\n`,
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});