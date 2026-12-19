-- Dedicated temporary workspace. The latest immutable event is the case state.
CREATE TEMP TABLE samples(
 id text PRIMARY KEY, title text NOT NULL, scenario text NOT NULL
 CHECK(scenario IN ('MATCH','INCOMPLETE','MISMATCH'))
);
INSERT INTO samples VALUES
 ('HS-01','Đối chiếu biên bản mẫu','MATCH'),
 ('HS-02','Kiểm tra phụ lục','INCOMPLETE'),
 ('HS-03','Đối chiếu phiên bản tài liệu','MISMATCH');
CREATE TEMP TABLE history(
 id text NOT NULL REFERENCES samples, version integer NOT NULL CHECK(version BETWEEN 1 AND 3),
 actor text NOT NULL CHECK(actor IN ('A','B')), action text NOT NULL,
 state text NOT NULL, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(id,version)
);
CREATE TEMP VIEW queue AS
 SELECT s.id,s.title,coalesce(h.version,0) AS version,h.actor,
 coalesce(h.state,'READY') AS state, h.reason
 FROM samples s LEFT JOIN LATERAL
 (SELECT * FROM history WHERE id=s.id ORDER BY version DESC LIMIT 1) h ON true;
CREATE FUNCTION pg_temp.advance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prev pg_temp.queue%ROWTYPE; sample text;
BEGIN
 SELECT * INTO STRICT prev FROM pg_temp.queue WHERE id=NEW.id;
 IF NEW.version<>prev.version+1 OR (prev.actor IS NOT NULL AND prev.actor<>NEW.actor) THEN
   RAISE EXCEPTION 'Conflict' USING ERRCODE='23514';
 END IF;
 NEW.reason:='NONE';
 IF prev.state='READY' AND NEW.action='CLAIM' THEN NEW.state:='CLAIMED';
 ELSIF prev.state='CLAIMED' AND NEW.action='PROCESS' THEN NEW.state:='PROCESSING';
 ELSIF prev.state='PROCESSING' AND NEW.action='RESULT' THEN
   SELECT scenario INTO STRICT sample FROM pg_temp.samples WHERE id=NEW.id;
   NEW.state:=CASE WHEN sample='MATCH' THEN 'DONE' ELSE 'MANUAL' END;
   NEW.reason:=sample;
 ELSE RAISE EXCEPTION 'Invalid transition' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER transitions BEFORE INSERT ON history FOR EACH ROW EXECUTE FUNCTION pg_temp.advance();
CREATE FUNCTION pg_temp.frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Frozen' USING ERRCODE='23514'; END $$;
CREATE TRIGGER protect_history BEFORE UPDATE OR DELETE OR TRUNCATE ON history
FOR EACH STATEMENT EXECUTE FUNCTION pg_temp.frozen();
CREATE TRIGGER protect_samples BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON samples
FOR EACH STATEMENT EXECUTE FUNCTION pg_temp.frozen();
