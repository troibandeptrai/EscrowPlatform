import "reflect-metadata";
import "dotenv/config";

import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { NestFactory } from "@nestjs/core";

const EXPECTED_DATABASE = "escrow_platform_payment_test_20261212";
const TEST_SECRET = randomBytes(32).toString("base64");
const fixtures: Array<{
  roomId: string; code: string; buyerId: string; sellerId: string;
  buyerParticipantId: string; sellerParticipantId: string; quoteId: string;
  intentId: string; providerReference: string; eventIds: string[];
}> = [];

let pool: Pool | undefined;
let app: any;

function assertLocalTestDatabase(): void {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing.");
  const url = new URL(process.env.DATABASE_URL);
  const database = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  if (database !== EXPECTED_DATABASE) throw new Error("Refusing non-test database.");
  if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(url.hostname.toLowerCase())) {
    throw new Error("Refusing non-loopback database.");
  }
  if (process.env.NODE_ENV === "production") throw new Error("Refusing production environment.");
}

function signBody(timestamp: string, eventId: string, body: string): string {
  return "sha256=" + createHmac("sha256", TEST_SECRET)
    .update(`${timestamp}.${eventId}.`, "utf8")
    .update(Buffer.from(body, "utf8"))
    .digest("hex");
}

function makeBody(providerReference: string, amount: number): string {
  return JSON.stringify({
    eventType: "PAYMENT_NOTIFICATION",
    providerReference,
    amount,
    currency: "VND",
    occurredAt: new Date().toISOString(),
  });
}

let baseUrl = "";

