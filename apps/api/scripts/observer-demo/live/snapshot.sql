-- Synthetic identity label only. Seed before sealing this session's table.
CREATE TEMP TABLE observer_snapshots (
  room_code text PRIMARY KEY REFERENCES observer_rooms(room_code),
  case_ref text NOT NULL UNIQUE,
  sample_label text NOT NULL UNIQUE,
  revision integer NOT NULL CHECK (revision=1)
);
INSERT INTO observer_snapshots VALUES ('ROOM-D01','DEMO-003','SAMPLE-A',1);
CREATE FUNCTION pg_temp.seal_observer_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Frozen demo snapshot' USING ERRCODE='23514';
END;
$$;
CREATE TRIGGER snapshot_sealed BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE
ON observer_snapshots FOR EACH STATEMENT EXECUTE FUNCTION pg_temp.seal_observer_snapshot();
