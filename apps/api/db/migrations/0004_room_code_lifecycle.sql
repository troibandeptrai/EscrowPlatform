-- Terminal room status and Room Code release are one database invariant.
-- A released code enters the reusable pool in the same transaction.
-- Historical room rows are retained.

CREATE OR REPLACE FUNCTION escrow_mark_terminal_room_code_released()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IN ('COMPLETED', 'EXPIRED', 'CANCELLED')
     AND OLD.code_released_at IS NULL THEN
    NEW.code_released_at := COALESCE(NEW.code_released_at, now());
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION escrow_return_terminal_room_code_to_pool()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IN ('COMPLETED', 'EXPIRED', 'CANCELLED')
     AND OLD.code_released_at IS NULL
     AND NEW.code_released_at IS NOT NULL THEN
    INSERT INTO available_room_codes (code, released_at)
    VALUES (NEW.code, NEW.code_released_at)
    ON CONFLICT (code) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rooms_mark_terminal_code_released ON rooms;
CREATE TRIGGER rooms_mark_terminal_code_released
BEFORE UPDATE OF status ON rooms
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION escrow_mark_terminal_room_code_released();

DROP TRIGGER IF EXISTS rooms_return_terminal_code_to_pool ON rooms;
CREATE TRIGGER rooms_return_terminal_code_to_pool
AFTER UPDATE OF status ON rooms
FOR EACH ROW
WHEN (
  OLD.status IS DISTINCT FROM NEW.status
  AND OLD.code_released_at IS NULL
  AND NEW.code_released_at IS NOT NULL
)
EXECUTE FUNCTION escrow_return_terminal_room_code_to_pool();

-- Backfill terminal rooms created before this migration.
UPDATE rooms
SET code_released_at = COALESCE(code_released_at, now())
WHERE status IN ('COMPLETED', 'EXPIRED', 'CANCELLED')
  AND code_released_at IS NULL;

INSERT INTO available_room_codes (code, released_at)
SELECT code, code_released_at
FROM rooms
WHERE status IN ('COMPLETED', 'EXPIRED', 'CANCELLED')
  AND code_released_at IS NOT NULL
ON CONFLICT (code) DO NOTHING;