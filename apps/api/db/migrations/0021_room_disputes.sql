CREATE TABLE room_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id),
  prior_status text NOT NULL CHECK(prior_status IN ('WAITING_FOR_PAYMENT','TERMS_PENDING','AWAITING_RESOLUTION','PAYMENT_DETECTED')),
  opened_by uuid NOT NULL,
  reason text NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 1 AND 600),
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  invited_at timestamptz,
  closed_at timestamptz,
  FOREIGN KEY(opened_by,room_id) REFERENCES room_participants(id,room_id)
);
CREATE UNIQUE INDEX one_open_dispute ON room_disputes(room_id) WHERE closed_at IS NULL;
CREATE TABLE room_dispute_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ordinal bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  dispute_id uuid NOT NULL REFERENCES room_disputes(id),
  actor uuid NOT NULL REFERENCES principals(id),
  kind text NOT NULL CHECK(kind IN ('OPEN','INVITE','PROPOSE','ACCEPT','DECLINE','JOIN','LEAVE','TIMEOUT','NOTE','PHONE_BUYER','PHONE_SELLER','READ')),
  body text,
  proposal uuid,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(dispute_id,id),
  FOREIGN KEY(dispute_id,proposal) REFERENCES room_dispute_events(dispute_id,id),
  CHECK((kind IN ('NOTE','PROPOSE') AND body IS NOT NULL AND char_length(btrim(body)) BETWEEN 1 AND 600)
    OR (kind NOT IN ('NOTE','PROPOSE') AND body IS NULL)),
  CHECK((kind IN ('ACCEPT','DECLINE')) = (proposal IS NOT NULL))
);
CREATE INDEX dispute_history ON room_dispute_events(dispute_id,ordinal);
CREATE UNIQUE INDEX one_response_per_proposal ON room_dispute_events(proposal) WHERE proposal IS NOT NULL;
CREATE TRIGGER dispute_log_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON room_dispute_events
FOR EACH STATEMENT EXECUTE FUNCTION room_chat_history_guard();
CREATE FUNCTION guard_dispute_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.closed_at IS NOT NULL OR
     ROW(NEW.id,NEW.room_id,NEW.opened_by,NEW.reason,NEW.opened_at,NEW.prior_status)
     IS DISTINCT FROM ROW(OLD.id,OLD.room_id,OLD.opened_by,OLD.reason,OLD.opened_at,OLD.prior_status)
     OR (OLD.invited_at IS NOT NULL AND NEW.invited_at IS DISTINCT FROM OLD.invited_at)
  THEN RAISE EXCEPTION 'Dispute record is sealed' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER dispute_record_guard BEFORE UPDATE ON room_disputes FOR EACH ROW EXECUTE FUNCTION guard_dispute_record();
CREATE TRIGGER dispute_keep BEFORE DELETE OR TRUNCATE ON room_disputes FOR EACH STATEMENT EXECUTE FUNCTION room_chat_history_guard();
CREATE TABLE dispute_observers (
  dispute_id uuid NOT NULL REFERENCES room_disputes(id),
  session_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES principals(id),
  valid_until timestamptz NOT NULL,
  PRIMARY KEY(dispute_id,session_id)
);
ALTER TABLE room_timeline DROP CONSTRAINT room_timeline_kind_check;
ALTER TABLE room_timeline ADD CONSTRAINT room_timeline_kind_check CHECK(kind IN ('CREATED','JOINED','ACCEPTED','STATUS','MESSAGE','DISPUTE'));
