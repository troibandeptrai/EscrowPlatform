import "dotenv/config";
import { Pool } from "pg";

const [operation, value] = process.argv.slice(2);

async function main(): Promise<void> {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.ALLOW_TEST_DB_MUTATIONS !== "true"
  ) {
    throw new Error(
      "This helper is local-test-only. Set ALLOW_TEST_DB_MUTATIONS=true and do not use production.",
    );
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");

  const pool = new Pool({ connectionString, max: 1 });

  try {
    if (operation === "expire") {
      if (
        !value ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
      ) {
        throw new Error("A database UUID is required.");
      }

      const result = await pool.query<{ code: string }>(
        `
          UPDATE rooms
          SET setup_expires_at = now() - interval '1 second'
          WHERE id = $1
            AND status = 'WAITING_FOR_PARTICIPANT'
            AND code_released_at IS NULL
          RETURNING code
        `,
        [value],
      );

      if (result.rowCount !== 1) {
        throw new Error("Test room was not eligible for expiry mutation.");
      }

      process.stdout.write(`EXPIRED_TEST_ROOM_CODE=${result.rows[0].code}\n`);
      return;
    }

    if (operation === "oldest") {
      const result = await pool.query<{ code: string }>(
        `
          SELECT code
          FROM available_room_codes
          ORDER BY released_at ASC
          LIMIT 1
        `,
      );

      process.stdout.write(
        `OLDEST_POOL_CODE=${result.rows[0]?.code ?? ""}\n`,
      );
      return;
    }

    if (operation === "has") {
      if (!value || !/^LP-[A-Za-z0-9]{5}$/.test(value)) {
        throw new Error("A valid Room Code is required.");
      }

      const result = await pool.query<{ exists: boolean }>(
        "SELECT EXISTS(SELECT 1 FROM available_room_codes WHERE code = $1) AS exists",
        [value],
      );

      process.stdout.write(
        `POOL_CONTAINS_CODE=${result.rows[0].exists}\n`,
      );
      return;
    }

    throw new Error("Supported operations: expire <uuid>, oldest, has <code>.");
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});