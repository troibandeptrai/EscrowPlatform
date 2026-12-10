import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { schema } from "./schema";

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;
  readonly db: NodePgDatabase<typeof schema>;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is required.");
    this.pool = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });
    this.db = drizzle(this.pool, { schema });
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