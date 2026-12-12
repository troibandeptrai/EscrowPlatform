-- Add application-layer ciphertext storage for participant personal data only.
-- Room terms and other transaction/business fields remain ordinary queryable data.
-- Existing participant plaintext is migrated by backfill-sensitive-data.ts, not by SQL.

ALTER TABLE room_participants
  ALTER COLUMN display_name DROP NOT NULL,
  ALTER COLUMN phone_number DROP NOT NULL;

ALTER TABLE room_participants
  ADD COLUMN encrypted_personal_data_payload text,
  ADD COLUMN personal_data_iv varchar(16),
  ADD COLUMN personal_data_auth_tag varchar(24);

ALTER TABLE room_participants
  ADD CONSTRAINT room_participants_personal_data_storage_shape_check
  CHECK (
    (
      display_name IS NOT NULL
      AND phone_number IS NOT NULL
      AND encrypted_personal_data_payload IS NULL
      AND personal_data_iv IS NULL
      AND personal_data_auth_tag IS NULL
    )
    OR
    (
      display_name IS NULL
      AND phone_number IS NULL
      AND encrypted_personal_data_payload IS NOT NULL
      AND encrypted_personal_data_payload <> ''
      AND personal_data_iv IS NOT NULL
      AND char_length(personal_data_iv) = 16
      AND personal_data_auth_tag IS NOT NULL
      AND char_length(personal_data_auth_tag) = 24
    )
  );
