import { ConflictException, Injectable } from "@nestjs/common";
import { and, asc, eq, inArray } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import { assertDisposableDatabaseTarget } from "../database/disposable-database.policy";
import { ledgerAccounts, ledgerEntryLines, ledgerJournals } from "../database/schema";
import {
  assertLedgerPostingCommand,
  assertLedgerPostingEnabled,
  computePostingFingerprint,
  LedgerDomainError,
  type LedgerPostingCommand,
} from "./ledger.policy";

export interface LedgerPostResult {
  journalId: string;
  created: boolean;
  postingFingerprint: string;
}

@Injectable()
export class LedgerPostingService {
  constructor(private readonly database: DatabaseService) {}

  async post(
    command: LedgerPostingCommand,
    options: { allowInactiveAccounts?: boolean } = {},
  ): Promise<LedgerPostResult> {
    assertLedgerPostingEnabled(process.env);
    const expectedDatabaseName = assertDisposableDatabaseTarget({
      nodeEnvironment: process.env.NODE_ENV,
      confirmation: process.env.NGUOITRUNGGIAN_CONFIRM_LEDGER_TEST_DATABASE,
      connectionString: process.env.DATABASE_URL,
      expectedDatabaseName: process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME,
    });
    assertLedgerPostingCommand(command);
    if (command.journalKind === "ADJUSTMENT") {
      throw new LedgerDomainError(
        "LEDGER_ADJUSTMENT_POLICY_UNCONFIGURED",
        "Adjustment posting remains disabled until its approval and authorization policy is approved.",
      );
    }
    if (options.allowInactiveAccounts && command.journalKind !== "REVERSAL") {
      throw new LedgerDomainError("LEDGER_SOURCE_INVALID", "Inactive accounts may only be used for a full reversal.");
    }
    const postingFingerprint = computePostingFingerprint(command);
    const sourceIdentity = {
      sourceType: command.sourceType,
      sourceId: command.sourceId,
      postingCode: command.postingCode,
    };

    return this.database.withLedgerTestTransaction(expectedDatabaseName, async (tx) => {
      const [existing] = await tx.select().from(ledgerJournals).where(and(
        eq(ledgerJournals.sourceType, sourceIdentity.sourceType),
        eq(ledgerJournals.sourceId, sourceIdentity.sourceId),
        eq(ledgerJournals.postingCode, sourceIdentity.postingCode),
      )).limit(1);

      if (existing) {
        return this.assertExistingMatches(existing, command, postingFingerprint);
      }

      const accountIds = [...new Set(command.lines.map((line) => line.accountId))];
      const accounts = await tx.select({
        id: ledgerAccounts.id,
        currency: ledgerAccounts.currency,
        status: ledgerAccounts.status,
      }).from(ledgerAccounts)
        .where(inArray(ledgerAccounts.id, accountIds))
        .orderBy(asc(ledgerAccounts.id))
        .for("share");
      const accountsById = new Map(accounts.map((account) => [account.id, account]));

      for (const accountId of accountIds) {
        const account = accountsById.get(accountId);
        if (!account) {
          throw new LedgerDomainError("LEDGER_ACCOUNT_NOT_FOUND", "A journal references an unknown ledger account.");
        }
        if (account.currency !== command.currency) {
          throw new LedgerDomainError("LEDGER_ACCOUNT_CURRENCY_MISMATCH", "A journal account uses a different currency.");
        }
        if (account.status !== "ACTIVE" && !options.allowInactiveAccounts) {
          throw new LedgerDomainError("LEDGER_ACCOUNT_INACTIVE", "A new standard journal cannot use an inactive account.");
        }
      }

      const [inserted] = await tx.insert(ledgerJournals).values({
        journalKind: command.journalKind,
        currency: command.currency,
        totalAmount: command.totalAmount,
        sourceType: command.sourceType,
        sourceId: command.sourceId,
        postingCode: command.postingCode,
        sourceFingerprint: command.sourceFingerprint,
        postingFingerprint,
        postingRuleVersion: command.postingRuleVersion,
        description: command.description ?? null,
        effectiveAt: command.effectiveAt,
        reversalOfJournalId: command.reversalOfJournalId ?? null,
        adjustmentOfJournalId: command.adjustmentOfJournalId ?? null,
        reasonCode: command.reasonCode ?? null,
      }).onConflictDoNothing({
        target: [ledgerJournals.sourceType, ledgerJournals.sourceId, ledgerJournals.postingCode],
      }).returning({ id: ledgerJournals.id });

      if (!inserted) {
        const [concurrent] = await tx.select().from(ledgerJournals).where(and(
          eq(ledgerJournals.sourceType, sourceIdentity.sourceType),
          eq(ledgerJournals.sourceId, sourceIdentity.sourceId),
          eq(ledgerJournals.postingCode, sourceIdentity.postingCode),
        )).limit(1);
        if (!concurrent) throw new ConflictException("Ledger posting conflicted but the existing journal could not be loaded.");
        return this.assertExistingMatches(concurrent, command, postingFingerprint);
      }

      await tx.insert(ledgerEntryLines).values(command.lines.map((line) => ({
        journalId: inserted.id,
        lineNumber: line.lineNumber,
        accountId: line.accountId,
        side: line.side,
        amount: line.amount,
        memo: line.memo ?? null,
      })));

      return { journalId: inserted.id, created: true, postingFingerprint };
    });
  }

  private assertExistingMatches(
    existing: typeof ledgerJournals.$inferSelect,
    command: LedgerPostingCommand,
    postingFingerprint: string,
  ): LedgerPostResult {
    if (
      existing.sourceFingerprint !== command.sourceFingerprint
      || existing.postingFingerprint !== postingFingerprint
      || existing.totalAmount !== command.totalAmount
      || existing.currency !== command.currency
      || existing.journalKind !== command.journalKind
    ) {
      throw new LedgerDomainError(
        "LEDGER_SOURCE_IDEMPOTENCY_CONFLICT",
        "The source identity already exists with a different verified source or posting fingerprint.",
      );
    }
    return { journalId: existing.id, created: false, postingFingerprint };
  }
}
