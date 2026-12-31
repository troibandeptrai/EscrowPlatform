-- FE-4E.1: mutually exclusive, two-party outcome resolution.
-- This migration is simulation/test-only and does not create payout/refund instructions.

CREATE TABLE payment_intent_resolutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_intent_id uuid NOT NULL,
  room_id uuid NOT NULL,
  buyer_participant_id uuid NOT NULL,
  seller_participant_id uuid NOT NULL,
  buyer_choice varchar(16),
  seller_choice varchar(16),
  status varchar(24) NOT NULL DEFAULT 'PENDING',
  outcome varchar(16),
  version integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT payment_intent_resolutions_payment_intent_room_fk
    FOREIGN KEY (payment_intent_id, room_id)
    REFERENCES payment_intents(id, room_id) ON DELETE RESTRICT,
  CONSTRAINT payment_intent_resolutions_buyer_room_fk
    FOREIGN KEY (buyer_participant_id, room_id)
    REFERENCES room_participants(id, room_id) ON DELETE RESTRICT,
  CONSTRAINT payment_intent_resolutions_seller_room_fk
    FOREIGN KEY (seller_participant_id, room_id)
    REFERENCES room_participants(id, room_id) ON DELETE RESTRICT,
  CONSTRAINT payment_intent_resolutions_one_per_intent_unique UNIQUE (payment_intent_id),
  CONSTRAINT payment_intent_resolutions_distinct_participants_check
    CHECK (buyer_participant_id <> seller_participant_id),
  CONSTRAINT payment_intent_resolutions_version_check CHECK (version >= 0),
  CONSTRAINT payment_intent_resolutions_buyer_choice_check
    CHECK (buyer_choice IS NULL OR buyer_choice IN ('COMPLETION', 'REFUND')),
  CONSTRAINT payment_intent_resolutions_seller_choice_check
    CHECK (seller_choice IS NULL OR seller_choice IN ('COMPLETION', 'REFUND')),
  CONSTRAINT payment_intent_resolutions_state_check CHECK (
    status IN ('PENDING', 'COMPLETION_READY', 'REFUND_READY')
    AND (
      (buyer_choice IS NOT NULL AND buyer_choice = seller_choice
        AND buyer_choice = 'COMPLETION'
        AND status = 'COMPLETION_READY' AND outcome = 'COMPLETION'
        AND resolved_at IS NOT NULL)
      OR
      (buyer_choice IS NOT NULL AND buyer_choice = seller_choice
        AND buyer_choice = 'REFUND'
        AND status = 'REFUND_READY' AND outcome = 'REFUND'
        AND resolved_at IS NOT NULL)
      OR
      ((buyer_choice IS NULL OR seller_choice IS NULL OR buyer_choice <> seller_choice)
        AND status = 'PENDING' AND outcome IS NULL AND resolved_at IS NULL)
    )
  )
);

CREATE INDEX payment_intent_resolutions_room_created_idx
  ON payment_intent_resolutions(room_id, created_at);

-- A room has exactly one confirmed collection intent, even under direct SQL writes.
CREATE UNIQUE INDEX payment_intents_one_confirmed_per_room_unique
  ON payment_intents(room_id)
  WHERE status = 'CONFIRMED';

CREATE OR REPLACE FUNCTION nguoitrunggian_guard_confirmed_payment_intent_terminal()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'CONFIRMED'
     AND ROW(
       NEW.id,
       NEW.status,
       NEW.room_id,
       NEW.buyer_participant_id,
       NEW.transaction_amount,
       NEW.fee_amount,
       NEW.total_amount,
       NEW.currency,
       NEW.provider,
       NEW.confirmed_at,
       NEW.provider_reference
     ) IS DISTINCT FROM ROW(
       OLD.id,
       OLD.status,
       OLD.room_id,
       OLD.buyer_participant_id,
       OLD.transaction_amount,
       OLD.fee_amount,
       OLD.total_amount,
       OLD.currency,
       OLD.provider,
       OLD.confirmed_at,
       OLD.provider_reference
     ) THEN
    RAISE EXCEPTION 'Confirmed Payment Intent identity, monetary terms, provider and payment evidence are immutable.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_intents_confirmed_terminal_guard
BEFORE UPDATE ON payment_intents
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_guard_confirmed_payment_intent_terminal();

