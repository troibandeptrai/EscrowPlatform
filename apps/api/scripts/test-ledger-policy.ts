import assert from "node:assert/strict";
import {
  assertBalancedJournal,
  assertLedgerAmount,
  assertLedgerPostingEnabled,
  assertLedgerPostingCommand,
  assertManualAdjustmentPolicyEnabled,
  classifyFeeMilestones,
  computePostingFingerprint,
  LedgerDomainError,
} from "../src/ledger/ledger.policy";
import { assertDisposableDatabaseTarget, assertExpectedPostgresBackend, isLoopbackPostgresAddress, isLoopbackPostgresHost } from "../src/database/disposable-database.policy";

const accountA = "11111111-1111-4111-8111-111111111111";
const accountB = "22222222-2222-4222-8222-222222222222";

assertLedgerAmount(1n);
assertLedgerPostingEnabled({ NODE_ENV: "test", NGUOITRUNGGIAN_ENABLE_LEDGER_TEST_POSTING: "true" });
assert.throws(() => assertLedgerPostingEnabled({ NODE_ENV: "development", NGUOITRUNGGIAN_ENABLE_LEDGER_TEST_POSTING: "true" }),
  (error: unknown) => error instanceof LedgerDomainError && error.code === "LEDGER_POSTING_RULE_UNCONFIGURED");
assert.throws(() => assertLedgerAmount(0n), LedgerDomainError);
assert.throws(() => assertLedgerAmount(-1n), LedgerDomainError);

assertBalancedJournal({
  totalAmount: 125_000n,
  lines: [
    { side: "DEBIT", amount: 125_000n },
    { side: "CREDIT", amount: 125_000n },
  ],
});
assert.throws(() => assertBalancedJournal({
  totalAmount: 125_000n,
  lines: [
    { side: "DEBIT", amount: 125_000n },
    { side: "CREDIT", amount: 124_999n },
  ],
}), /Total Debit and Credit/);
assert.throws(() => assertBalancedJournal({
  totalAmount: 125_000n,
  lines: [{ side: "DEBIT", amount: 125_000n }],
}), /at least two lines/);

const baseCommand = {
  journalKind: "STANDARD" as const,
  currency: "VND" as const,
  totalAmount: 125_000n,
  sourceType: "TEST_SOURCE",
  sourceId: "33333333-3333-4333-8333-333333333333",
  postingCode: "TEST_POSTING",
  sourceFingerprint: "a".repeat(64),
  description: "TEST_POSTING",
  postingRuleVersion: "TEST_RULE_V1",
  effectiveAt: new Date("2026-12-14T00:00:00.000Z"),
  lines: [
    { lineNumber: 1, accountId: accountA, side: "DEBIT" as const, amount: 125_000n },
    { lineNumber: 2, accountId: accountB, side: "CREDIT" as const, amount: 125_000n },
  ],
};
assertLedgerPostingCommand(baseCommand);
assert.throws(
  () => assertLedgerPostingCommand({ ...baseCommand, sourceId: "090123456789" }),
  (error: unknown) => error instanceof LedgerDomainError && error.code === "LEDGER_SOURCE_INVALID",
);
assert.throws(
  () => assertLedgerPostingCommand({ ...baseCommand, sourceId: "buyer@example.com" }),
  (error: unknown) => error instanceof LedgerDomainError && error.code === "LEDGER_SOURCE_INVALID",
);
assert.throws(
  () => assertLedgerPostingCommand({ ...baseCommand, postingRuleVersion: "buyer@example.com" }),
  (error: unknown) => error instanceof LedgerDomainError && error.code === "LEDGER_SOURCE_INVALID",
);
assert.throws(
  () => assertLedgerPostingCommand({ ...baseCommand, description: "Buyer Name" }),
  (error: unknown) => error instanceof LedgerDomainError && error.code === "LEDGER_SOURCE_INVALID",
);
assert.throws(
  () => assertLedgerPostingCommand({
    ...baseCommand,
    lines: baseCommand.lines.map((line, index) => ({ ...line, memo: index === 0 ? "0901234567" : null })),
  }),
  (error: unknown) => error instanceof LedgerDomainError && error.code === "LEDGER_SOURCE_INVALID",
);

