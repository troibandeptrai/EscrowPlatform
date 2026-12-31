import { createHash } from "node:crypto";

export type LedgerSide = "DEBIT" | "CREDIT";
export type LedgerJournalKind = "STANDARD" | "REVERSAL" | "ADJUSTMENT";

export interface LedgerLineInput {
  lineNumber: number;
  accountId: string;
  side: LedgerSide;
  amount: bigint;
  memo?: string | null;
}

export interface LedgerPostingCommand {
  journalKind: LedgerJournalKind;
  currency: "VND";
  totalAmount: bigint;
  sourceType: string;
  sourceId: string;
  postingCode: string;
  sourceFingerprint: string;
  postingRuleVersion: string;
  description?: string | null;
  effectiveAt: Date;
  reversalOfJournalId?: string | null;
  adjustmentOfJournalId?: string | null;
  reasonCode?: string | null;
  lines: readonly LedgerLineInput[];
}

export type LedgerErrorCode =
  | "LEDGER_AMOUNT_INVALID"
  | "LEDGER_CURRENCY_UNSUPPORTED"
  | "LEDGER_UNBALANCED_JOURNAL"
  | "LEDGER_SOURCE_INVALID"
  | "LEDGER_SOURCE_IDEMPOTENCY_CONFLICT"
  | "LEDGER_ACCOUNT_NOT_FOUND"
  | "LEDGER_ACCOUNT_INACTIVE"
  | "LEDGER_ACCOUNT_CURRENCY_MISMATCH"
  | "LEDGER_JOURNAL_NOT_FOUND"
  | "LEDGER_JOURNAL_IMMUTABLE"
  | "LEDGER_SOURCE_NOT_VERIFIED"
  | "LEDGER_FEE_SNAPSHOT_MISMATCH"
  | "LEDGER_POSTING_RULE_UNCONFIGURED"
  | "LEDGER_REVERSAL_NOT_ALLOWED"
  | "LEDGER_ADJUSTMENT_POLICY_UNCONFIGURED";

export class LedgerDomainError extends Error {
  constructor(
    public readonly code: LedgerErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "LedgerDomainError";
  }
}

const PG_BIGINT_MAX = 9_223_372_036_854_775_807n;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_ID_PATTERN = UUID_PATTERN;
const SYSTEM_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/;

export function assertLedgerAmount(value: bigint, field = "amount"): void {
  if (typeof value !== "bigint" || value <= 0n || value > PG_BIGINT_MAX) {
    throw new LedgerDomainError(
      "LEDGER_AMOUNT_INVALID",
      `Ledger ${field} must be a positive PostgreSQL BIGINT value.`,
    );
  }
}

export function assertBalancedJournal(input: {
  totalAmount: bigint;
  lines: readonly Pick<LedgerLineInput, "side" | "amount">[];
}): void {
  assertLedgerAmount(input.totalAmount, "totalAmount");
  if (input.lines.length < 2) {
    throw new LedgerDomainError(
      "LEDGER_UNBALANCED_JOURNAL",
      "A journal must contain at least two lines.",
    );
  }

  let debit = 0n;
  let credit = 0n;
  for (const line of input.lines) {
    assertLedgerAmount(line.amount, "line amount");
    if (line.side === "DEBIT") debit += line.amount;
    else if (line.side === "CREDIT") credit += line.amount;
    else {
      throw new LedgerDomainError(
        "LEDGER_UNBALANCED_JOURNAL",
        "Journal line side must be DEBIT or CREDIT.",
      );
    }
  }

  if (debit !== credit || debit !== input.totalAmount) {
    throw new LedgerDomainError(
      "LEDGER_UNBALANCED_JOURNAL",
      "Total Debit and Credit must both equal the journal total.",
    );
  }
}