CREATE TABLE payment_intent_resolution_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resolution_id uuid NOT NULL REFERENCES payment_intent_resolutions(id) ON DELETE RESTRICT,
  payment_intent_id uuid NOT NULL,
  room_id uuid NOT NULL,
  actor_participant_id uuid NOT NULL,
  actor_principal_id uuid NOT NULL REFERENCES principals(id) ON DELETE RESTRICT,
  actor_role varchar(8) NOT NULL CHECK (actor_role IN ('BUYER', 'SELLER')),
  version integer NOT NULL CHECK (version > 0),
  event_type varchar(16) NOT NULL CHECK (event_type IN ('CHOICE_SET', 'CHOICE_CHANGED')),
  choice_before varchar(16),
  choice_after varchar(16) NOT NULL CHECK (choice_after IN ('COMPLETION', 'REFUND')),
  result_status varchar(24) NOT NULL CHECK (result_status IN ('PENDING', 'COMPLETION_READY', 'REFUND_READY')),
  result_outcome varchar(16) CHECK (result_outcome IS NULL OR result_outcome IN ('COMPLETION', 'REFUND')),
  idempotency_key_hash varchar(64) NOT NULL CHECK (idempotency_key_hash ~ '^[0-9a-f]{64}$'),
  request_hash varchar(64) NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_intent_resolution_events_intent_room_fk
    FOREIGN KEY (payment_intent_id, room_id)
    REFERENCES payment_intents(id, room_id) ON DELETE RESTRICT,
  CONSTRAINT payment_intent_resolution_events_actor_room_fk
    FOREIGN KEY (actor_participant_id, room_id)
    REFERENCES room_participants(id, room_id) ON DELETE RESTRICT,
  CONSTRAINT payment_intent_resolution_events_resolution_version_unique
    UNIQUE (resolution_id, version),
  CONSTRAINT payment_intent_resolution_events_actor_idempotency_unique
    UNIQUE (resolution_id, actor_participant_id, idempotency_key_hash),
  CONSTRAINT payment_intent_resolution_events_choice_transition_check CHECK (
    (choice_before IS NULL AND event_type = 'CHOICE_SET')
    OR
    (choice_before IN ('COMPLETION', 'REFUND') AND choice_before <> choice_after AND event_type = 'CHOICE_CHANGED')
  )
);

CREATE INDEX payment_intent_resolution_events_room_created_idx
  ON payment_intent_resolution_events(room_id, created_at);
CREATE INDEX payment_intent_resolution_events_actor_created_idx
  ON payment_intent_resolution_events(actor_principal_id, created_at);

CREATE OR REPLACE FUNCTION nguoitrunggian_resolution_reject_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Payment Intent resolution history is append-only.' USING ERRCODE = '23514';
  RETURN NULL;
END;
$$;

CREATE TRIGGER payment_intent_resolution_events_immutable_guard
BEFORE UPDATE OR DELETE ON payment_intent_resolution_events
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_resolution_reject_history_mutation();
CREATE TRIGGER payment_intent_resolution_events_truncate_guard
BEFORE TRUNCATE ON payment_intent_resolution_events
FOR EACH STATEMENT EXECUTE FUNCTION nguoitrunggian_resolution_reject_history_mutation();

CREATE OR REPLACE FUNCTION nguoitrunggian_resolution_reject_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Payment Intent resolutions cannot be deleted or truncated.' USING ERRCODE = '23514';
  RETURN NULL;
END;
$$;

CREATE TRIGGER payment_intent_resolutions_delete_guard
BEFORE DELETE ON payment_intent_resolutions
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_resolution_reject_delete();
CREATE TRIGGER payment_intent_resolutions_truncate_guard
BEFORE TRUNCATE ON payment_intent_resolutions
FOR EACH STATEMENT EXECUTE FUNCTION nguoitrunggian_resolution_reject_delete();

CREATE OR REPLACE FUNCTION nguoitrunggian_resolution_guard_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_room_status varchar(32);
  v_intent_status varchar(32);
  v_intent_buyer_id uuid;
  v_buyer_role varchar(8);
  v_seller_role varchar(8);
  v_buyer_active boolean;
  v_seller_active boolean;
  v_active_participant_count integer;
  v_total_amount bigint;
  v_currency varchar(3);
  v_provider varchar(16);
  v_provider_reference varchar(128);
  v_confirmed_at timestamptz;
  v_transaction_amount bigint;
  v_fee_amount bigint;
  v_has_verified_payment_evidence boolean;
