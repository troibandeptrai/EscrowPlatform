-- FE-4D: immutable double-entry internal ledger foundation.
-- Development/test/sandbox only. No production account mapping is seeded.
-- Amounts are integer VND. Journal and line records are append-only.

CREATE TABLE ledger_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(64) NOT NULL,
  name varchar(120) NOT NULL,
  account_class varchar(16) NOT NULL
    CHECK (account_class IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  normal_side varchar(8) NOT NULL
    CHECK (normal_side IN ('DEBIT', 'CREDIT')),
  currency varchar(3) NOT NULL DEFAULT 'VND'
    CHECK (currency = 'VND'),
  status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'INACTIVE')),
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_accounts_code_shape_check
    CHECK (code ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$'),
  CONSTRAINT ledger_accounts_name_check
    CHECK (length(trim(name)) BETWEEN 1 AND 120),
  CONSTRAINT ledger_accounts_currency_code_unique UNIQUE (currency, code)
);

CREATE INDEX ledger_accounts_status_class_idx
  ON ledger_accounts (status, account_class);

CREATE TABLE ledger_journals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_kind varchar(16) NOT NULL DEFAULT 'STANDARD'
    CHECK (journal_kind IN ('STANDARD', 'REVERSAL', 'ADJUSTMENT')),
  currency varchar(3) NOT NULL CHECK (currency = 'VND'),
  total_amount bigint NOT NULL CHECK (total_amount > 0),
  source_type varchar(64) NOT NULL
    CHECK (source_type ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  source_id varchar(128) NOT NULL
    CHECK (source_id ~ '^[A-Za-z0-9:_-]{1,128}$'),
  posting_code varchar(64) NOT NULL
    CHECK (posting_code ~ '^[A-Z][A-Z0-9._-]{0,63}$'),
  source_fingerprint varchar(64) NOT NULL
    CHECK (source_fingerprint ~ '^[0-9a-f]{64}$'),
  posting_fingerprint varchar(64) NOT NULL
    CHECK (posting_fingerprint ~ '^[0-9a-f]{64}$'),
  posting_rule_version varchar(64) NOT NULL
    CHECK (length(trim(posting_rule_version)) BETWEEN 1 AND 64),
  description varchar(240),
  effective_at timestamptz NOT NULL,
  posted_at timestamptz NOT NULL DEFAULT now(),
  created_txid bigint NOT NULL DEFAULT txid_current(),
  reversal_of_journal_id uuid,
  adjustment_of_journal_id uuid,
  reason_code varchar(64)
    CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_journals_source_identity_unique
    UNIQUE (source_type, source_id, posting_code),
  CONSTRAINT ledger_journals_reversal_fk
    FOREIGN KEY (reversal_of_journal_id)
    REFERENCES ledger_journals(id) ON DELETE RESTRICT,
  CONSTRAINT ledger_journals_adjustment_fk
    FOREIGN KEY (adjustment_of_journal_id)
    REFERENCES ledger_journals(id) ON DELETE RESTRICT,
  CONSTRAINT ledger_journals_kind_reference_check CHECK (
    (journal_kind = 'STANDARD'
      AND reversal_of_journal_id IS NULL
      AND adjustment_of_journal_id IS NULL
      AND reason_code IS NULL)
    OR
    (journal_kind = 'REVERSAL'
      AND reversal_of_journal_id IS NOT NULL
      AND adjustment_of_journal_id IS NULL
      AND reason_code IS NOT NULL)
    OR
    (journal_kind = 'ADJUSTMENT'
      AND reversal_of_journal_id IS NULL
      AND adjustment_of_journal_id IS NOT NULL
      AND reason_code IS NOT NULL)
  ),
  CONSTRAINT ledger_journals_not_self_reference_check
    CHECK (reversal_of_journal_id IS DISTINCT FROM id
       AND adjustment_of_journal_id IS DISTINCT FROM id)
);

CREATE UNIQUE INDEX ledger_journals_one_full_reversal_idx
  ON ledger_journals (reversal_of_journal_id)
  WHERE reversal_of_journal_id IS NOT NULL;

CREATE INDEX ledger_journals_effective_idx
  ON ledger_journals (effective_at, id);
CREATE INDEX ledger_journals_source_idx
  ON ledger_journals (source_type, source_id);
CREATE INDEX ledger_journals_kind_posted_idx
  ON ledger_journals (journal_kind, posted_at);

CREATE TABLE ledger_entry_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id uuid NOT NULL
    REFERENCES ledger_journals(id) ON DELETE RESTRICT,
  line_number integer NOT NULL CHECK (line_number > 0),
  account_id uuid NOT NULL
    REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
  side varchar(8) NOT NULL CHECK (side IN ('DEBIT', 'CREDIT')),
  amount bigint NOT NULL CHECK (amount > 0),
  memo varchar(240),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_entry_lines_journal_line_unique UNIQUE (journal_id, line_number)
);

CREATE INDEX ledger_entry_lines_account_created_idx
  ON ledger_entry_lines (account_id, created_at);
