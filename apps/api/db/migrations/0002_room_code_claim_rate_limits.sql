CREATE TABLE IF NOT EXISTS room_code_claim_rate_limits (
  bucket_hash varchar(64) PRIMARY KEY
    CHECK (bucket_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0
    CHECK (attempt_count >= 0)
);