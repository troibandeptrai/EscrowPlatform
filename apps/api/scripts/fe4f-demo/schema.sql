-- Session-local fixtures only. State is derived from immutable review events.
CREATE TEMP TABLE sample_files (
  id text PRIMARY KEY CHECK (id IN ('F01','F02','F03')),
  room text UNIQUE NOT NULL,
  seller text NOT NULL,
  label text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  both_agreed boolean NOT NULL
);
CREATE TEMP TABLE file_history (
  file_id text NOT NULL REFERENCES sample_files(id),
  step integer NOT NULL CHECK (step IN (1,2)),
  actor text NOT NULL CHECK (actor IN ('A','B')),
  action text NOT NULL,
  request_id uuid NOT NULL,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (file_id,step),
  UNIQUE (actor,request_id),
  UNIQUE (file_id,actor),
  CHECK ((step=1 AND action='OPEN') OR (step=2 AND action IN ('MATCH','FLAG')))
);
CREATE FUNCTION pg_temp.guard_file() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'sealed' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM pg_temp.sample_files WHERE id=NEW.file_id AND both_agreed FOR UPDATE;
  IF NOT FOUND OR NEW.step <> (SELECT count(*)+1 FROM pg_temp.file_history WHERE file_id=NEW.file_id) THEN
    RAISE EXCEPTION 'invalid review' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER history_sequence BEFORE INSERT ON file_history
FOR EACH ROW EXECUTE FUNCTION pg_temp.guard_file();
CREATE TRIGGER sealed_history BEFORE UPDATE OR DELETE OR TRUNCATE ON file_history
FOR EACH STATEMENT EXECUTE FUNCTION pg_temp.guard_file();