CREATE INDEX ledger_entry_lines_journal_idx
  ON ledger_entry_lines (journal_id, line_number);

CREATE OR REPLACE FUNCTION nguoitrunggian_ledger_reject_truncate()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Ledger history cannot be truncated.' USING ERRCODE = '23514';
END;
$$;

-- Account identity and accounting semantics become immutable after first use.
CREATE OR REPLACE FUNCTION nguoitrunggian_ledger_guard_account_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Ledger accounts cannot be deleted; deactivate the account instead.'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (SELECT 1 FROM ledger_entry_lines WHERE account_id = OLD.id)
     AND ROW(NEW.code, NEW.name, NEW.account_class, NEW.normal_side, NEW.currency, NEW.is_system)
         IS DISTINCT FROM
         ROW(OLD.code, OLD.name, OLD.account_class, OLD.normal_side, OLD.currency, OLD.is_system) THEN
    RAISE EXCEPTION 'Ledger account identity is immutable after first use.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_accounts_mutation_guard
BEFORE UPDATE OR DELETE ON ledger_accounts
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_ledger_guard_account_mutation();

CREATE TRIGGER ledger_accounts_truncate_guard
BEFORE TRUNCATE ON ledger_accounts
FOR EACH STATEMENT EXECUTE FUNCTION nguoitrunggian_ledger_reject_truncate();

-- A line must reference an existing account with the same currency.
-- Inactive accounts may still be used by a controlled reversal of historical entries.
CREATE OR REPLACE FUNCTION nguoitrunggian_ledger_validate_line_account()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_journal_currency varchar(3);
  v_journal_created_txid bigint;
  v_journal_kind varchar(16);
  v_account_currency varchar(3);
  v_account_status varchar(16);
BEGIN
  SELECT created_txid, currency, journal_kind
    INTO v_journal_created_txid, v_journal_currency, v_journal_kind
  FROM ledger_journals WHERE id = NEW.journal_id FOR SHARE;
  SELECT currency, status
    INTO v_account_currency, v_account_status
  FROM ledger_accounts WHERE id = NEW.account_id FOR SHARE;

  IF v_journal_currency IS NULL OR v_account_currency IS NULL OR v_journal_created_txid IS NULL THEN
    RAISE EXCEPTION 'Ledger journal or account does not exist.' USING ERRCODE = '23503';
  END IF;
  IF v_journal_created_txid IS DISTINCT FROM txid_current() THEN
    RAISE EXCEPTION 'Journal lines must be inserted in the same transaction that creates the journal.'
      USING ERRCODE = '23514';
  END IF;
  IF v_journal_currency <> v_account_currency THEN
    RAISE EXCEPTION 'Ledger line account currency does not match journal currency.'
      USING ERRCODE = '23514';
  END IF;
  IF v_account_status <> 'ACTIVE' AND v_journal_kind <> 'REVERSAL' THEN
    RAISE EXCEPTION 'Inactive ledger accounts cannot receive new non-reversal entries.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_entry_lines_account_currency_guard
BEFORE INSERT ON ledger_entry_lines
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_ledger_validate_line_account();

-- Journal references are validated before posting. Reversals must exactly reverse
-- a non-reversal journal and must preserve amount/currency.
CREATE OR REPLACE FUNCTION nguoitrunggian_ledger_validate_journal_reference()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_original_kind varchar(16);
  v_original_currency varchar(3);
  v_original_amount bigint;
BEGIN
  IF NEW.journal_kind = 'REVERSAL' THEN
    SELECT journal_kind, currency, total_amount
      INTO v_original_kind, v_original_currency, v_original_amount
    FROM ledger_journals
    WHERE id = NEW.reversal_of_journal_id;

    IF NOT FOUND OR v_original_kind = 'REVERSAL'
       OR v_original_currency <> NEW.currency
       OR v_original_amount <> NEW.total_amount THEN
      RAISE EXCEPTION 'Reversal must reference a non-reversal journal with matching currency and amount.'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_journals_reference_guard
BEFORE INSERT ON ledger_journals
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_ledger_validate_journal_reference();

-- The canonical database invariant is checked at COMMIT, after all lines are inserted.
CREATE OR REPLACE FUNCTION nguoitrunggian_ledger_assert_journal_balanced(p_journal_id uuid)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_total bigint;
  v_line_count bigint;
  v_debit numeric;
  v_credit numeric;
  v_kind varchar(16);
  v_original_id uuid;
  v_original_count bigint;
  v_matching_count bigint;
