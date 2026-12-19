-- FE-4E.2 static observer fixtures only. One dedicated connection per test session.
CREATE TEMP TABLE observer_rooms (
  room_code text PRIMARY KEY CHECK (room_code IN ('ROOM-D01','ROOM-D02')),
  priority text NOT NULL CHECK (priority IN ('HIGH','NORMAL'))
);
INSERT INTO observer_rooms VALUES ('ROOM-D01','HIGH'),('ROOM-D02','NORMAL');

CREATE TEMP TABLE observer_events (
  event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_code text NOT NULL REFERENCES observer_rooms,
  action text NOT NULL CHECK (action IN ('OPEN','REVIEWED','NOTE')),
  template_id smallint,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (CASE WHEN action='NOTE' THEN template_id IS NOT NULL AND template_id BETWEEN 1 AND 3
              ELSE template_id IS NULL END),
  UNIQUE NULLS NOT DISTINCT (room_code,action,template_id)
);

CREATE FUNCTION pg_temp.observer_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Read-only demo history' USING ERRCODE='23514';
  END IF;
  IF NEW.action <> 'OPEN' AND NOT EXISTS (
    SELECT 1 FROM pg_temp.observer_events WHERE room_code=NEW.room_code AND action='OPEN'
  ) THEN
    RAISE EXCEPTION 'Open this sample room first' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER observer_history_guard BEFORE INSERT OR UPDATE OR DELETE ON observer_events
FOR EACH ROW EXECUTE FUNCTION pg_temp.observer_guard();
CREATE TRIGGER observer_truncate_guard BEFORE TRUNCATE ON observer_events
FOR EACH STATEMENT EXECUTE FUNCTION pg_temp.observer_guard();

CREATE TEMP VIEW observer_summary AS
SELECT r.room_code,r.priority,
  CASE WHEN bool_or(e.action='REVIEWED') THEN 'REVIEWED'
       WHEN bool_or(e.action='OPEN') THEN 'IN_REVIEW' ELSE 'UNSEEN' END AS progress,
  count(*) FILTER (WHERE e.action='NOTE') AS note_count
FROM pg_temp.observer_rooms r LEFT JOIN pg_temp.observer_events e USING(room_code)
GROUP BY r.room_code,r.priority;
