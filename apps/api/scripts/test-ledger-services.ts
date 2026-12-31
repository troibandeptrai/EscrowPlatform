import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { eq } from "drizzle-orm";
import { DatabaseService } from "../src/database/database.service";
import {
  ledgerAccounts,
  ledgerEntryLines,
  ledgerJournals,
} from "../src/database/schema";
import { LedgerDomainError } from "../src/ledger/ledger.policy";
import { LedgerPostingService } from "../src/ledger/ledger-posting.service";
import { LedgerReversalService } from "../src/ledger/ledger-reversal.service";
import { PaymentLedgerBridge } from "../src/ledger/payment-ledger.bridge";

function configureDisposableDatabase(): string {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Ledger service tests are disabled in production.");
  }
  if (process.env.NGUOITRUNGGIAN_CONFIRM_LEDGER_TEST_DATABASE !== "true") {
    throw new Error("Disposable Ledger test database confirmation is required.");
  }

  const connectionString = process.env.NGUOITRUNGGIAN_LEDGER_TEST_DATABASE_URL;
  const expectedDatabase = process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME;
  if (!connectionString || !expectedDatabase) {
    throw new Error("Ledger test database URL and exact database name are required.");
  }

  const expectedServerAddress = process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_SERVER_ADDRESS;
  const expectedServerPort = Number(process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_SERVER_PORT);
  if (!expectedServerAddress || !Number.isInteger(expectedServerPort) || expectedServerPort < 1 || expectedServerPort > 65535) {
    throw new Error("Exact disposable PostgreSQL backend address and port are required.");
  }

  const url = new URL(connectionString);
  if (!/^(localhost|127\.0\.0\.1|\[::1\]|::1)$/i.test(url.hostname)) {
    throw new Error("Ledger service tests require a loopback PostgreSQL host.");
  }
  const actualDatabase = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (actualDatabase !== expectedDatabase || !/(^|_)test(_|$)/i.test(actualDatabase)) {
    throw new Error("Ledger service test database does not match the expected disposable database.");
  }

  process.env.DATABASE_URL = connectionString;
  process.env.NODE_ENV = "test";
  process.env.NGUOITRUNGGIAN_ENABLE_LEDGER_TEST_POSTING = "true";
  return connectionString;
}

function isLedgerError(error: unknown, code: string): boolean {
  return error instanceof LedgerDomainError && error.code === code;
}

