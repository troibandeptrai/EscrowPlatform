-- Persist terms acceptance for each participant.
-- The creator accepts by publishing the terms at room creation.
-- The invitee accepts by explicitly confirming the full preview before Claim.
ALTER TABLE room_participants
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

-- Existing memberships were created through the published-room / confirmed-join
-- flow. Preserve the original membership timestamp as the acceptance timestamp.
UPDATE room_participants
SET terms_accepted_at = joined_at
WHERE terms_accepted_at IS NULL;

-- V2 incorrectly left successfully claimed rooms in TERMS_PENDING. A successful
-- claim already followed the user's explicit confirmation-to-join action.
UPDATE rooms AS r
SET status = 'WAITING_FOR_PAYMENT'
WHERE r.status IN ('WAITING_FOR_PARTICIPANT', 'TERMS_PENDING')
  AND r.join_code_claimed_at IS NOT NULL
  AND r.code_released_at IS NULL
  AND (
    SELECT count(*)
    FROM room_participants AS p
    WHERE p.room_id = r.id AND p.is_active = true
  ) = 2;