BEGIN
  IF NEW.version <> 0 OR NEW.buyer_choice IS NOT NULL OR NEW.seller_choice IS NOT NULL
     OR NEW.status <> 'PENDING' OR NEW.outcome IS NOT NULL OR NEW.resolved_at IS NOT NULL THEN
    RAISE EXCEPTION 'A resolution must begin as an empty pending aggregate.' USING ERRCODE = '23514';
  END IF;

  SELECT status INTO v_room_status
  FROM rooms
  WHERE id = NEW.room_id
  FOR UPDATE;

  SELECT status, buyer_participant_id, total_amount, currency, provider, provider_reference,
         confirmed_at, transaction_amount, fee_amount
    INTO v_intent_status, v_intent_buyer_id, v_total_amount, v_currency, v_provider, v_provider_reference,
         v_confirmed_at, v_transaction_amount, v_fee_amount
  FROM payment_intents
  WHERE id = NEW.payment_intent_id AND room_id = NEW.room_id;

  SELECT count(*)::integer INTO v_active_participant_count
  FROM room_participants
  WHERE room_id = NEW.room_id AND is_active = true;

  SELECT EXISTS (
    SELECT 1
    FROM payment_intent_events e
    JOIN payment_provider_event_inbox i
      ON i.provider = v_provider
     AND i.provider_event_id = e.metadata->>'providerEventId'
     AND i.provider_reference = v_provider_reference
    WHERE e.payment_intent_id = NEW.payment_intent_id
      AND e.room_id = NEW.room_id
      AND e.event_type = 'PAYMENT_CONFIRMED'
      AND e.from_status = 'DETECTED'
      AND e.to_status = 'CONFIRMED'
      AND e.metadata->>'provider' = v_provider
      AND i.processing_status = 'PROCESSED'
      AND i.processed_at IS NOT NULL
      AND i.amount = v_total_amount
      AND i.currency = v_currency
  ) INTO v_has_verified_payment_evidence;

  SELECT role, is_active INTO v_buyer_role, v_buyer_active
  FROM room_participants
  WHERE id = NEW.buyer_participant_id AND room_id = NEW.room_id;
  SELECT role, is_active INTO v_seller_role, v_seller_active
  FROM room_participants
  WHERE id = NEW.seller_participant_id AND room_id = NEW.room_id;

  IF v_room_status IS NULL
     OR v_room_status IN ('EXPIRED', 'CANCELLED', 'COMPLETED')
     OR v_intent_status IS DISTINCT FROM 'CONFIRMED'
     OR v_intent_buyer_id IS DISTINCT FROM NEW.buyer_participant_id
     OR v_confirmed_at IS NULL
     OR v_provider_reference IS NULL
     OR v_currency IS DISTINCT FROM 'VND'
     OR v_transaction_amount IS NULL OR v_transaction_amount <= 0
     OR v_fee_amount IS NULL OR v_fee_amount < 0
     OR v_total_amount IS DISTINCT FROM (v_transaction_amount + v_fee_amount)
     OR v_active_participant_count <> 2
     OR v_has_verified_payment_evidence IS DISTINCT FROM true
     OR v_buyer_role IS DISTINCT FROM 'BUYER' OR v_buyer_active IS DISTINCT FROM true
     OR v_seller_role IS DISTINCT FROM 'SELLER' OR v_seller_active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Resolution identity must match one confirmed Payment Intent and its active Buyer/Seller participants.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_intent_resolutions_insert_guard
BEFORE INSERT ON payment_intent_resolutions
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_resolution_guard_insert();

CREATE OR REPLACE FUNCTION nguoitrunggian_resolution_guard_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_room_status varchar(32);
  v_buyer_destination_encryption_version smallint;
  v_buyer_changed boolean;
  v_seller_changed boolean;
BEGIN
  IF OLD.status <> 'PENDING' THEN
    RAISE EXCEPTION 'A resolved Payment Intent outcome is terminal.' USING ERRCODE = '23514';
  END IF;

  SELECT status INTO v_room_status
  FROM rooms
  WHERE id = NEW.room_id
  FOR UPDATE;

  IF v_room_status IS NULL OR v_room_status IN ('EXPIRED', 'CANCELLED', 'COMPLETED') THEN
    RAISE EXCEPTION 'A terminal room cannot accept a Payment Intent resolution.' USING ERRCODE = '23514';
  END IF;

  IF ROW(NEW.id, NEW.payment_intent_id, NEW.room_id, NEW.buyer_participant_id,
         NEW.seller_participant_id, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.payment_intent_id, OLD.room_id, OLD.buyer_participant_id,
         OLD.seller_participant_id, OLD.created_at) THEN
    RAISE EXCEPTION 'Resolution identity fields are immutable.' USING ERRCODE = '23514';
  END IF;

  v_buyer_changed := NEW.buyer_choice IS DISTINCT FROM OLD.buyer_choice;
  v_seller_changed := NEW.seller_choice IS DISTINCT FROM OLD.seller_choice;
  IF v_buyer_changed = v_seller_changed OR NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'Each resolution update must change exactly one participant choice and increment version once.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.updated_at < OLD.updated_at THEN
    RAISE EXCEPTION 'Resolution update timestamp cannot move backwards.' USING ERRCODE = '23514';
  END IF;

  IF NEW.outcome = 'REFUND' THEN
    SELECT encryption_version INTO v_buyer_destination_encryption_version
    FROM participant_bank_destinations
    WHERE room_id = NEW.room_id
      AND participant_id = NEW.buyer_participant_id;

    IF v_buyer_destination_encryption_version IS DISTINCT FROM 2 THEN
      RAISE EXCEPTION 'A REFUND outcome requires the bound Buyer bank destination to use integrity-protected encryption version 2.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_intent_resolutions_update_guard
