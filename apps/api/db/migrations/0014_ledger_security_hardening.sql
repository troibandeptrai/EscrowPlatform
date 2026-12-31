-- FE-4D final hardening: reject unapproved adjustments and user-provided metadata.
-- This migration is restricted by migrate.ts to a confirmed loopback disposable test database.

CREATE OR REPLACE FUNCTION nguoitrunggian_ledger_reject_unapproved_adjustment()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.journal_kind = 'ADJUSTMENT' THEN
    RAISE EXCEPTION 'Ledger adjustments are disabled until an approved adjustment policy exists.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_journals_adjustment_disabled_guard
BEFORE INSERT ON ledger_journals
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_ledger_reject_unapproved_adjustment();

ALTER TABLE ledger_journals
  ADD CONSTRAINT ledger_journals_source_id_system_reference_check
  CHECK (
    source_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  ) NOT VALID;

ALTER TABLE ledger_journals
  ADD CONSTRAINT ledger_journals_description_system_code_check
  CHECK (description IS NULL OR description ~ '^[A-Z][A-Z0-9_]{0,63}$') NOT VALID;

ALTER TABLE ledger_journals
  ADD CONSTRAINT ledger_journals_posting_rule_version_system_code_check
  CHECK (posting_rule_version ~ '^[A-Z][A-Z0-9_]{0,63}$') NOT VALID;

ALTER TABLE ledger_entry_lines
  ADD CONSTRAINT ledger_entry_lines_memo_system_code_check
  CHECK (memo IS NULL OR memo ~ '^[A-Z][A-Z0-9_]{0,63}$') NOT VALID;