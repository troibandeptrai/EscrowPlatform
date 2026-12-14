import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { schema } from "./schema";
import { assertDisposableDatabaseTarget } from "./disposable-database.policy";

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;
  private readonly connectionString: string;
  readonly db: NodePgDatabase<typeof schema>;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is required.");
    this.connectionString = connectionString;
    this.pool = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });
    this.db = drizzle(this.pool, { schema });
  }

  async assertLedgerTestDatabaseTarget(): Promise<void> {
    const expectedDatabaseName = assertDisposableDatabaseTarget({
      nodeEnvironment: process.env.NODE_ENV,
      confirmation: process.env.LOWPAY_CONFIRM_LEDGER_TEST_DATABASE,
      connectionString: this.connectionString,
      expectedDatabaseName: process.env.LOWPAY_EXPECTED_LEDGER_TEST_DATABASE_NAME,
    });
    const result = await this.pool.query<{ database_name: string }>(
      "SELECT current_database() AS database_name",
    );
    if (result.rows[0]?.database_name !== expectedDatabaseName) {
      throw new Error("Connected PostgreSQL database does not match the expected disposable Ledger test database.");
    }
  }

  async consumeRoomCodeClaimAttempt(
    bucketHash: string,
    windowSeconds: number,
    maxAttempts: number,
  ): Promise<boolean> {
    const result = await this.pool.query<{ attempt_count: number | string }>(
      `
        INSERT INTO room_code_claim_rate_limits AS current_bucket
          (bucket_hash, window_started_at, attempt_count)
        VALUES ($1, now(), 1)
        ON CONFLICT (bucket_hash) DO UPDATE SET
          window_started_at = CASE
            WHEN current_bucket.window_started_at <= now() - ($2::int * interval '1 second')
              THEN now()
            ELSE current_bucket.window_started_at
          END,
          attempt_count = CASE
            WHEN current_bucket.window_started_at <= now() - ($2::int * interval '1 second')
              THEN 1
            ELSE LEAST(current_bucket.attempt_count + 1, $3::int + 1)
          END
        RETURNING attempt_count
      `,
      [bucketHash, windowSeconds, maxAttempts],
    );

    const count = Number(result.rows[0]?.attempt_count ?? maxAttempts + 1);
    return count <= maxAttempts;
  }

  async pruneRoomCodeClaimRateLimits(): Promise<void> {
    await this.pool.query(
      "DELETE FROM room_code_claim_rate_limits WHERE window_started_at < now() - interval '1 day'",
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}