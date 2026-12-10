ALTER TABLE principals
  ADD COLUMN IF NOT EXISTS access_level varchar(16) NOT NULL DEFAULT 'USER';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'principals_access_level_check'
  ) THEN
    ALTER TABLE principals
      ADD CONSTRAINT principals_access_level_check
      CHECK (access_level IN ('USER', 'ADMIN'));
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_principal_id uuid NOT NULL REFERENCES principals(id) ON DELETE RESTRICT,
  room_id uuid REFERENCES rooms(id) ON DELETE RESTRICT,
  action varchar(64) NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_audit_admin_created_idx
  ON admin_audit_logs(admin_principal_id, created_at);

CREATE INDEX IF NOT EXISTS admin_audit_room_created_idx
  ON admin_audit_logs(room_id, created_at);