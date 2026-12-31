CREATE TABLE admin_auth_state (
 principal_id uuid PRIMARY KEY REFERENCES principals(id) ON DELETE CASCADE,
 last_step bigint NOT NULL DEFAULT -1,
 failures int NOT NULL DEFAULT 0 CHECK(failures BETWEEN 0 AND 5),
 blocked_until timestamptz
);
CREATE TABLE admin_grants (
 session_id uuid PRIMARY KEY REFERENCES browser_sessions(id) ON DELETE CASCADE,
 principal_id uuid NOT NULL REFERENCES principals(id) ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('OBSERVER','REVIEWER','SECURITY')),
 config_id text NOT NULL,
 verified_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL
);
CREATE INDEX admin_grant_owner ON admin_grants(principal_id,expires_at);
CREATE TABLE admin_auth_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 principal_id uuid NOT NULL REFERENCES principals(id),
 action text NOT NULL CHECK(action IN ('DENIED','LOCKED','VERIFIED','REVOKED','LOGOUT')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_auth_recent ON admin_auth_events(principal_id,id DESC);
CREATE FUNCTION protect_admin_auth_events() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Authentication history is append-only'; END $$;
CREATE TRIGGER admin_auth_events_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON admin_auth_events
FOR EACH STATEMENT EXECUTE FUNCTION protect_admin_auth_events();
CREATE FUNCTION expire_admin_grants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.access_level IS DISTINCT FROM NEW.access_level THEN
   DELETE FROM admin_grants WHERE principal_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER invalidate_admin_role AFTER UPDATE OF access_level ON principals
FOR EACH ROW EXECUTE FUNCTION expire_admin_grants();
