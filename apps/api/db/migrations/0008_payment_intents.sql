-- FE-4B backend-owned payment intent and immutable fee-quote snapshots.
-- No live provider, custody, settlement, refund, or payout behavior is enabled here.

CREATE TABLE IF NOT EXISTS fee_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  buyer_participant_id uuid NOT NULL,
  terms_fingerprint varchar(64) NOT NULL,
  transaction_amount bigint NOT NULL CHECK (transaction_amount > 0),
  fee_amount bigint NOT NULL CHECK (fee_amount >= 0),
  total_amount bigint NOT NULL,
  currency varchar(3) NOT NULL CHECK (currency = 'VND'),
  policy_version varchar(64) NOT NULL CHECK (length(trim(policy_version)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CONSTRAINT fee_quotes_total_check
    CHECK (total_amount = transaction_amount + fee_amount),
  CONSTRAINT fee_quotes_room_buyer_fk
    FOREIGN KEY (buyer_participant_id, room_id)
    REFERENCES room_participants (id, room_id)
    ON DELETE RESTRICT,
  CONSTRAINT fee_quotes_id_room_buyer_unique
    UNIQUE (id, room_id, buyer_participant_id)
);

CREATE INDEX IF NOT EXISTS fee_quotes_room_created_idx
  ON fee_quotes (room_id, created_at);
CREATE INDEX IF NOT EXISTS fee_quotes_buyer_created_idx
  ON fee_quotes (buyer_participant_id, created_at);

CREATE TABLE IF NOT EXISTS payment_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  buyer_participant_id uuid NOT NULL,
  fee_quote_id uuid NOT NULL REFERENCES fee_quotes(id) ON DELETE RESTRICT,
  terms_fingerprint varchar(64) NOT NULL,
  transaction_amount bigint NOT NULL CHECK (transaction_amount > 0),
  fee_amount bigint NOT NULL CHECK (fee_amount >= 0),
  total_amount bigint NOT NULL,
  currency varchar(3) NOT NULL CHECK (currency = 'VND'),
  provider varchar(16) NOT NULL CHECK (provider = 'mock'),
  provider_reference varchar(128),
  status varchar(32) NOT NULL CHECK (
    status IN ('CREATED', 'PENDING', 'DETECTED', 'CONFIRMED', 'FAILED', 'EXPIRED', 'CANCELLED')
  ),
  idempotency_key_hash varchar(64) NOT NULL,
  request_hash varchar(64) NOT NULL,
  expires_at timestamptz NOT NULL,
  detected_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_intents_total_check
    CHECK (total_amount = transaction_amount + fee_amount),
  CONSTRAINT payment_intents_room_buyer_fk
    FOREIGN KEY (buyer_participant_id, room_id)
    REFERENCES room_participants (id, room_id)
    ON DELETE RESTRICT,
  CONSTRAINT payment_intents_fee_quote_scope_fk
    FOREIGN KEY (fee_quote_id, room_id, buyer_participant_id)
    REFERENCES fee_quotes (id, room_id, buyer_participant_id)
    ON DELETE RESTRICT,
  CONSTRAINT payment_intents_id_room_unique
    UNIQUE (id, room_id),
  CONSTRAINT payment_intents_idempotency_unique
    UNIQUE (room_id, buyer_participant_id, idempotency_key_hash)
);

CREATE UNIQUE INDEX IF NOT EXISTS payment_intents_provider_reference_unique
  ON payment_intents (provider_reference)
  WHERE provider_reference IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS payment_intents_one_active_per_room_unique
  ON payment_intents (room_id)
  WHERE status IN ('CREATED', 'PENDING', 'DETECTED');

CREATE INDEX IF NOT EXISTS payment_intents_room_created_idx
  ON payment_intents (room_id, created_at);
CREATE INDEX IF NOT EXISTS payment_intents_buyer_created_idx
  ON payment_intents (buyer_participant_id, created_at);

CREATE TABLE IF NOT EXISTS payment_intent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_intent_id uuid NOT NULL,
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  actor_principal_id uuid REFERENCES principals(id) ON DELETE SET NULL,
  event_type varchar(64) NOT NULL,
  from_status varchar(32),
  to_status varchar(32) NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_intent_events_intent_room_fk
    FOREIGN KEY (payment_intent_id, room_id)
    REFERENCES payment_intents (id, room_id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS payment_intent_events_intent_created_idx
  ON payment_intent_events (payment_intent_id, created_at);
CREATE INDEX IF NOT EXISTS payment_intent_events_room_created_idx
  ON payment_intent_events (room_id, created_at);
