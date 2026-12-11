import "dotenv/config";
import { Pool } from "pg";

const [operation, value, requestedStatus] = process.argv.slice(2);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODE_PATTERN = /^LP-[A-Za-z0-9]{5}$/;

async function main(): Promise<void> {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.ALLOW_TEST_DB_MUTATIONS !== "true"
  ) {
    throw new Error(
      "This helper is local-test-only. Set ALLOW_TEST_DB_MUTATIONS=true and never use production.",
    );
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");

  let databaseHost: string;
  try {
    databaseHost = new URL(connectionString).hostname.toLowerCase();
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
  }
  if (!["127.0.0.1", "localhost", "::1"].includes(databaseHost)) {
    throw new Error("This helper only permits loopback database hosts.");
  }

  const pool = new Pool({ connectionString, max: 1 });

  try {
    if (operation === "expire-payment") {
      if (!value || !UUID_PATTERN.test(value)) {
        throw new Error("A valid database Room UUID is required.");
      }

      const result = await pool.query<{ code: string }>(
        `
          UPDATE rooms AS r
          SET setup_expires_at = now() - interval '1 second'
          WHERE r.id = $1
            AND r.status = 'WAITING_FOR_PAYMENT'
            AND r.join_code_claimed_at IS NOT NULL
            AND r.code_released_at IS NULL
            AND (
              SELECT count(*)
              FROM room_participants AS p
              WHERE p.room_id = r.id AND p.is_active = true
            ) = 2
          RETURNING r.code
        `,
        [value],
      );

      if (result.rowCount !== 1) {
        throw new Error(
          "Room was not eligible: expected WAITING_FOR_PAYMENT, a claimed code, and exactly two active participants.",
        );
      }

      process.stdout.write(`PAYMENT_WAITING_EXPIRY_CODE=${result.rows[0].code}\n`);
      return;
    }

    if (operation === "set-terminal") {
      if (!value || !UUID_PATTERN.test(value)) {
        throw new Error("A valid database Room UUID is required.");
      }
      if (requestedStatus !== "COMPLETED" && requestedStatus !== "CANCELLED") {
        throw new Error("Terminal status must be COMPLETED or CANCELLED.");
      }

      // This mutation deliberately tests the database release trigger only.
      // It is not evidence that a business workflow/API may skip its own guards.
      const result = await pool.query<{
        code: string;
        status: string;
        code_released_at: Date | null;
      }>(
        `
          UPDATE rooms AS r
          SET status = $2
          WHERE r.id = $1
            AND r.status = 'WAITING_FOR_PAYMENT'
            AND r.join_code_claimed_at IS NOT NULL
            AND r.code_released_at IS NULL
            AND (
              SELECT count(*)
              FROM room_participants AS p
              WHERE p.room_id = r.id AND p.is_active = true
            ) = 2
          RETURNING r.code, r.status, r.code_released_at
        `,
        [value, requestedStatus],
      );

      if (result.rowCount !== 1) {
        throw new Error(
          "Room was not eligible: expected WAITING_FOR_PAYMENT, a claimed code, and exactly two active participants.",
        );
      }
      if (!result.rows[0].code_released_at) {
        throw new Error("Terminal status did not set code_released_at.");
      }

      process.stdout.write(`TERMINAL_STATUS=${result.rows[0].status}\n`);
      process.stdout.write(`TERMINAL_CODE=${result.rows[0].code}\n`);
      process.stdout.write("TERMINAL_CODE_RELEASED=true\n");
      return;
    }

    if (operation === "has") {
      if (!value || !CODE_PATTERN.test(value)) {
        throw new Error("A valid Room Code is required.");
      }
      const result = await pool.query<{ exists: boolean }>(
        "SELECT EXISTS(SELECT 1 FROM available_room_codes WHERE code = $1) AS exists",
        [value],
      );
      process.stdout.write(`POOL_CONTAINS_CODE=${result.rows[0].exists}\n`);
      return;
    }

    throw new Error(
      "Supported operations: expire-payment <uuid>, set-terminal <uuid> <COMPLETED|CANCELLED>, has <code>.",
    );
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
