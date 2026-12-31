-- Test-only. One immutable row per command, the highest version is the current state.
-- Preserve old choices without treating them as responses to a new proposal.
CREATE TRIGGER resolution_legacy_closed BEFORE INSERT OR UPDATE ON payment_intent_resolutions
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_resolution_reject_history_mutation();

CREATE TABLE payment_resolution_proposals (
  payment_intent_id uuid NOT NULL,
  room_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  proposal_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('REFUND','COMPLETION')),
  status text NOT NULL CHECK (status IN ('PENDING','DECLINED','CANCELLED','REFUND_READY','COMPLETION_READY')),
  buyer_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  initiator_role text NOT NULL CHECK (initiator_role IN ('BUYER','SELLER')),
  actor_id uuid NOT NULL REFERENCES principals(id) ON DELETE RESTRICT,
  key_hash text NOT NULL CHECK (key_hash ~ '^[a-f0-9]{64}$'),
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (payment_intent_id, version),
  UNIQUE (payment_intent_id, actor_id, key_hash),
  FOREIGN KEY (payment_intent_id, room_id) REFERENCES payment_intents(id, room_id),
  FOREIGN KEY (buyer_id, room_id) REFERENCES room_participants(id, room_id),
  FOREIGN KEY (seller_id, room_id) REFERENCES room_participants(id, room_id)
);
CREATE UNIQUE INDEX resolution_one_start ON payment_resolution_proposals(proposal_id) WHERE status='PENDING';
CREATE UNIQUE INDEX resolution_one_response ON payment_resolution_proposals(proposal_id) WHERE status<>'PENDING';
CREATE UNIQUE INDEX resolution_one_ready ON payment_resolution_proposals(payment_intent_id)
  WHERE status IN ('REFUND_READY','COMPLETION_READY');

CREATE FUNCTION nguoitrunggian_validate_proposal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  prior payment_resolution_proposals%ROWTYPE;
  actor_role text;
BEGIN
  PERFORM 1 FROM rooms WHERE id=NEW.room_id AND status NOT IN ('EXPIRED','CANCELLED','COMPLETED') FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM payment_intent_resolutions WHERE payment_intent_id=NEW.payment_intent_id)
  THEN RAISE EXCEPTION 'Room closed or legacy decision present' USING ERRCODE='23514'; END IF;

  PERFORM 1 FROM payment_intents p
    JOIN fee_quotes q ON q.id=p.fee_quote_id AND q.room_id=p.room_id AND q.buyer_participant_id=p.buyer_participant_id
      AND q.terms_fingerprint=p.terms_fingerprint AND q.transaction_amount=p.transaction_amount
      AND q.fee_amount=p.fee_amount AND q.total_amount=p.total_amount AND q.currency=p.currency
    JOIN payment_intent_events e ON e.payment_intent_id=p.id AND e.room_id=p.room_id
      AND e.event_type='PAYMENT_CONFIRMED' AND e.from_status='DETECTED' AND e.to_status='CONFIRMED'
      AND e.actor_principal_id IS NULL AND e.metadata->>'provider'=p.provider
    JOIN payment_provider_event_inbox i ON i.provider=p.provider AND i.provider_event_id=e.metadata->>'providerEventId'
      AND i.event_type='PAYMENT_NOTIFICATION' AND i.provider_reference=p.provider_reference
      AND i.processing_status='PROCESSED' AND i.processed_at IS NOT NULL AND i.amount=p.total_amount AND i.currency=p.currency
    WHERE p.id=NEW.payment_intent_id AND p.room_id=NEW.room_id AND p.buyer_participant_id=NEW.buyer_id
      AND p.status='CONFIRMED' AND p.confirmed_at IS NOT NULL AND p.currency='VND'
      AND p.transaction_amount>0 AND p.fee_amount>=0 AND p.total_amount=p.transaction_amount+p.fee_amount
      AND p.transaction_amount=(SELECT amount FROM rooms WHERE id=NEW.room_id)
    FOR UPDATE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unverified payment' USING ERRCODE='23514'; END IF;

  SELECT CASE WHEN b.principal_id=NEW.actor_id THEN 'BUYER' ELSE 'SELLER' END INTO actor_role
    FROM room_participants b JOIN room_participants s ON s.room_id=b.room_id
    JOIN principals a ON a.id IN (b.principal_id,s.principal_id)
    WHERE b.room_id=NEW.room_id AND b.id=NEW.buyer_id AND s.id=NEW.seller_id
      AND b.role='BUYER' AND s.role='SELLER' AND b.is_active AND s.is_active
      AND a.id=NEW.actor_id AND a.access_level='USER' FOR SHARE OF b,s,a;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid participant' USING ERRCODE='23514'; END IF;

  SELECT * INTO prior FROM payment_resolution_proposals WHERE payment_intent_id=NEW.payment_intent_id
    ORDER BY version DESC LIMIT 1;
  IF NEW.version<>coalesce(prior.version,0)+1 THEN
    RAISE EXCEPTION 'Outdated version' USING ERRCODE='23514';
  END IF;
  NEW.recorded_at := clock_timestamp();
  IF NEW.status='PENDING' THEN
    IF actor_role<>NEW.initiator_role OR prior.status NOT IN ('DECLINED','CANCELLED') THEN
      RAISE EXCEPTION 'Invalid proposal' USING ERRCODE='23514';
    END IF;
    NEW.created_at := NEW.recorded_at;
  ELSE
    IF prior.status IS DISTINCT FROM 'PENDING'
      OR ROW(prior.proposal_id,prior.kind,prior.initiator_role,prior.buyer_id,prior.seller_id)
        IS DISTINCT FROM ROW(NEW.proposal_id,NEW.kind,NEW.initiator_role,NEW.buyer_id,NEW.seller_id)
      OR (actor_role=NEW.initiator_role)<>(NEW.status='CANCELLED')
      OR NEW.status NOT IN ('DECLINED','CANCELLED',NEW.kind||'_READY') THEN
      RAISE EXCEPTION 'Invalid response' USING ERRCODE='23514';
    END IF;
    NEW.created_at := prior.created_at;
  END IF;
  IF NEW.kind='REFUND' AND NEW.status IN ('PENDING','REFUND_READY') AND NOT EXISTS (
    SELECT 1 FROM participant_bank_destinations WHERE room_id=NEW.room_id
      AND participant_id=NEW.buyer_id AND encryption_version=2
  ) THEN RAISE EXCEPTION 'Unverified destination' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER resolution_validate BEFORE INSERT ON payment_resolution_proposals
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_validate_proposal();
CREATE TRIGGER resolution_no_rewrite BEFORE UPDATE OR DELETE OR TRUNCATE ON payment_resolution_proposals
FOR EACH STATEMENT EXECUTE FUNCTION nguoitrunggian_resolution_reject_history_mutation();
