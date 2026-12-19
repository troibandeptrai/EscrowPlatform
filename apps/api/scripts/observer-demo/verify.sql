DO $test$
BEGIN
  IF (SELECT count(*) FROM observer_summary WHERE progress='UNSEEN' AND note_count=0)<>2
    THEN RAISE EXCEPTION 'initial state'; END IF;
  BEGIN
    INSERT INTO observer_events(room_code,action) VALUES ('ROOM-D01','REVIEWED');
    RAISE EXCEPTION 'review before opening accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO observer_events(room_code,action) VALUES ('UNKNOWN','OPEN');
    RAISE EXCEPTION 'orphan accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  INSERT INTO observer_events(room_code,action) VALUES ('ROOM-D01','OPEN');
  INSERT INTO observer_events(room_code,action) VALUES ('ROOM-D01','OPEN') ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT FROM observer_summary WHERE room_code='ROOM-D01' AND progress='IN_REVIEW')
    THEN RAISE EXCEPTION 'opening failed'; END IF;
  BEGIN
    INSERT INTO observer_events(room_code,action,template_id) VALUES ('ROOM-D02','NOTE',1);
    RAISE EXCEPTION 'cross-room note accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO observer_events(room_code,action) VALUES ('ROOM-D01','NOTE');
    RAISE EXCEPTION 'missing template accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO observer_events(room_code,action,template_id) VALUES ('ROOM-D01','NOTE',4);
    RAISE EXCEPTION 'unknown template accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO observer_events(room_code,action) VALUES ('ROOM-D01','EDIT_ROOM');
    RAISE EXCEPTION 'unknown action accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO observer_events(room_code,action,template_id)
    VALUES ('ROOM-D01','NOTE',1),('ROOM-D01','NOTE',1) ON CONFLICT DO NOTHING;
  INSERT INTO observer_events(room_code,action)
    VALUES ('ROOM-D01','REVIEWED'),('ROOM-D01','REVIEWED') ON CONFLICT DO NOTHING;
  INSERT INTO observer_events(room_code,action,template_id) VALUES ('ROOM-D01','NOTE',2);
  BEGIN
    UPDATE observer_events SET template_id=3 WHERE template_id=1;
    RAISE EXCEPTION 'update accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    DELETE FROM observer_events;
    RAISE EXCEPTION 'delete accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    TRUNCATE observer_events;
    RAISE EXCEPTION 'truncate accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  IF (SELECT count(*) FROM observer_events)<>4 OR
     NOT EXISTS (SELECT FROM observer_summary WHERE room_code='ROOM-D01' AND progress='REVIEWED' AND note_count=2)
     OR NOT EXISTS (SELECT FROM observer_summary WHERE room_code='ROOM-D02' AND progress='UNSEEN' AND note_count=0)
     THEN RAISE EXCEPTION 'duplicate, status or isolation failed'; END IF;
END;
$test$;
SELECT * FROM observer_summary ORDER BY room_code;
