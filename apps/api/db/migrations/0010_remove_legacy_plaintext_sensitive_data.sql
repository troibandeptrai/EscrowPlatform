-- Destructive finalization. Only finalize-sensitive-data.ts may apply this file.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM room_participants
    WHERE display_name IS NOT NULL
       OR phone_number IS NOT NULL
       OR encrypted_personal_data_payload IS NULL
       OR personal_data_iv IS NULL
       OR personal_data_auth_tag IS NULL
  ) THEN
    RAISE EXCEPTION 'Participant personal-data backfill is incomplete; refusing to drop plaintext.';
  END IF;
END
$$;

ALTER TABLE room_participants
  DROP CONSTRAINT room_participants_personal_data_storage_shape_check,
  DROP COLUMN display_name,
  DROP COLUMN phone_number,
  ALTER COLUMN encrypted_personal_data_payload SET NOT NULL,
  ALTER COLUMN personal_data_iv SET NOT NULL,
  ALTER COLUMN personal_data_auth_tag SET NOT NULL;
