CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS principals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS browser_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES principals(id) ON DELETE CASCADE,
  token_hash varchar(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS browser_sessions_principal_idx ON browser_sessions(principal_id);
CREATE INDEX IF NOT EXISTS browser_sessions_active_lookup_idx ON browser_sessions(token_hash, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(8) NOT NULL CHECK (code ~ '^LP-[A-Za-z0-9]{5}$'),
  creator_principal_id uuid NOT NULL REFERENCES principals(id),
  status varchar(32) NOT NULL DEFAULT 'WAITING_FOR_PARTICIPANT',
  amount bigint NOT NULL CHECK (amount > 0),
  terms jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  setup_expires_at timestamptz NOT NULL,
  join_code_claimed_at timestamptz,
  code_released_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS rooms_active_code_unique ON rooms(code) WHERE code_released_at IS NULL;
CREATE INDEX IF NOT EXISTS rooms_creator_idx ON rooms(creator_principal_id);

CREATE TABLE IF NOT EXISTS room_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  principal_id uuid NOT NULL REFERENCES principals(id),
  role varchar(8) NOT NULL CHECK (role IN ('BUYER', 'SELLER')),
  display_name varchar(100) NOT NULL,
  phone_number varchar(32) NOT NULL,
  phone_share_consent boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT room_participants_room_role_unique UNIQUE (room_id, role),
  CONSTRAINT room_participants_room_principal_unique UNIQUE (room_id, principal_id)
);
CREATE INDEX IF NOT EXISTS room_participants_principal_active_idx ON room_participants(principal_id, is_active);

CREATE TABLE IF NOT EXISTS available_room_codes (
  code varchar(8) PRIMARY KEY CHECK (code ~ '^LP-[A-Za-z0-9]{5}$'),
  released_at timestamptz NOT NULL DEFAULT now()
);