BEGIN
  SELECT total_amount, journal_kind, reversal_of_journal_id
    INTO v_total, v_kind, v_original_id
  FROM ledger_journals WHERE id = p_journal_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT count(*),
         COALESCE(sum(amount) FILTER (WHERE side = 'DEBIT'), 0),
         COALESCE(sum(amount) FILTER (WHERE side = 'CREDIT'), 0)
    INTO v_line_count, v_debit, v_credit
  FROM ledger_entry_lines
  WHERE journal_id = p_journal_id;

  IF v_line_count < 2 OR v_debit <> v_credit OR v_debit <> v_total THEN
    RAISE EXCEPTION 'Ledger journal must have at least two lines and equal debit, credit, and header total.'
      USING ERRCODE = '23514', CONSTRAINT = 'ledger_journals_balanced_deferred';
  END IF;

  IF v_kind = 'REVERSAL' THEN
    SELECT count(*) INTO v_original_count
    FROM ledger_entry_lines WHERE journal_id = v_original_id;

    SELECT count(*) INTO v_matching_count
    FROM ledger_entry_lines r
    JOIN ledger_entry_lines o
      ON o.journal_id = v_original_id
     AND o.line_number = r.line_number
     AND o.account_id = r.account_id
     AND o.amount = r.amount
     AND o.side = CASE WHEN r.side = 'DEBIT' THEN 'CREDIT' ELSE 'DEBIT' END
    WHERE r.journal_id = p_journal_id;

    IF v_original_count < 2 OR v_matching_count <> v_original_count
       OR v_line_count <> v_original_count THEN
      RAISE EXCEPTION 'Reversal journal lines must exactly invert the original journal.'
        USING ERRCODE = '23514', CONSTRAINT = 'ledger_reversal_lines_match_original';
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION nguoitrunggian_ledger_deferred_balance_check()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_journal_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'ledger_journals' THEN
    v_journal_id := NEW.id;
  ELSE
    v_journal_id := NEW.journal_id;
  END IF;
  PERFORM nguoitrunggian_ledger_assert_journal_balanced(v_journal_id);
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER ledger_journals_balance_deferred
AFTER INSERT ON ledger_journals
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_ledger_deferred_balance_check();

CREATE CONSTRAINT TRIGGER ledger_entry_lines_balance_deferred
AFTER INSERT ON ledger_entry_lines
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_ledger_deferred_balance_check();

-- Posted journals and lines are append-only. Corrections are new journals.
CREATE OR REPLACE FUNCTION nguoitrunggian_ledger_reject_posted_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Posted ledger journals and lines are immutable; use reversal or adjustment.'
    USING ERRCODE = '23514';
  RETURN NULL;
END;
$$;

CREATE TRIGGER ledger_journals_immutable_guard
BEFORE UPDATE OR DELETE ON ledger_journals
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_ledger_reject_posted_mutation();

CREATE TRIGGER ledger_entry_lines_immutable_guard
BEFORE UPDATE OR DELETE ON ledger_entry_lines
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_ledger_reject_posted_mutation();

CREATE TRIGGER ledger_journals_truncate_guard
BEFORE TRUNCATE ON ledger_journals
FOR EACH STATEMENT EXECUTE FUNCTION nguoitrunggian_ledger_reject_truncate();

CREATE TRIGGER ledger_entry_lines_truncate_guard
BEFORE TRUNCATE ON ledger_entry_lines
FOR EACH STATEMENT EXECUTE FUNCTION nguoitrunggian_ledger_reject_truncate();

-- A fee quote is a snapshot, not a mutable configuration row.
CREATE OR REPLACE FUNCTION nguoitrunggian_reject_fee_quote_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Fee quotes are immutable snapshots; create a new quote instead.'
    USING ERRCODE = '23514';
  RETURN NULL;
END;
$$;

CREATE TRIGGER fee_quotes_immutable_guard
BEFORE UPDATE OR DELETE ON fee_quotes
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_reject_fee_quote_mutation();

CREATE TRIGGER fee_quotes_truncate_guard
BEFORE TRUNCATE ON fee_quotes
FOR EACH STATEMENT EXECUTE FUNCTION nguoitrunggian_ledger_reject_truncate();

-- Payment Intent state may evolve, but the quoted commercial snapshot must not.
CREATE OR REPLACE FUNCTION nguoitrunggian_protect_payment_intent_snapshot()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF ROW(
    NEW.room_id,
    NEW.buyer_participant_id,
    NEW.fee_quote_id,
    NEW.terms_fingerprint,
    NEW.transaction_amount,
    NEW.fee_amount,
    NEW.total_amount,
    NEW.currency,
    NEW.idempotency_key_hash,
    NEW.request_hash,
    NEW.expires_at,
    NEW.provider
  ) IS DISTINCT FROM ROW(
    OLD.room_id,
    OLD.buyer_participant_id,
    OLD.fee_quote_id,
    OLD.terms_fingerprint,
    OLD.transaction_amount,
    OLD.fee_amount,
    OLD.total_amount,
    OLD.currency,
    OLD.idempotency_key_hash,
    OLD.request_hash,
    OLD.expires_at,
    OLD.provider
  ) THEN
    RAISE EXCEPTION 'Payment Intent commercial snapshot is immutable.'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_reference IS NOT NULL
     AND NEW.provider_reference IS DISTINCT FROM OLD.provider_reference THEN
    RAISE EXCEPTION 'Payment Intent provider reference cannot be replaced.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_intents_snapshot_immutable_guard
BEFORE UPDATE ON payment_intents
FOR EACH ROW EXECUTE FUNCTION nguoitrunggian_protect_payment_intent_snapshot();