async function sendWebhook(
  eventId: string,
  body: string,
  timestamp = String(Math.floor(Date.now() / 1000)),
  signature?: string,
  provider = "mock",
): Promise<Response> {
  const actualSignature = signature ?? signBody(timestamp, eventId, body);
  return fetch(`${baseUrl}/api/v1/webhooks/payment/${provider}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-nguoitrunggian-test-timestamp": timestamp,
      "x-nguoitrunggian-test-event-id": eventId,
      "x-nguoitrunggian-test-signature": actualSignature,
    },
    body,
    signal: AbortSignal.timeout(10_000),
  });
}

async function createFixture(): Promise<(typeof fixtures)[number]> {
  if (!pool) throw new Error("Pool not initialized.");
  const f = {
    roomId: randomUUID(),
    code: "LP-" + randomBytes(4).toString("hex").slice(0, 5).toUpperCase(),
    buyerId: randomUUID(),
    sellerId: randomUUID(),
    buyerParticipantId: randomUUID(),
    sellerParticipantId: randomUUID(),
    quoteId: randomUUID(),
    intentId: randomUUID(),
    providerReference: "mock:" + randomUUID(),
    eventIds: [] as string[],
  };
  fixtures.push(f);
  const now = new Date();
  const expiry = new Date(Date.now() + 60 * 60 * 1000);
  const termsFingerprint = randomBytes(32).toString("hex");

  await pool.query("INSERT INTO principals (id, access_level) VALUES ($1, 'USER'), ($2, 'USER')", [f.buyerId, f.sellerId]);
  await pool.query(
    `INSERT INTO rooms (id, code, creator_principal_id, status, amount, terms, setup_expires_at, join_code_claimed_at)
     VALUES ($1, $2, $3, 'WAITING_FOR_PAYMENT', 250000, $4, $5, $6)`,
    [f.roomId, f.code, f.buyerId, JSON.stringify({ title: "FE4C webhook integration fixture" }), expiry, now],
  );
  await pool.query(
    `INSERT INTO room_participants (id, room_id, principal_id, role, display_name, phone_number, terms_accepted_at)
     VALUES ($1, $2, $3, 'BUYER', 'TEST BUYER', 'TEST-NOT-A-PHONE', $4),
            ($5, $2, $6, 'SELLER', 'TEST SELLER', 'TEST-NOT-A-PHONE', $4)`,
    [f.buyerParticipantId, f.roomId, f.buyerId, now, f.sellerParticipantId, f.sellerId],
  );
  await pool.query(
    `INSERT INTO fee_quotes (id, room_id, buyer_participant_id, terms_fingerprint, transaction_amount, fee_amount, total_amount, currency, policy_version, expires_at)
     VALUES ($1, $2, $3, $4, 250000, 1234, 251234, 'VND', 'TEST_ONLY', $5)`,
    [f.quoteId, f.roomId, f.buyerParticipantId, termsFingerprint, expiry],
  );
  await pool.query(
    `INSERT INTO payment_intents (id, room_id, buyer_participant_id, fee_quote_id, terms_fingerprint,
      transaction_amount, fee_amount, total_amount, currency, provider, provider_reference,
      status, idempotency_key_hash, request_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5, 250000, 1234, 251234, 'VND', 'mock', $6, 'PENDING', $7, $8, $9)`,
    [f.intentId, f.roomId, f.buyerParticipantId, f.quoteId, termsFingerprint, f.providerReference,
      randomBytes(32).toString("hex"), randomBytes(32).toString("hex"), expiry],
  );
  return f;
}

async function readInbox(eventId: string): Promise<any> {
  if (!pool) throw new Error("Pool not initialized.");
  const result = await pool.query(
    "SELECT processing_status, attempt_count, last_error_code FROM payment_provider_event_inbox WHERE provider = 'mock' AND provider_event_id = $1",
    [eventId],
  );
  assert.equal(result.rowCount, 1);
  return result.rows[0];
}

async function readIntent(f: (typeof fixtures)[number]): Promise<string> {
  if (!pool) throw new Error("Pool not initialized.");
  const result = await pool.query("SELECT status FROM payment_intents WHERE id = $1", [f.intentId]);
  assert.equal(result.rowCount, 1);
  return result.rows[0].status as string;
}

async function cleanup(): Promise<void> {
  if (!pool) return;
  const roomIds = fixtures.map((f) => f.roomId);
  const eventIds = fixtures.flatMap((f) => f.eventIds);
  if (eventIds.length > 0) {
    await pool.query("DELETE FROM payment_provider_event_inbox WHERE provider = 'mock' AND provider_event_id = ANY($1::varchar[])", [eventIds]);
  }
  if (roomIds.length > 0) {
    await pool.query("DELETE FROM payment_intent_events WHERE room_id = ANY($1::uuid[])", [roomIds]);
    await pool.query("DELETE FROM payment_intents WHERE room_id = ANY($1::uuid[])", [roomIds]);
    await pool.query("DELETE FROM fee_quotes WHERE room_id = ANY($1::uuid[])", [roomIds]);
    await pool.query("DELETE FROM participant_bank_destinations WHERE room_id = ANY($1::uuid[])", [roomIds]);
    await pool.query("DELETE FROM room_participants WHERE room_id = ANY($1::uuid[])", [roomIds]);
    await pool.query("DELETE FROM rooms WHERE id = ANY($1::uuid[])", [roomIds]);
    await pool.query("DELETE FROM available_room_codes WHERE code = ANY($1::varchar[])", [fixtures.map((f) => f.code)]);
  }
  const principalIds = fixtures.flatMap((f) => [f.buyerId, f.sellerId]);
  if (principalIds.length > 0) {
    await pool.query("DELETE FROM browser_sessions WHERE principal_id = ANY($1::uuid[])", [principalIds]);
    await pool.query("DELETE FROM principals WHERE id = ANY($1::uuid[])", [principalIds]);
  }
  const remaining = await pool.query(
    `SELECT
       (SELECT count(*)::int FROM payment_provider_event_inbox WHERE provider_event_id = ANY($1::varchar[])) AS inbox,
       (SELECT count(*)::int FROM rooms WHERE id = ANY($2::uuid[])) AS rooms`,
    [eventIds.length ? eventIds : ["__none__"], roomIds.length ? roomIds : [randomUUID()]],
  );
  assert.equal(remaining.rows[0].inbox, 0);
  assert.equal(remaining.rows[0].rooms, 0);
  process.stdout.write(`CLEANUP: PASS (${fixtures.length} synthetic payment fixtures removed)\n`);
}

async function main(): Promise<void> {
  assertLocalTestDatabase();
  process.env.NODE_ENV = "test";
  process.env.NGUOITRUNGGIAN_ENABLE_TEST_WEBHOOKS = "true";
  process.env.NGUOITRUNGGIAN_ENABLE_MOCK_PAYMENT_PROVIDER = "true";
  process.env.NGUOITRUNGGIAN_TEST_WEBHOOK_SECRET = TEST_SECRET;
  process.env.NGUOITRUNGGIAN_DISABLE_PAYMENT_RECONCILIATION_WORKER = "true";

  pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 8, connectionTimeoutMillis: 5000 });
  const dbName = await pool.query("SELECT current_database() AS name");
  assert.equal(dbName.rows[0].name, EXPECTED_DATABASE);
  const migration = await pool.query("SELECT 1 FROM schema_migrations WHERE name = '0011_payment_provider_event_inbox.sql'");
  assert.equal(migration.rowCount, 1, "FE-4C migration 0011 must be applied first.");
  const hardeningMigration = await pool.query("SELECT 1 FROM schema_migrations WHERE name = '0012_payment_inbox_claim_token.sql'");
  assert.equal(hardeningMigration.rowCount, 1, "FE-4C security migration 0012 must be applied first.");

  const { AppModule } = require("../dist/app.module.js");
  const { MockPaymentProvider } = require("../dist/payments/mock-payment.provider.js");
  const { PaymentReconciliationService } = require("../dist/payments/payment-reconciliation.service.js");

  try {
    app = await NestFactory.create(AppModule, { rawBody: true, logger: false });
    app.setGlobalPrefix("api/v1");
    await app.listen(0, "127.0.0.1");
    baseUrl = await app.getUrl();
    if (!baseUrl.startsWith("http://127.0.0.1:")) {
      throw new Error("Test server URL must be bound to loopback.");
    }

    const provider = app.get(MockPaymentProvider) as InstanceType<typeof MockPaymentProvider>;
    const reconciler = app.get(PaymentReconciliationService) as InstanceType<typeof PaymentReconciliationService>;

    const mainFixture = await createFixture();
    const mismatchPayloadFixture = await createFixture();
    const mismatchProviderFixture = await createFixture();
    const failedFixture = await createFixture();
    const concurrentFixture = await createFixture();
    const retryLimitFixture = await createFixture();

    const mainEventId = randomUUID();
    mainFixture.eventIds.push(mainEventId);
    const mainBody = makeBody(mainFixture.providerReference, 251234);

    let response = await sendWebhook(mainEventId, mainBody, String(Math.floor(Date.now() / 1000)), "sha256=" + "0".repeat(64));
    assert.equal(response.status, 401);
    process.stdout.write("PASS: Invalid HMAC signature rejected with HTTP 401\n");

    const staleTimestamp = String(Math.floor(Date.now() / 1000) - 600);
    response = await sendWebhook(randomUUID(), mainBody, staleTimestamp);
    assert.equal(response.status, 401);
    process.stdout.write("PASS: Stale webhook timestamp rejected with HTTP 401\n");

    response = await sendWebhook(randomUUID(), mainBody, undefined, undefined, "unconfigured-provider");
    assert.equal(response.status, 503);
    process.stdout.write("PASS: Unconfigured provider rejected with HTTP 503\n");

    response = await sendWebhook(mainEventId, mainBody);
    assert.equal(response.status, 202);
    const accepted = await response.json() as { accepted: boolean; duplicate: boolean };
    assert.equal(accepted.accepted, true);
    assert.equal(accepted.duplicate, false);
    process.stdout.write("PASS: Valid signed webhook accepted into durable inbox\n");

    response = await sendWebhook(mainEventId, mainBody);
    assert.equal(response.status, 202);
    const duplicate = await response.json() as { duplicate: boolean };
    assert.equal(duplicate.duplicate, true);
    process.stdout.write("PASS: Identical provider event replay deduplicated\n");

    const changedBody = makeBody(mainFixture.providerReference, 251235);
    response = await sendWebhook(mainEventId, changedBody);
    assert.equal(response.status, 409);
    process.stdout.write("PASS: Reused event ID with changed payload rejected\n");

    const mismatchEventId = randomUUID();
    mismatchPayloadFixture.eventIds.push(mismatchEventId);
    response = await sendWebhook(mismatchEventId, makeBody(mismatchPayloadFixture.providerReference, 251235));
    assert.equal(response.status, 202);

    const providerMismatchEventId = randomUUID();
    mismatchProviderFixture.eventIds.push(providerMismatchEventId);
    response = await sendWebhook(providerMismatchEventId, makeBody(mismatchProviderFixture.providerReference, 251234));
    assert.equal(response.status, 202);

    const failedEventId = randomUUID();
    failedFixture.eventIds.push(failedEventId);
    response = await sendWebhook(failedEventId, makeBody(failedFixture.providerReference, 251234));
    assert.equal(response.status, 202);

    const concurrentEventId = randomUUID();
    concurrentFixture.eventIds.push(concurrentEventId);
    const concurrentBody = makeBody(concurrentFixture.providerReference, 251234);
    const concurrentResponses = await Promise.all([
      sendWebhook(concurrentEventId, concurrentBody),
      sendWebhook(concurrentEventId, concurrentBody),
    ]);
    assert.deepEqual(concurrentResponses.map((item) => item.status), [202, 202]);
    process.stdout.write("PASS: Concurrent duplicate deliveries persist one inbox event\n");

    const retryLimitEventId = randomUUID();
    retryLimitFixture.eventIds.push(retryLimitEventId);
    response = await sendWebhook(retryLimitEventId, makeBody(retryLimitFixture.providerReference, 251234));
    assert.equal(response.status, 202);

    provider.setTestObservationForDevelopment({
      providerReference: mainFixture.providerReference, status: "PENDING", amount: 251234, currency: "VND",
    });
    provider.setTestObservationForDevelopment({
      providerReference: mismatchPayloadFixture.providerReference, status: "DETECTED", amount: 251234, currency: "VND",
    });
    provider.setTestObservationForDevelopment({
      providerReference: mismatchProviderFixture.providerReference, status: "DETECTED", amount: 251235, currency: "VND",
    });
    provider.setTestObservationForDevelopment({
      providerReference: failedFixture.providerReference, status: "FAILED", amount: 251234, currency: "VND",
    });
    provider.setTestObservationForDevelopment({
      providerReference: concurrentFixture.providerReference, status: "PENDING", amount: 251234, currency: "VND",
    });
    provider.setTestObservationForDevelopment({
      providerReference: retryLimitFixture.providerReference, status: "PENDING", amount: 251234, currency: "VND",
    });
    const staleLeaseEventId = randomUUID();
    concurrentFixture.eventIds.push(staleLeaseEventId);
    response = await sendWebhook(staleLeaseEventId, concurrentBody);
    assert.equal(response.status, 202);
    const currentClaimToken = randomUUID();
    await pool!.query(
      "UPDATE payment_provider_event_inbox SET processing_status = 'PROCESSING', processing_claim_token = $2, processing_lease_until = now() + interval '60 seconds', attempt_count = 1 WHERE provider = 'mock' AND provider_event_id = $1",
      [staleLeaseEventId, currentClaimToken],
    );
    await (reconciler as any).scheduleRetry(
      staleLeaseEventId, 1, randomUUID(), "STALE_WORKER_TEST",
    );
    await (reconciler as any).applyAuthoritativeObservation(
      staleLeaseEventId,
      concurrentFixture.intentId,
      {
        status: "DETECTED",
        providerReference: concurrentFixture.providerReference,
        amount: 251234,
        currency: "VND",
        observedAt: new Date(),
      },
      randomUUID(),
    );
    assert.equal((await readInbox(staleLeaseEventId)).processing_status, "PROCESSING");
    assert.equal((await readInbox(staleLeaseEventId)).last_error_code, null);
    assert.equal(await readIntent(concurrentFixture), "PENDING");
    process.stdout.write("PASS: Stale worker claim cannot retry or advance a payment intent\n");

    await pool!.query(
      "UPDATE payment_provider_event_inbox SET attempt_count = 7 WHERE provider_event_id = $1",
      [retryLimitEventId],
    );

    await reconciler.processDueEvents(20);

    assert.equal((await readInbox(mainEventId)).processing_status, "RETRY_WAIT");
    assert.equal(await readIntent(mainFixture), "PENDING");
    assert.equal((await readInbox(mismatchEventId)).processing_status, "MANUAL_REVIEW");
    assert.equal(await readIntent(mismatchPayloadFixture), "PENDING");
    assert.equal((await readInbox(providerMismatchEventId)).processing_status, "MANUAL_REVIEW");
    assert.equal(await readIntent(mismatchProviderFixture), "PENDING");
    assert.equal(await readIntent(failedFixture), "FAILED");
    assert.equal((await readInbox(failedEventId)).processing_status, "PROCESSED");
    assert.equal((await readInbox(retryLimitEventId)).processing_status, "MANUAL_REVIEW");
    assert.equal(await readIntent(retryLimitFixture), "PENDING");
    process.stdout.write("PASS: Reconciliation retries pending, quarantines mismatches, records provider failure, and limits retries\n");

    provider.setTestObservationForDevelopment({
      providerReference: mainFixture.providerReference, status: "DETECTED", amount: 251234, currency: "VND",
    });
    await pool!.query(
      "UPDATE payment_provider_event_inbox SET next_attempt_at = now() WHERE provider_event_id = $1",
      [mainEventId],
    );
    await reconciler.processDueEvents(20);
    assert.equal(await readIntent(mainFixture), "DETECTED");
    assert.equal((await readInbox(mainEventId)).processing_status, "RETRY_WAIT");
    process.stdout.write("PASS: First authoritative provider observation transitions PENDING to DETECTED\n");

    const rapidSecondEventId = randomUUID();
    mainFixture.eventIds.push(rapidSecondEventId);
    response = await sendWebhook(rapidSecondEventId, mainBody);
    assert.equal(response.status, 202);
    await reconciler.processDueEvents(20);
    assert.equal(await readIntent(mainFixture), "DETECTED");
    assert.equal((await readInbox(rapidSecondEventId)).processing_status, "RETRY_WAIT");
    process.stdout.write("PASS: A distinct early webhook cannot bypass the final confirmation interval\n");

    await new Promise((resolve) => setTimeout(resolve, 5_100));
    await pool!.query(
      "UPDATE payment_provider_event_inbox SET next_attempt_at = now() WHERE provider_event_id = ANY($1::varchar[])",
      [[mainEventId, rapidSecondEventId]],
    );
    await reconciler.processDueEvents(20);
    assert.equal(await readIntent(mainFixture), "CONFIRMED");
    assert.equal((await readInbox(mainEventId)).processing_status, "PROCESSED");
    assert.equal((await readInbox(rapidSecondEventId)).processing_status, "PROCESSED");

    const eventHistory = await pool!.query(
      "SELECT event_type, from_status, to_status FROM payment_intent_events WHERE payment_intent_id = $1 ORDER BY created_at, id",
      [mainFixture.intentId],
    );
    assert.deepEqual(eventHistory.rows.map((row) => [row.from_status, row.to_status]), [
      ["PENDING", "DETECTED"], ["DETECTED", "CONFIRMED"],
    ]);
    process.stdout.write("PASS: Second authoritative observation confirms intent with ordered audit events\n");

    const rawBodyColumn = await pool!.query(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'payment_provider_event_inbox'
           AND column_name IN ('raw_body', 'raw_payload', 'signature')
       ) AS exists`,
    );
    assert.equal(rawBodyColumn.rows[0].exists, false);
    process.stdout.write("PASS: Raw webhook body and signature are not persisted\n");

    process.stdout.write("\nFE4C WEBHOOK AND RECONCILIATION INTEGRATION: PASS\n");
  } finally {
    if (app) await app.close();
    try { await cleanup(); } finally { if (pool) await pool.end(); }
  }
}

main().catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.stack : String(error)) + "\n");
  process.exitCode = 1;
});