assert.throws(() => assertDisposableDatabaseTarget({
  nodeEnvironment: "production",
  confirmation: "true",
  connectionString: "postgres://localhost/test_db",
  expectedDatabaseName: "test_db",
}));
assert.throws(() => assertDisposableDatabaseTarget({
  nodeEnvironment: "test",
  confirmation: "true",
  connectionString: "postgres://example.invalid/test_db",
  expectedDatabaseName: "test_db",
}));
assert.throws(() => assertDisposableDatabaseTarget({
  nodeEnvironment: "test",
  confirmation: "true",
  connectionString: "postgres://localhost/test_db?host=remote.example",
  expectedDatabaseName: "test_db",
}), /override/i);
assert.throws(() => assertDisposableDatabaseTarget({
  nodeEnvironment: "test",
  confirmation: "true",
  connectionString: "postgres://localhost/test_db?hostaddr=203.0.113.10",
  expectedDatabaseName: "test_db",
}), /override/i);
assert.throws(() => assertDisposableDatabaseTarget({
  nodeEnvironment: "test",
  confirmation: "true",
  connectionString: "postgres://localhost/test_db?service=remote",
  expectedDatabaseName: "test_db",
}), /override/i);
assert.throws(() => assertDisposableDatabaseTarget({
  nodeEnvironment: "test",
  confirmation: "true",
  connectionString: "postgres://localhost/test_db?Host=remote.example",
  expectedDatabaseName: "test_db",
}), /override/i);
assert.equal(isLoopbackPostgresHost("localhost"), true);
assert.equal(isLoopbackPostgresHost("127.0.0.1"), true);
assert.equal(isLoopbackPostgresHost("::1"), true);
assert.equal(isLoopbackPostgresHost("remote.example"), false);
assert.equal(isLoopbackPostgresHost("127.999.0.1"), false);
assert.equal(isLoopbackPostgresAddress("127.0.0.1"), true);
assert.equal(isLoopbackPostgresAddress("127.255.255.254"), true);
assert.equal(isLoopbackPostgresAddress("::1"), true);
assert.equal(isLoopbackPostgresAddress("localhost"), false);
assert.equal(isLoopbackPostgresAddress("203.0.113.10"), false);
assert.equal(isLoopbackPostgresAddress(null), false);
assert.doesNotThrow(() => assertExpectedPostgresBackend({
  serverAddress: "172.21.0.2",
  serverPort: 5432,
  expectedAddress: "172.21.0.2",
  expectedPort: "5432",
}));
assert.throws(() => assertExpectedPostgresBackend({
  serverAddress: "172.21.0.3",
  serverPort: 5432,
  expectedAddress: "172.21.0.2",
  expectedPort: "5432",
}), /pinned test server identity/i);
assert.throws(() => assertExpectedPostgresBackend({
  serverAddress: "172.21.0.2",
  serverPort: 5433,
  expectedAddress: "172.21.0.2",
  expectedPort: "5432",
}), /pinned test server identity/i);
assert.throws(() => assertExpectedPostgresBackend({
  serverAddress: "172.21.0.2",
  serverPort: 5432,
}), /expected PostgreSQL backend/i);
assert.throws(() => assertDisposableDatabaseTarget({
  nodeEnvironment: "test",
  confirmation: "true",
  connectionString: "postgres://localhost/production_db",
  expectedDatabaseName: "test_db",
}));
assert.equal(assertDisposableDatabaseTarget({
  nodeEnvironment: "test",
  confirmation: "true",
  connectionString: "postgres://localhost/escrow_platform_ledger_test",
  expectedDatabaseName: "escrow_platform_ledger_test",
}), "escrow_platform_ledger_test");

const fingerprint = computePostingFingerprint(baseCommand);
assert.match(fingerprint, /^[0-9a-f]{64}$/);
assert.equal(fingerprint, computePostingFingerprint({ ...baseCommand, lines: [...baseCommand.lines].reverse() }));
assert.notEqual(fingerprint, computePostingFingerprint({
  ...baseCommand,
  lines: [
    baseCommand.lines[0],
    { ...baseCommand.lines[1], amount: 125_001n },
  ],
}));

const quotedOnly = classifyFeeMilestones({
  feeQuoteExists: true,
  feeQuoteValid: true,
  feeComponentCollectionConfirmed: false,
  revenueRecognitionPolicyApproved: false,
  revenueRecognitionCriteriaMet: false,
});
assert.deepEqual(quotedOnly, {
  feeQuoted: true,
  feeAssessed: true,
  feeCollected: false,
  revenueRecognized: false,
});

const collectedNotRevenue = classifyFeeMilestones({
  feeQuoteExists: true,
  feeQuoteValid: true,
  feeComponentCollectionConfirmed: true,
  revenueRecognitionPolicyApproved: false,
  revenueRecognitionCriteriaMet: false,
});
assert.equal(collectedNotRevenue.feeCollected, true);
assert.equal(collectedNotRevenue.revenueRecognized, false);
const collectionWithoutValidQuote = classifyFeeMilestones({
  feeQuoteExists: true,
  feeQuoteValid: false,
  feeComponentCollectionConfirmed: true,
  revenueRecognitionPolicyApproved: true,
  revenueRecognitionCriteriaMet: true,
});
assert.equal(collectionWithoutValidQuote.feeCollected, false);
assert.equal(collectionWithoutValidQuote.revenueRecognized, false);
const collectionWithoutQuote = classifyFeeMilestones({
  feeQuoteExists: false,
  feeQuoteValid: false,
  feeComponentCollectionConfirmed: true,
  revenueRecognitionPolicyApproved: true,
  revenueRecognitionCriteriaMet: true,
});
assert.equal(collectionWithoutQuote.feeCollected, false);
assert.equal(collectionWithoutQuote.revenueRecognized, false);

assert.throws(assertManualAdjustmentPolicyEnabled, (error: unknown) =>
  error instanceof LedgerDomainError && error.code === "LEDGER_ADJUSTMENT_POLICY_UNCONFIGURED");

process.stdout.write("FE-4D ledger policy tests: PASS\n");
