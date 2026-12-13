ALTER TABLE payment_provider_event_inbox
  ADD COLUMN IF NOT EXISTS processing_claim_token uuid;