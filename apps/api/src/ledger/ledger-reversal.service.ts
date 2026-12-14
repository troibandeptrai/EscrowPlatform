import { Injectable } from "@nestjs/common";
import { asc, eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { DatabaseService } from "../database/database.service";
import { ledgerEntryLines, ledgerJournals } from "../database/schema";
import { LedgerDomainError, type LedgerPostingCommand } from "./ledger.policy";
import { LedgerPostingService, type LedgerPostResult } from "./ledger-posting.service";

export interface FullReversalCommand {
  originalJournalId: string;
  sourceType: string;
  sourceId: string;
  postingCode: string;
  reasonCode: string;
  effectiveAt: Date;
}

function isFullReversalUniqueViolation(error: unknown): boolean {
  const visited = new Set<object>();
  let current: unknown = error;

  while (
    typeof current === "object"
    && current !== null
    && !visited.has(current)
  ) {
    visited.add(current);

    if (
      "code" in current
      && current.code === "23505"
      && "constraint" in current
      && current.constraint === "ledger_journals_one_full_reversal_idx"
    ) {
      return true;
    }

    current = "cause" in current ? current.cause : undefined;
  }

  return false;
}

@Injectable()
export class LedgerReversalService {
  constructor(
    private readonly database: DatabaseService,
    private readonly posting: LedgerPostingService,
  ) {}

  async reverseFull(command: FullReversalCommand): Promise<LedgerPostResult> {
    if (!(command.effectiveAt instanceof Date) || !Number.isFinite(command.effectiveAt.getTime())) {
      throw new LedgerDomainError("LEDGER_SOURCE_INVALID", "A valid explicit effectiveAt is required for an idempotent reversal.");
    }
    const [original] = await this.database.db.select().from(ledgerJournals)
      .where(eq(ledgerJournals.id, command.originalJournalId)).limit(1);
    if (!original) {
      throw new LedgerDomainError("LEDGER_JOURNAL_NOT_FOUND", "Original ledger journal was not found.");
    }
    if (original.journalKind === "REVERSAL") {
      throw new LedgerDomainError("LEDGER_REVERSAL_NOT_ALLOWED", "A reversal journal cannot itself be reversed in FE-4D v1.");
    }

    const originalLines = await this.database.db.select().from(ledgerEntryLines)
      .where(eq(ledgerEntryLines.journalId, original.id))
      .orderBy(asc(ledgerEntryLines.lineNumber));
    if (originalLines.length < 2) {
      throw new LedgerDomainError("LEDGER_REVERSAL_NOT_ALLOWED", "Original journal lines are incomplete.");
    }

    const sourceFingerprint = createHash("sha256").update(JSON.stringify({
      originalJournalId: original.id,
      originalPostingFingerprint: original.postingFingerprint,
      reversalSourceType: command.sourceType,
      reversalSourceId: command.sourceId,
      reasonCode: command.reasonCode,
      effectiveAt: command.effectiveAt.toISOString(),
    }), "utf8").digest("hex");

    const [existingReversal] = await this.database.db.select().from(ledgerJournals)
      .where(eq(ledgerJournals.reversalOfJournalId, original.id)).limit(1);
    if (existingReversal) {
      const sameSourceIdentity = existingReversal.sourceType === command.sourceType
        && existingReversal.sourceId === command.sourceId
        && existingReversal.postingCode === command.postingCode;
      if (sameSourceIdentity && existingReversal.sourceFingerprint !== sourceFingerprint) {
        throw new LedgerDomainError(
          "LEDGER_SOURCE_IDEMPOTENCY_CONFLICT",
          "The reversal source identity was reused with different effective time or reason metadata.",
        );
      }
      if (sameSourceIdentity && existingReversal.sourceFingerprint === sourceFingerprint) {
        return {
          journalId: existingReversal.id,
          created: false,
          postingFingerprint: existingReversal.postingFingerprint,
        };
      }
      throw new LedgerDomainError(
        "LEDGER_REVERSAL_NOT_ALLOWED",
        "The original journal already has a full reversal under a different source identity.",
      );
    }

    const reversal: LedgerPostingCommand = {
      journalKind: "REVERSAL",
      currency: original.currency as "VND",
      totalAmount: original.totalAmount,
      sourceType: command.sourceType,
      sourceId: command.sourceId,
      postingCode: command.postingCode,
      sourceFingerprint,
      postingRuleVersion: "LEDGER_REVERSAL_V1",
      description: "FULL_REVERSAL",
      effectiveAt: command.effectiveAt,
      reversalOfJournalId: original.id,
      reasonCode: command.reasonCode,
      lines: originalLines.map((line) => ({
        lineNumber: line.lineNumber,
        accountId: line.accountId,
        side: line.side === "DEBIT" ? "CREDIT" : "DEBIT",
        amount: line.amount,
        memo: "REVERSAL_LINE",
      })),
    };

    try {
      // An inactive account may still be needed to reverse its historical entry.
      return await this.posting.post(reversal, { allowInactiveAccounts: true });
    } catch (error) {
      // Two distinct requests may race for the unique full-reversal slot.
      // Convert the database uniqueness result into a stable domain outcome.
      if (!isFullReversalUniqueViolation(error)) throw error;
      const [racedReversal] = await this.database.db.select().from(ledgerJournals)
        .where(eq(ledgerJournals.reversalOfJournalId, original.id)).limit(1);
      if (racedReversal) {
        const sameSourceIdentity = racedReversal.sourceType === command.sourceType
          && racedReversal.sourceId === command.sourceId
          && racedReversal.postingCode === command.postingCode;
        if (sameSourceIdentity && racedReversal.sourceFingerprint === sourceFingerprint) {
          return {
            journalId: racedReversal.id,
            created: false,
            postingFingerprint: racedReversal.postingFingerprint,
          };
        }
        if (sameSourceIdentity) {
          throw new LedgerDomainError(
            "LEDGER_SOURCE_IDEMPOTENCY_CONFLICT",
            "The reversal source identity was reused with different effective time or reason metadata.",
          );
        }
      }
      throw new LedgerDomainError(
        "LEDGER_REVERSAL_NOT_ALLOWED",
        "The original journal already has a full reversal under a different source identity.",
      );
    }
  }
}