BEFORE UPDATE ON payment_intent_resolutions
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_resolution_guard_update();

CREATE OR REPLACE FUNCTION nguoitrunggian_resolution_validate_event_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_resolution payment_intent_resolutions%ROWTYPE;
  v_actor_principal_id uuid;
  v_actor_role varchar(8);
  v_actor_active boolean;
  v_current_choice varchar(16);
BEGIN
  SELECT * INTO v_resolution
  FROM payment_intent_resolutions
  WHERE id = NEW.resolution_id;

  IF NOT FOUND
     OR v_resolution.payment_intent_id <> NEW.payment_intent_id
     OR v_resolution.room_id <> NEW.room_id
     OR v_resolution.version <> NEW.version
     OR v_resolution.status <> NEW.result_status
     OR v_resolution.outcome IS DISTINCT FROM NEW.result_outcome THEN
    RAISE EXCEPTION 'Resolution event does not match the aggregate version and outcome.' USING ERRCODE = '23514';
  END IF;

  SELECT principal_id, role, is_active
    INTO v_actor_principal_id, v_actor_role, v_actor_active
  FROM room_participants
  WHERE id = NEW.actor_participant_id AND room_id = NEW.room_id;

  IF NOT FOUND OR NOT v_actor_active
     OR v_actor_principal_id <> NEW.actor_principal_id
     OR v_actor_role <> NEW.actor_role THEN
    RAISE EXCEPTION 'Resolution event actor does not match an active room participant.' USING ERRCODE = '23514';
  END IF;

  IF NEW.actor_role = 'BUYER' THEN
    IF NEW.actor_participant_id <> v_resolution.buyer_participant_id THEN
      RAISE EXCEPTION 'Resolution actor is not the bound Buyer participant.' USING ERRCODE = '23514';
    END IF;
    v_current_choice := v_resolution.buyer_choice;
  ELSE
    IF NEW.actor_participant_id <> v_resolution.seller_participant_id THEN
      RAISE EXCEPTION 'Resolution actor is not the bound Seller participant.' USING ERRCODE = '23514';
    END IF;
    v_current_choice := v_resolution.seller_choice;
  END IF;

  IF v_current_choice IS DISTINCT FROM NEW.choice_after THEN
    RAISE EXCEPTION 'Resolution event choice does not match the aggregate.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_intent_resolution_events_insert_guard
BEFORE INSERT ON payment_intent_resolution_events
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_resolution_validate_event_insert();

CREATE OR REPLACE FUNCTION nguoitrunggian_resolution_require_matching_event()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_event payment_intent_resolution_events%ROWTYPE;
BEGIN
  SELECT * INTO v_event
  FROM payment_intent_resolution_events
  WHERE resolution_id = NEW.id AND version = NEW.version;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Every resolution choice update requires one immutable audit event.' USING ERRCODE = '23514';
  END IF;

  IF NEW.buyer_choice IS DISTINCT FROM OLD.buyer_choice THEN
    IF v_event.actor_participant_id <> OLD.buyer_participant_id
       OR v_event.actor_role <> 'BUYER'
       OR v_event.choice_before IS DISTINCT FROM OLD.buyer_choice
       OR v_event.choice_after IS DISTINCT FROM NEW.buyer_choice THEN
      RAISE EXCEPTION 'Buyer resolution update is missing matching actor and choice audit evidence.' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF v_event.actor_participant_id <> OLD.seller_participant_id
       OR v_event.actor_role <> 'SELLER'
       OR v_event.choice_before IS DISTINCT FROM OLD.seller_choice
       OR v_event.choice_after IS DISTINCT FROM NEW.seller_choice THEN
      RAISE EXCEPTION 'Seller resolution update is missing matching actor and choice audit evidence.' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER payment_intent_resolutions_require_event
AFTER UPDATE ON payment_intent_resolutions
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_resolution_require_matching_event();