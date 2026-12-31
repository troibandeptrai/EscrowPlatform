ALTER TABLE admin_auth_events
  ADD COLUMN source_tag text CHECK (source_tag ~ '^[0-9a-f]{16}$'),
  ADD COLUMN device text CHECK (device IN ('MOBILE','DESKTOP','UNKNOWN')),
  ADD COLUMN signal text CHECK (
    signal IS NULL OR
    (signal='REPEATED' AND action='DENIED') OR
    (signal='LOCKOUT' AND action='LOCKED')
  );
CREATE INDEX admin_soc_recent ON admin_auth_events(id DESC) WHERE signal IS NOT NULL;
CREATE TABLE admin_soc_receipts (
  event_id bigint PRIMARY KEY REFERENCES admin_auth_events(id),
  reviewed_by uuid NOT NULL REFERENCES principals(id),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER admin_soc_receipts_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON admin_soc_receipts
FOR EACH STATEMENT EXECUTE FUNCTION protect_admin_auth_events();
