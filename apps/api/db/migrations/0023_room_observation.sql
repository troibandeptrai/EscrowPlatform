CREATE TABLE room_observer_visits (
  room_id uuid NOT NULL REFERENCES rooms(id),
  session_id uuid NOT NULL REFERENCES browser_sessions(id) ON DELETE CASCADE,
  principal_id uuid NOT NULL REFERENCES principals(id),
  valid_until timestamptz NOT NULL,
  PRIMARY KEY (room_id,session_id)
);

CREATE TABLE room_observer_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ordinal bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  room_id uuid NOT NULL REFERENCES rooms(id),
  actor uuid NOT NULL REFERENCES principals(id),
  kind text NOT NULL CHECK(kind IN ('JOIN','LEAVE','TIMEOUT','READ','NOTE','PHONE_BUYER','PHONE_SELLER')),
  body text,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((kind = 'NOTE' AND body IS NOT NULL AND char_length(btrim(body)) BETWEEN 1 AND 600)
    OR (kind <> 'NOTE' AND body IS NULL))
);
CREATE INDEX room_observer_history ON room_observer_events(room_id,ordinal);
CREATE TRIGGER observer_log_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON room_observer_events
FOR EACH STATEMENT EXECUTE FUNCTION room_chat_history_guard();
