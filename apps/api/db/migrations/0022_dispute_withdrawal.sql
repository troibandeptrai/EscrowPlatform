-- Preserve historical events. New cases use the shared room chat only.
ALTER TABLE room_dispute_events DROP CONSTRAINT room_dispute_events_kind_check;
ALTER TABLE room_dispute_events ADD CONSTRAINT room_dispute_events_kind_check CHECK(kind IN
  ('OPEN','INVITE','PROPOSE','ACCEPT','DECLINE','JOIN','LEAVE','TIMEOUT','NOTE','PHONE_BUYER','PHONE_SELLER','READ','WITHDRAW'));
CREATE UNIQUE INDEX one_withdrawal_per_dispute ON room_dispute_events(dispute_id) WHERE kind='WITHDRAW';
CREATE FUNCTION guard_dispute_withdrawal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind IN ('PROPOSE','ACCEPT','DECLINE') THEN
    RAISE EXCEPTION 'Legacy dispute proposals are retired' USING ERRCODE='23514';
  END IF;
  IF NEW.kind='WITHDRAW' AND NOT EXISTS (
    SELECT 1 FROM room_disputes d JOIN room_participants p ON p.id=d.opened_by AND p.room_id=d.room_id
    WHERE d.id=NEW.dispute_id AND d.closed_at IS NULL AND p.is_active AND p.principal_id=NEW.actor
  ) THEN
    RAISE EXCEPTION 'Only the opener may withdraw' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER dispute_withdrawal_guard BEFORE INSERT ON room_dispute_events
FOR EACH ROW EXECUTE FUNCTION guard_dispute_withdrawal();
CREATE FUNCTION require_dispute_withdrawal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.closed_at IS NOT NULL AND OLD.closed_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM room_dispute_events WHERE dispute_id=NEW.id AND kind='WITHDRAW'
  ) THEN
    RAISE EXCEPTION 'Missing withdrawal event' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER dispute_close_guard BEFORE UPDATE OF closed_at ON room_disputes
FOR EACH ROW EXECUTE FUNCTION require_dispute_withdrawal();
