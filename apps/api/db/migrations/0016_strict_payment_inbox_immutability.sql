-- FE-4E prerequisite: strict allowlist for provider inbox operational updates.
-- All columns except the explicitly listed operational fields are immutable.
-- New columns are immutable by default.

CREATE OR REPLACE FUNCTION nguoitrunggian_guard_provider_inbox_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Provider inbox evidence cannot be deleted.'
      USING ERRCODE = '23514';
  END IF;

  IF (
    to_jsonb(NEW) - ARRAY[
      'processing_status',
      'attempt_count',
      'next_attempt_at',
      'processing_lease_until',
      'processing_claim_token',
      'last_error_code',
      'processed_at'
    ]::text[]
  ) IS DISTINCT FROM (
    to_jsonb(OLD) - ARRAY[
      'processing_status',
      'attempt_count',
      'next_attempt_at',
      'processing_lease_until',
      'processing_claim_token',
      'last_error_code',
      'processed_at'
    ]::text[]
  ) THEN
    RAISE EXCEPTION 'Provider inbox identity and evidence are immutable.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;
