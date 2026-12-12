-- Track bank-destination changes without storing account data or cryptographic material.
CREATE TABLE IF NOT EXISTS bank_destination_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_principal_id uuid NOT NULL
    REFERENCES principals(id) ON DELETE RESTRICT,
  room_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  action varchar(64) NOT NULL
    CONSTRAINT bank_destination_audit_logs_action_check
    CHECK (action = 'BANK_DESTINATION_UPDATED'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bank_destination_audit_logs_room_participant_fk
    FOREIGN KEY (participant_id, room_id)
    REFERENCES room_participants (id, room_id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS bank_destination_audit_logs_room_created_idx
  ON bank_destination_audit_logs (room_id, created_at);

CREATE INDEX IF NOT EXISTS bank_destination_audit_logs_actor_created_idx
  ON bank_destination_audit_logs (actor_principal_id, created_at);
