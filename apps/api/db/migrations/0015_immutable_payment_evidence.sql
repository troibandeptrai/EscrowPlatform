-- FE-4C/FE-4D hardening: payment evidence is immutable.
-- Keep actor identity for append-only evidence; principal deletion must not rewrite audit rows.
ALTER TABLE payment_intent_events
  DROP CONSTRAINT IF EXISTS payment_intent_events_actor_principal_id_fkey;
ALTER TABLE payment_intent_events
  ADD CONSTRAINT payment_intent_events_actor_principal_id_fkey
  FOREIGN KEY (actor_principal_id) REFERENCES principals(id) ON DELETE RESTRICT;

-- Provider inbox processing and lease fields remain mutable for reconciliation.

CREATE OR REPLACE FUNCTION nguoitrunggian_reject_payment_intent_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Payment Intent evidence is append-only and cannot be changed or deleted.'
    USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER payment_intent_events_immutable_guard
BEFORE UPDATE OR DELETE ON payment_intent_events
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_reject_payment_intent_event_mutation();

CREATE OR REPLACE FUNCTION nguoitrunggian_reject_payment_evidence_truncate()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Payment evidence cannot be truncated.' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER payment_intent_events_truncate_guard
BEFORE TRUNCATE ON payment_intent_events
FOR EACH STATEMENT EXECUTE FUNCTION nguoitrunggian_reject_payment_evidence_truncate();

CREATE OR REPLACE FUNCTION nguoitrunggian_guard_provider_inbox_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Provider inbox evidence cannot be deleted.'
      USING ERRCODE = '23514';
  END IF;

  IF ROW(
    NEW.id, NEW.provider, NEW.provider_event_id, NEW.event_type,
    NEW.provider_reference, NEW.amount, NEW.currency, NEW.occurred_at,
    NEW.payload_hash, NEW.signed_at, NEW.received_at
  ) IS DISTINCT FROM ROW(
    OLD.id, OLD.provider, OLD.provider_event_id, OLD.event_type,
    OLD.provider_reference, OLD.amount, OLD.currency, OLD.occurred_at,
    OLD.payload_hash, OLD.signed_at, OLD.received_at
  ) THEN
    RAISE EXCEPTION 'Provider inbox identity and signed evidence are immutable.'
      USING ERRCODE = '23514';
  END IF;

  -- processing_status, attempt_count, leases, claim token, next_attempt_at,
  -- last_error_code and processed_at remain mutable operational fields.
  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_provider_event_inbox_identity_guard
BEFORE UPDATE OR DELETE ON payment_provider_event_inbox
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_guard_provider_inbox_identity();

CREATE TRIGGER payment_provider_event_inbox_truncate_guard
BEFORE TRUNCATE ON payment_provider_event_inbox
FOR EACH STATEMENT EXECUTE FUNCTION nguoitrunggian_reject_payment_evidence_truncate();
