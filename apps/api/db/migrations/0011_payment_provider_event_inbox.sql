-- FE-4C durable provider webhook inbox. Raw webhook bodies and signatures are never stored.
CREATE TABLE IF NOT EXISTS payment_provider_event_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider varchar(32) NOT NULL CHECK (length(trim(provider)) > 0),
  provider_event_id varchar(128) NOT NULL CHECK (length(trim(provider_event_id)) > 0),
  event_type varchar(64) NOT NULL,
  provider_reference varchar(128) NOT NULL CHECK (length(trim(provider_reference)) > 0),
  amount bigint NOT NULL CHECK (amount > 0),
  currency varchar(3) NOT NULL CHECK (currency = 'VND'),
  occurred_at timestamptz NOT NULL,
  payload_hash varchar(64) NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  signed_at timestamptz NOT NULL,
  processing_status varchar(24) NOT NULL DEFAULT 'RECEIVED'
    CHECK (processing_status IN ('RECEIVED', 'PROCESSING', 'RETRY_WAIT', 'PROCESSED', 'MANUAL_REVIEW')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at timestamptz,
  processing_lease_until timestamptz,
  last_error_code varchar(64),
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  CONSTRAINT payment_provider_event_inbox_provider_event_unique
    UNIQUE (provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS payment_provider_event_inbox_due_idx
  ON payment_provider_event_inbox (processing_status, next_attempt_at, received_at);
CREATE INDEX IF NOT EXISTS payment_provider_event_inbox_reference_idx
  ON payment_provider_event_inbox (provider, provider_reference, received_at);