async function seedDetectedPayment(pool: Pool, suffix: string): Promise<{
  paymentIntentId: string;
  providerEventId: string;
  feeQuoteId: string;
  auditActorPrincipalId: string;
}> {
  const buyerPrincipal = (await pool.query<{ id: string }>(
    "INSERT INTO principals (access_level) VALUES ('USER') RETURNING id",
  )).rows[0]?.id;
  const sellerPrincipal = (await pool.query<{ id: string }>(
    "INSERT INTO principals (access_level) VALUES ('USER') RETURNING id",
  )).rows[0]?.id;
  assert.ok(buyerPrincipal && sellerPrincipal);

  const roomId = (await pool.query<{ id: string }>(`
    INSERT INTO rooms (code, creator_principal_id, status, amount, terms, setup_expires_at)
    VALUES ($1, $2, 'WAITING_FOR_PAYMENT', 10000, '{"title":"ledger integration fixture"}'::jsonb, now() + interval '1 hour')
    RETURNING id
  `, [`LP-${suffix.slice(0, 5)}`, buyerPrincipal])).rows[0]?.id;
  assert.ok(roomId);

  const buyerParticipant = (await pool.query<{ id: string }>(`
    INSERT INTO room_participants (
      room_id, principal_id, role, display_name, phone_number, terms_accepted_at
    ) VALUES ($1, $2, 'BUYER', 'Test Buyer', '+84000000001', now())
    RETURNING id
  `, [roomId, buyerPrincipal])).rows[0]?.id;
  const sellerParticipant = (await pool.query<{ id: string }>(`
    INSERT INTO room_participants (
      room_id, principal_id, role, display_name, phone_number, terms_accepted_at
    ) VALUES ($1, $2, 'SELLER', 'Test Seller', '+84000000002', now())
    RETURNING id
  `, [roomId, sellerPrincipal])).rows[0]?.id;
  assert.ok(buyerParticipant && sellerParticipant);

  const termsFingerprint = createHash("sha256").update(`terms-${suffix}`).digest("hex");
  const feeQuoteId = (await pool.query<{ id: string }>(`
    INSERT INTO fee_quotes (
      room_id, buyer_participant_id, terms_fingerprint, transaction_amount,
      fee_amount, total_amount, currency, policy_version, expires_at
    ) VALUES ($1, $2, $3, 10000, 1000, 11000, 'VND', 'test-fixture-v1', now() + interval '10 minutes')
    RETURNING id
  `, [roomId, buyerParticipant, termsFingerprint])).rows[0]?.id;
  assert.ok(feeQuoteId);

  const providerReference = `ledger-bridge-${suffix}`;
  const paymentIntentId = (await pool.query<{ id: string }>(`
    INSERT INTO payment_intents (
      room_id, buyer_participant_id, fee_quote_id, terms_fingerprint,
      transaction_amount, fee_amount, total_amount, currency, provider,
      provider_reference, status, idempotency_key_hash, request_hash,
      expires_at, detected_at, confirmed_at
    ) VALUES (
      $1, $2, $3, $4, 10000, 1000, 11000, 'VND', 'mock', $5,
      'DETECTED', $6, $7, now() + interval '10 minutes',
      now() - interval '10 seconds', NULL
    ) RETURNING id
  `, [
    roomId,
    buyerParticipant,
    feeQuoteId,
    termsFingerprint,
    providerReference,
    createHash("sha256").update(`idem-${suffix}`).digest("hex"),
    createHash("sha256").update(`request-${suffix}`).digest("hex"),
  ])).rows[0]?.id;
  assert.ok(paymentIntentId);

  const providerEventId = `event-${suffix}`;
  await pool.query(`
    INSERT INTO payment_intent_events (
      payment_intent_id, room_id, actor_principal_id, event_type,
      from_status, to_status, metadata
    ) VALUES ($1, $2, NULL, 'PAYMENT_CONFIRMED', 'DETECTED', 'CONFIRMED', $3::jsonb)
  `, [paymentIntentId, roomId, JSON.stringify({ provider: "mock", providerEventId })]);

  const auditActorPrincipalId = (await pool.query<{ id: string }>(
    "INSERT INTO principals (access_level) VALUES ('USER') RETURNING id",
  )).rows[0]?.id;
  assert.ok(auditActorPrincipalId);

  await pool.query(`
    INSERT INTO payment_intent_events (
      payment_intent_id, room_id, actor_principal_id, event_type, to_status, metadata
    ) VALUES ($1, $2, $3, 'INTEGRATION_TEST_AUDIT_ACTOR', 'RECORDED', '{}'::jsonb)
  `, [paymentIntentId, roomId, auditActorPrincipalId]);

  await pool.query(`
    INSERT INTO payment_provider_event_inbox (
      provider, provider_event_id, event_type, provider_reference,
      amount, currency, occurred_at, payload_hash, signed_at,
      processing_status, received_at, processed_at
    ) VALUES (
      'mock', $1, 'PAYMENT_NOTIFICATION', $2, 11000, 'VND', now(), $3,
      now(), 'PROCESSED', now(), now()
    )
  `, [
    providerEventId,
    providerReference,
    createHash("sha256").update(`payload-${suffix}`).digest("hex"),
  ]);

  return { paymentIntentId, providerEventId, feeQuoteId, auditActorPrincipalId };
}