export function assertLedgerPostingCommand(command: LedgerPostingCommand): void {
  if (command.currency !== "VND") {
    throw new LedgerDomainError(
      "LEDGER_CURRENCY_UNSUPPORTED",
      "Only VND is supported by the current Ledger contract.",
    );
  }
  if (
    !/^[A-Z][A-Z0-9_]{0,63}$/.test(command.sourceType)
    || !SOURCE_ID_PATTERN.test(command.sourceId)
    || !/^[A-Z][A-Z0-9._-]{0,63}$/.test(command.postingCode)
    || !SYSTEM_CODE_PATTERN.test(command.postingRuleVersion)
    || command.postingRuleVersion.length > 64
    || !SHA256_PATTERN.test(command.sourceFingerprint)
    || !(command.effectiveAt instanceof Date)
    || !Number.isFinite(command.effectiveAt.getTime())
  ) {
    throw new LedgerDomainError(
      "LEDGER_SOURCE_INVALID",
      "Ledger posting source or rule metadata is invalid.",
    );
  }
  if (command.description !== undefined && command.description !== null && !SYSTEM_CODE_PATTERN.test(command.description)) {
    throw new LedgerDomainError("LEDGER_SOURCE_INVALID", "Ledger description must be a system-generated code, not free-form text.");
  }
  if (command.journalKind === "STANDARD") {
    if (command.reversalOfJournalId || command.adjustmentOfJournalId || command.reasonCode) {
      throw new LedgerDomainError("LEDGER_SOURCE_INVALID", "Standard journals cannot carry reversal or adjustment references.");
    }
  } else {
    const reference = command.journalKind === "REVERSAL"
      ? command.reversalOfJournalId
      : command.adjustmentOfJournalId;
    if (!reference || !UUID_PATTERN.test(reference) || !command.reasonCode
      || !/^[A-Z][A-Z0-9_]{0,63}$/.test(command.reasonCode)) {
      throw new LedgerDomainError("LEDGER_SOURCE_INVALID", "Reversal/adjustment journal requires a valid source reference and reason code.");
    }
    if (command.journalKind === "REVERSAL" && command.adjustmentOfJournalId) {
      throw new LedgerDomainError("LEDGER_SOURCE_INVALID", "Reversal cannot reference an adjustment target.");
    }
    if (command.journalKind === "ADJUSTMENT" && command.reversalOfJournalId) {
      throw new LedgerDomainError("LEDGER_SOURCE_INVALID", "Adjustment cannot reference a reversal target.");
    }
  }

  const lineNumbers = new Set<number>();
  for (const line of command.lines) {
    if (!Number.isSafeInteger(line.lineNumber) || line.lineNumber < 1 || line.lineNumber > 10_000
      || lineNumbers.has(line.lineNumber) || !UUID_PATTERN.test(line.accountId)) {
      throw new LedgerDomainError("LEDGER_SOURCE_INVALID", "Ledger line identity is invalid.");
    }
    lineNumbers.add(line.lineNumber);
    if (line.memo !== undefined && line.memo !== null && !SYSTEM_CODE_PATTERN.test(line.memo)) {
      throw new LedgerDomainError("LEDGER_SOURCE_INVALID", "Ledger line memo must be a system-generated code, not free-form text.");
    }
  }
  assertBalancedJournal({ totalAmount: command.totalAmount, lines: command.lines });
}

export function computePostingFingerprint(command: LedgerPostingCommand): string {
  const canonical = {
    journalKind: command.journalKind,
    currency: command.currency,
    totalAmount: command.totalAmount.toString(),
    postingCode: command.postingCode,
    postingRuleVersion: command.postingRuleVersion,
    description: command.description ?? null,
    effectiveAt: command.effectiveAt.toISOString(),
    reversalOfJournalId: command.reversalOfJournalId ?? null,
    adjustmentOfJournalId: command.adjustmentOfJournalId ?? null,
    reasonCode: command.reasonCode ?? null,
    lines: [...command.lines]
      .sort((a, b) => a.lineNumber - b.lineNumber)
      .map((line) => ({
        lineNumber: line.lineNumber,
        accountId: line.accountId,
        side: line.side,
        amount: line.amount.toString(),
        memo: line.memo ?? null,
      })),
  };
  return createHash("sha256").update(JSON.stringify(canonical), "utf8").digest("hex");
}

export interface FeeMilestoneInput {
  feeQuoteExists: boolean;
  feeQuoteValid: boolean;
  feeComponentCollectionConfirmed: boolean;
  revenueRecognitionPolicyApproved: boolean;
  revenueRecognitionCriteriaMet: boolean;
}

export interface FeeMilestones {
  feeQuoted: boolean;
  feeAssessed: boolean;
  feeCollected: boolean;
  revenueRecognized: boolean;
}

/** Collection and revenue recognition are separate accounting events. */
export function classifyFeeMilestones(input: FeeMilestoneInput): FeeMilestones {
  return {
    feeQuoted: input.feeQuoteExists,
    feeAssessed: input.feeQuoteExists && input.feeQuoteValid,
    feeCollected: input.feeQuoteExists && input.feeQuoteValid && input.feeComponentCollectionConfirmed,
    revenueRecognized: input.feeQuoteExists && input.feeQuoteValid && input.revenueRecognitionPolicyApproved
      && input.revenueRecognitionCriteriaMet,
  };
}

export function assertLedgerPostingEnabled(
  environment: Record<string, string | undefined>,
): void {
  if (
    environment.NODE_ENV !== "test"
    || environment.NGUOITRUNGGIAN_ENABLE_LEDGER_TEST_POSTING !== "true"
  ) {
    throw new LedgerDomainError(
      "LEDGER_POSTING_RULE_UNCONFIGURED",
      "Ledger posting is disabled until an approved posting rule exists; only explicit test fixtures may enable it.",
    );
  }
}

export function assertManualAdjustmentPolicyEnabled(): never {
  throw new LedgerDomainError(
    "LEDGER_ADJUSTMENT_POLICY_UNCONFIGURED",
    "Manual ledger adjustment is disabled until its approval and authorization policy is approved.",
  );
}
