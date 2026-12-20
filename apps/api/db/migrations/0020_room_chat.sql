-- Room-local order: all writers take the room lock before allocating a sequence.
CREATE TABLE room_timeline (
  room_id uuid NOT NULL REFERENCES rooms(id),
  seq integer NOT NULL CHECK(seq > 0),
  actor uuid,
  client_id uuid,
  kind text NOT NULL CHECK(kind IN ('CREATED','JOINED','ACCEPTED','STATUS','MESSAGE')),
  body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 1000 AND btrim(body) <> ''),
  posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(room_id,seq),
  FOREIGN KEY(actor,room_id) REFERENCES room_participants(id,room_id),
  UNIQUE(room_id,actor,client_id),
  CHECK((kind='MESSAGE' AND actor IS NOT NULL AND client_id IS NOT NULL)
     OR (kind<>'MESSAGE' AND actor IS NULL AND client_id IS NULL))
);
CREATE INDEX room_chat_recent ON room_timeline(room_id,actor,posted_at) WHERE actor IS NOT NULL;
CREATE TABLE room_chat_receipts (
  room_id uuid NOT NULL,
  member uuid NOT NULL,
  received integer NOT NULL CHECK(received>=0),
  seen integer NOT NULL CHECK(seen BETWEEN 0 AND received),
  PRIMARY KEY(room_id,member),
  FOREIGN KEY(member,room_id) REFERENCES room_participants(id,room_id)
);
CREATE FUNCTION room_chat_history_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Room history is append only' USING ERRCODE='23514';
END $$;
CREATE TRIGGER room_chat_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON room_timeline
FOR EACH STATEMENT EXECUTE FUNCTION room_chat_history_guard();

-- Reconstruct only facts that have a recorded timestamp.
INSERT INTO room_timeline(room_id,seq,kind,body,posted_at)
SELECT room_id,row_number() OVER(PARTITION BY room_id ORDER BY ts,rank_id,body),kind,body,ts
FROM (
  SELECT id AS room_id,created_at AS ts,1 AS rank_id,'CREATED' AS kind,'ROOM' AS body FROM rooms
  UNION ALL SELECT room_id,joined_at,2,'JOINED',role FROM room_participants
  UNION ALL SELECT room_id,terms_accepted_at,3,'ACCEPTED',role FROM room_participants WHERE terms_accepted_at IS NOT NULL
) AS facts;
CREATE FUNCTION room_chat_bot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE rid uuid; n integer;
BEGIN
  IF TG_TABLE_NAME='rooms' THEN rid:=NEW.id; ELSE rid:=NEW.room_id; END IF;
  PERFORM 1 FROM rooms WHERE id=rid FOR UPDATE;
  SELECT coalesce(max(seq),0)+1 INTO n FROM room_timeline WHERE room_id=rid;
  IF TG_TABLE_NAME='rooms' THEN
    IF TG_OP='INSERT' THEN
      INSERT INTO room_timeline(room_id,seq,kind,body) VALUES(rid,n,'CREATED','ROOM');
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      INSERT INTO room_timeline(room_id,seq,kind,body) VALUES(rid,n,'STATUS',NEW.status);
    END IF;
  ELSE
    IF TG_OP='INSERT' THEN
      INSERT INTO room_timeline(room_id,seq,kind,body) VALUES(rid,n,'JOINED',NEW.role);
      n:=n+1;
    END IF;
    IF NEW.terms_accepted_at IS NOT NULL AND (TG_OP='INSERT' OR OLD.terms_accepted_at IS NULL) THEN
      INSERT INTO room_timeline(room_id,seq,kind,body) VALUES(rid,n,'ACCEPTED',NEW.role);
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER room_chat_room AFTER INSERT OR UPDATE OF status ON rooms
FOR EACH ROW EXECUTE FUNCTION room_chat_bot();
CREATE TRIGGER room_chat_member AFTER INSERT OR UPDATE OF terms_accepted_at ON room_participants
FOR EACH ROW EXECUTE FUNCTION room_chat_bot();

-- Local preview only. Never store addresses, message text or delivery credentials here.
CREATE TABLE room_chat_mail_preview (
  room_id uuid NOT NULL,
  member uuid NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  last_seq integer,
  PRIMARY KEY(room_id,member),
  FOREIGN KEY(member,room_id) REFERENCES room_participants(id,room_id),
  FOREIGN KEY(room_id,last_seq) REFERENCES room_timeline(room_id,seq)
);