async function main(): Promise<void> {
  const connectionString = configureDisposableDatabase();
  const database = new DatabaseService();
  const pool = new Pool({ connectionString, max: 1 });

  try {
    const current = await pool.query<{
      name: string;
      server_address: string | null;
      server_port: number;
    }>(
      "SELECT current_database() AS name, host(inet_server_addr()) AS server_address, inet_server_port() AS server_port",
    );

    assert.equal(current.rows[0]?.name, process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME);
    assert.equal(
      current.rows[0]?.server_address,
      process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_SERVER_ADDRESS,
      "Ledger service tests connected to an unexpected PostgreSQL backend address.",
    );
    assert.equal(
      Number(current.rows[0]?.server_port),
      Number(process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_SERVER_PORT),
      "Ledger service tests connected to an unexpected PostgreSQL backend port.",
    );

    const posting = new LedgerPostingService(database);
    const reversal = new LedgerReversalService(database, posting);
    const suffix = `A${randomUUID().replace(/-/g, "").slice(0, 15).toUpperCase()}`;

    const debitAccount = (await database.db.insert(ledgerAccounts).values({
      code: `SVC_D_${suffix}`,
      name: "Service test debit account",
      accountClass: "ASSET",
      normalSide: "DEBIT",
      currency: "VND",
      status: "ACTIVE",
      isSystem: true,
    }).returning({ id: ledgerAccounts.id }))[0];
    const creditAccount = (await database.db.insert(ledgerAccounts).values({
      code: `SVC_C_${suffix}`,
      name: "Service test credit account",
      accountClass: "LIABILITY",
      normalSide: "CREDIT",
      currency: "VND",
      status: "ACTIVE",
      isSystem: true,
    }).returning({ id: ledgerAccounts.id }))[0];
    assert.ok(debitAccount && creditAccount);

    const sourceFingerprint = createHash("sha256").update(`source-${suffix}`).digest("hex");
    const command = {
      journalKind: "STANDARD" as const,
      currency: "VND" as const,
      totalAmount: 125000n,
      sourceType: "LEDGER_SERVICE_TEST",
      sourceId: randomUUID(),
      postingCode: "SERVICE_TEST",
      sourceFingerprint,
      postingRuleVersion: "TEST_ONLY_V1",
      effectiveAt: new Date("2026-12-14T00:00:00.000Z"),
      lines: [
        { lineNumber: 1, accountId: debitAccount.id, side: "DEBIT" as const, amount: 125000n },
        { lineNumber: 2, accountId: creditAccount.id, side: "CREDIT" as const, amount: 125000n },
      ],
    };

    await assert.rejects(
      posting.post({ ...command, sourceId: randomUUID(), description: "Buyer Name" }),
      (error: unknown) => isLedgerError(error, "LEDGER_SOURCE_INVALID"),
    );
    await assert.rejects(
      posting.post({
        ...command,
        sourceId: randomUUID(),
        lines: command.lines.map((line, index) => ({ ...line, memo: index === 0 ? "0901234567" : null })),
      }),
      (error: unknown) => isLedgerError(error, "LEDGER_SOURCE_INVALID"),
    );

    const originalExpectedDatabase = process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME;
    try {
      process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME = "production_db";
      await assert.rejects(
        posting.post({ ...command, sourceId: randomUUID() }),
      );
    } finally {
      if (originalExpectedDatabase === undefined) delete process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME;
      else process.env.NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME = originalExpectedDatabase;
    }

    const firstPost = await posting.post(command);
    assert.equal(firstPost.created, true);
    const duplicatePost = await posting.post(command);
    assert.equal(duplicatePost.journalId, firstPost.journalId);
    assert.equal(duplicatePost.created, false);

    const changedSource = { ...command, sourceFingerprint: "f".repeat(64) };
    await assert.rejects(
      posting.post(changedSource),
      (error: unknown) => isLedgerError(error, "LEDGER_SOURCE_IDEMPOTENCY_CONFLICT"),
    );

    const concurrentCommand = {
      ...command,
      sourceId: randomUUID(),
      postingCode: "CONCURRENT_SERVICE_TEST",
      sourceFingerprint: "e".repeat(64),
    };
    const concurrentResults = await Promise.all([
      posting.post(concurrentCommand),
      posting.post(concurrentCommand),
    ]);
    assert.equal(concurrentResults[0].journalId, concurrentResults[1].journalId);
    assert.equal(concurrentResults.filter((result) => result.created).length, 1);

    await database.db.update(ledgerAccounts)
      .set({ status: "INACTIVE" })
      .where(eq(ledgerAccounts.id, debitAccount.id));

    await assert.rejects(
      posting.post({
        ...command,
        sourceId: randomUUID(),
        postingCode: "INACTIVE_ACCOUNT_TEST",
      }),
      (error: unknown) => isLedgerError(error, "LEDGER_ACCOUNT_INACTIVE"),
    );

    const reversalCommand = {
      originalJournalId: firstPost.journalId,
      sourceType: "LEDGER_REVERSAL_TEST",
      sourceId: randomUUID(),
      postingCode: "FULL_REVERSAL_TEST",
      reasonCode: "TEST_CORRECTION",
      effectiveAt: new Date("2026-12-14T00:01:00.000Z"),
    };    await assert.rejects(
      reversal.reverseFull({
        ...reversalCommand,
        effectiveAt: undefined as unknown as Date,
      }),
      (error: unknown) => isLedgerError(error, "LEDGER_SOURCE_INVALID"),
    );
    const [reversalA, reversalB] = await Promise.all([
      reversal.reverseFull(reversalCommand),
      reversal.reverseFull(reversalCommand),
    ]);
    assert.equal(reversalA.journalId, reversalB.journalId);
    assert.equal(reversalA.created !== reversalB.created, true);

    const originalLines = await database.db.select().from(ledgerEntryLines)
      .where(eq(ledgerEntryLines.journalId, firstPost.journalId));
    const reversalLines = await database.db.select().from(ledgerEntryLines)
      .where(eq(ledgerEntryLines.journalId, reversalA.journalId));
    assert.equal(reversalLines.length, originalLines.length);
    for (const originalLine of originalLines) {
      const reversedLine = reversalLines.find((line) => line.lineNumber === originalLine.lineNumber);
      assert.ok(reversedLine);
      assert.equal(reversedLine.accountId, originalLine.accountId);
      assert.equal(reversedLine.amount, originalLine.amount);
      assert.equal(reversedLine.side, originalLine.side === "DEBIT" ? "CREDIT" : "DEBIT");
    }

    await assert.rejects(
      reversal.reverseFull({
        ...reversalCommand,
        effectiveAt: new Date("2026-12-14T00:02:00.000Z"),
      }),
      (error: unknown) => isLedgerError(error, "LEDGER_SOURCE_IDEMPOTENCY_CONFLICT"),
    );

    await assert.rejects(
      reversal.reverseFull({
        ...reversalCommand,
        sourceId: randomUUID(),
      }),
      (error: unknown) => isLedgerError(error, "LEDGER_REVERSAL_NOT_ALLOWED"),
    );

    await assert.rejects(
      reversal.reverseFull({
        ...reversalCommand,
        originalJournalId: reversalA.journalId,
        sourceId: randomUUID(),
      }),
      (error: unknown) => isLedgerError(error, "LEDGER_REVERSAL_NOT_ALLOWED"),
    );

    const paymentFixture = await seedDetectedPayment(pool, suffix);
    const paymentIntentId = paymentFixture.paymentIntentId;

    await assert.rejects(
      pool.query("DELETE FROM principals WHERE id = $1", [paymentFixture.auditActorPrincipalId]),
      /foreign key|violates/i,
      "Principal identity referenced by immutable payment evidence must be retained.",
    );

    const bridge = new PaymentLedgerBridge(database);
    await assert.rejects(
      bridge.resolveConfirmedCandidate(paymentIntentId),
      (error: unknown) => isLedgerError(error, "LEDGER_SOURCE_NOT_VERIFIED"),
    );
    await pool.query(
      "UPDATE payment_intents SET status = 'CONFIRMED', confirmed_at = now() WHERE id = $1",
      [paymentIntentId],
    );
    const ledgerCountBeforeBridge = await database.db.select({ id: ledgerJournals.id }).from(ledgerJournals);

    await pool.query(
      "UPDATE payment_provider_event_inbox SET processed_at = NULL WHERE provider = 'mock' AND provider_event_id = $1",
      [paymentFixture.providerEventId],
    );
    await assert.rejects(
      bridge.resolveConfirmedCandidate(paymentIntentId),
      (error: unknown) => isLedgerError(error, "LEDGER_SOURCE_NOT_VERIFIED"),
    );
    await pool.query(
      "UPDATE payment_provider_event_inbox SET processed_at = now() WHERE provider = 'mock' AND provider_event_id = $1",
      [paymentFixture.providerEventId],
    );

    await assert.rejects(
      pool.query(
        "UPDATE payment_intent_events SET metadata = metadata || '{\"tampered\":true}'::jsonb WHERE payment_intent_id = $1 AND event_type = 'PAYMENT_CONFIRMED'",
        [paymentIntentId],
      ),
      /append-only/i,
      "Payment confirmation evidence must reject metadata rewrites.",
    );

    await assert.rejects(
      pool.query(
        "DELETE FROM payment_intent_events WHERE payment_intent_id = $1 AND event_type = 'PAYMENT_CONFIRMED'",
        [paymentIntentId],
      ),
      /append-only/i,
      "Payment confirmation evidence must reject deletion.",
    );

    await assert.rejects(
      pool.query("TRUNCATE TABLE payment_intent_events"),
      /cannot be truncated/i,
      "Payment confirmation evidence must reject truncation.",
    );

    await pool.query(
      "UPDATE payment_provider_event_inbox SET processing_status = 'RECEIVED', processed_at = NULL WHERE provider = 'mock' AND provider_event_id = $1",
      [paymentFixture.providerEventId],
    );
    await assert.rejects(
      bridge.resolveConfirmedCandidate(paymentIntentId),
      (error: unknown) => isLedgerError(error, "LEDGER_SOURCE_NOT_VERIFIED"),
    );
    await pool.query(
      "UPDATE payment_provider_event_inbox SET processing_status = 'PROCESSED', processed_at = now() WHERE provider = 'mock' AND provider_event_id = $1",
      [paymentFixture.providerEventId],
    );

    await assert.rejects(
      pool.query("UPDATE payment_intents SET status = 'DETECTED', confirmed_at = NULL WHERE id = $1", [paymentIntentId]),
      { code: "23514" },
      "A confirmed payment cannot return to DETECTED.",
    );

    const candidate = await bridge.resolveConfirmedCandidate(paymentIntentId);
    assert.equal(candidate.feeQuoted, true);
    assert.equal(candidate.feeAssessed, true);
    assert.equal(candidate.feeCollected, "NOT_ESTABLISHED");
    assert.equal(candidate.revenueRecognized, "NOT_ESTABLISHED");
    assert.equal(candidate.postingDisposition, "DISABLED_UNTIL_ACCOUNTING_TREATMENT_APPROVED");
    const ledgerCountAfterBridge = await database.db.select({ id: ledgerJournals.id }).from(ledgerJournals);
    assert.equal(ledgerCountAfterBridge.length, ledgerCountBeforeBridge.length, "Payment Ledger Bridge must be read-only.");

    await assert.rejects(
      pool.query("UPDATE fee_quotes SET fee_amount = fee_amount + 1 WHERE id = $1", [paymentFixture.feeQuoteId]),
      /immutable/i,
    );
    await assert.rejects(
      pool.query("UPDATE payment_intents SET fee_amount = fee_amount + 1 WHERE id = $1", [paymentIntentId]),
      /immutable/i,
    );

    await assert.rejects(
      bridge.resolveConfirmedCandidate(randomUUID()),
      (error: unknown) => isLedgerError(error, "LEDGER_SOURCE_NOT_VERIFIED"),
    );

    process.stdout.write("FE-4D service integration tests: PASS (posting, idempotency, concurrency, inactive-account reversal, reversal idempotency, Payment Bridge verification, fee snapshot immutability)\n");
  } finally {
    await pool.end();
    await database.onModuleDestroy();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
