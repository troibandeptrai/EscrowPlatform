-- One immutable, encrypted bank destination per participant per room.
-- Account number and account-holder name are encrypted by the application using AES-256-GCM.

CREATE UNIQUE INDEX IF NOT EXISTS room_participants_id_room_unique
  ON room_participants (id, room_id);

CREATE TABLE IF NOT EXISTS participant_bank_destinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  bank_code varchar(32) NOT NULL,
  bank_name varchar(120) NOT NULL,
  encrypted_payload text NOT NULL,
  iv varchar(24) NOT NULL,
  auth_tag varchar(24) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT participant_bank_destinations_room_participant_fk
    FOREIGN KEY (participant_id, room_id)
    REFERENCES room_participants (id, room_id)
    ON DELETE CASCADE,
  CONSTRAINT participant_bank_destinations_room_participant_unique
    UNIQUE (room_id, participant_id),
  CONSTRAINT participant_bank_destinations_participant_unique
    UNIQUE (participant_id),
  CONSTRAINT participant_bank_destinations_bank_code_check
    CHECK (bank_code ~ '^[A-Za-z0-9._-]{2,32}$'),
  CONSTRAINT participant_bank_destinations_bank_name_check
    CHECK (char_length(bank_name) BETWEEN 2 AND 120),
  CONSTRAINT participant_bank_destinations_ciphertext_check
    CHECK (encrypted_payload <> '' AND char_length(iv) = 16 AND char_length(auth_tag) = 24)
);

CREATE INDEX IF NOT EXISTS participant_bank_destinations_room_idx
  ON participant_bank_destinations (room_id);
