-- FE-4E.1: bind canonical bank identity to AES-GCM authenticated data.
-- Existing records remain version 1 and are readable, but are not refund eligible.
ALTER TABLE participant_bank_destinations
  ADD COLUMN encryption_version smallint NOT NULL DEFAULT 1;

ALTER TABLE participant_bank_destinations
  ADD CONSTRAINT participant_bank_destinations_encryption_version_check
  CHECK (encryption_version IN (1, 2));

CREATE OR REPLACE FUNCTION nguoitrunggian_guard_bank_destination_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_room_status varchar(32);
  v_creator_principal_id uuid;
  v_participant_principal_id uuid;
  v_active_participants integer;
  v_has_payment_intent boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Bank destination records cannot be deleted.' USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT status INTO v_room_status FROM rooms WHERE id = NEW.room_id FOR UPDATE;
    SELECT EXISTS (SELECT 1 FROM payment_intents WHERE room_id = NEW.room_id)
      INTO v_has_payment_intent;
    IF NEW.encryption_version <> 2 THEN
      RAISE EXCEPTION 'New bank destinations must use authenticated encryption version 2.' USING ERRCODE = '23514';
    END IF;
    IF v_room_status NOT IN ('WAITING_FOR_PARTICIPANT', 'WAITING_FOR_PAYMENT') OR v_has_payment_intent THEN
      RAISE EXCEPTION 'Bank destination cannot be added after payment intent creation or room closure.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(NEW.id, NEW.room_id, NEW.participant_id, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.room_id, OLD.participant_id, OLD.created_at) THEN
    RAISE EXCEPTION 'Bank destination ownership identity is immutable.' USING ERRCODE = '23514';
  END IF;

  SELECT r.status, r.creator_principal_id, p.principal_id
    INTO v_room_status, v_creator_principal_id, v_participant_principal_id
  FROM rooms r
  JOIN room_participants p
    ON p.id = OLD.participant_id AND p.room_id = OLD.room_id
  WHERE r.id = OLD.room_id
  FOR UPDATE OF r;

  SELECT count(*)::integer INTO v_active_participants
  FROM room_participants
  WHERE room_id = OLD.room_id AND is_active = true;

  SELECT EXISTS (
    SELECT 1 FROM payment_intents WHERE room_id = OLD.room_id
  ) INTO v_has_payment_intent;

  IF NEW.encryption_version <> 2
     OR v_room_status IS DISTINCT FROM 'WAITING_FOR_PARTICIPANT'
     OR v_creator_principal_id IS DISTINCT FROM v_participant_principal_id
     OR v_active_participants <> 1
     OR v_has_payment_intent THEN
    RAISE EXCEPTION 'Bank destination may only be updated by the creator before the second participant joins and before payment.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER participant_bank_destinations_mutation_guard
BEFORE INSERT OR UPDATE OR DELETE ON participant_bank_destinations
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_guard_bank_destination_mutation();

CREATE OR REPLACE FUNCTION nguoitrunggian_reject_bank_destination_truncate()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Bank destination records cannot be truncated.' USING ERRCODE = '23514';
  RETURN NULL;
END;
$$;

CREATE TRIGGER participant_bank_destinations_truncate_guard
BEFORE TRUNCATE ON participant_bank_destinations
FOR EACH STATEMENT EXECUTE FUNCTION nguoitrunggian_reject_bank_destination_truncate();