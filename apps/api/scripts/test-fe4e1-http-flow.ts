import "reflect-metadata";
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { Client } from "pg";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import { assertExpectedPostgresBackend, assertNoPostgresHostOverrides } from "../src/database/disposable-database.policy";
import { AppModule } from "../src/app.module";
import { FEE_QUOTE_PROVIDER, UnconfiguredFeeQuoteProvider } from "../src/payments/fee-quote.provider";
import { MockPaymentProvider } from "../src/payments/mock-payment.provider";
import { PaymentReconciliationService } from "../src/payments/payment-reconciliation.service";

const dbName = "escrow_platform_test_fe4e";

async function main() {
  const target = process.env.DATABASE_URL;
  if (!target || process.env.NODE_ENV !== "test" ||
      process.env.NGUOITRUNGGIAN_CONFIRM_FE4E1_TEST_DATABASE !== "true" ||
      process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_DATABASE_NAME !== dbName) {
    throw new Error("Explicit isolated FE-4E.1 test configuration required");
  }
  const url = assertNoPostgresHostOverrides(target);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.port, "55433");
  assert.equal(url.pathname, "/" + dbName);
  assert.equal(url.search, "");

  const db = new Client({ connectionString: target, connectionTimeoutMillis: 5000 });
  await db.connect();
  try {
    const identity = await db.query("SELECT current_database() AS name, host(inet_server_addr()) AS ip, inet_server_port() AS port");
    assert.equal(identity.rows[0].name, dbName);
    assertExpectedPostgresBackend({
      serverAddress: identity.rows[0].ip, serverPort: identity.rows[0].port,
      expectedAddress: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_ADDRESS,
      expectedPort: process.env.NGUOITRUNGGIAN_EXPECTED_FE4E1_TEST_SERVER_PORT,
    });
    const migrations = await db.query("SELECT name FROM schema_migrations");
    for (const name of ["0009_sensitive_data_encryption.sql", "0019_resolution_proposals.sql"]) {
      assert.ok(migrations.rows.some(row => row.name === name), "Missing migration " + name);
    }
    // All fixtures and provider observations below are synthetic. Never call an external catalogue or payment service.
    const secret = randomBytes(32).toString("base64");
    process.env.NGUOITRUNGGIAN_ENABLE_TEST_WEBHOOKS = "true";
    process.env.NGUOITRUNGGIAN_ENABLE_MOCK_PAYMENT_PROVIDER = "true";
    process.env.NGUOITRUNGGIAN_DISABLE_PAYMENT_RECONCILIATION_WORKER = "true";
    process.env.NGUOITRUNGGIAN_TEST_WEBHOOK_SECRET = secret;
    process.env.PERSONAL_DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    process.env.BANK_DESTINATION_ENCRYPTION_KEY = randomBytes(32).toString("base64");

    const app = await NestFactory.create(AppModule, { rawBody: true, logger: false, abortOnError: false });
    const realFetch = globalThis.fetch;
    try {
      app.use(cookieParser());
      app.setGlobalPrefix("api/v1");
      // Override only this test process's fee provider instance. The application default remains disabled.
      app.get<UnconfiguredFeeQuoteProvider>(FEE_QUOTE_PROVIDER, { strict: false }).createQuote = async input => ({
        transactionAmount: input.transactionAmount, feeAmount: 5000,
        totalAmount: input.transactionAmount + 5000, currency: "VND",
        policyVersion: "TEST_ONLY", expiresAt: new Date(Date.now() + 600000),
      });
      await app.listen(0, "127.0.0.1");
      const base = await app.getUrl();
      globalThis.fetch = async (input, init) => {
        const address = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
        if (address.href === "https://api.vietqr.io/v3/banks") {
          return Response.json({ code: "00", data: [
            { code: "VCB", shortName: "Vietcombank", name: "Test catalogue bank" },
            { code: "MB", shortName: "MB", name: "Test catalogue bank" },
          ] });
        }
        if (address.origin !== base) throw new Error("External network disabled in FE-4E.1 test");
        return realFetch(input, init);
      };
      async function call(path: string, cookie = "", body?: object, expected = 200, key = randomUUID()) {
        const response = await fetch(base + "/api/v1" + path, {
          method: body === undefined ? "GET" : "POST",
          headers: { cookie, "Content-Type": "application/json", "Idempotency-Key": key },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(10000),
        });
        assert.equal(response.status, expected, path);
        return { body: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "" };
      }
      const beforeLedger = await db.query("SELECT count(*)::int AS count FROM ledger_journals");
      const buyer = (await call("/identity", "", {}, 201)).cookie;
      const seller = (await call("/identity", "", {}, 201)).cookie;
      const stranger = (await call("/identity", "", {}, 201)).cookie;
      assert.ok(buyer && seller && stranger);
      const person = (role: "BUYER" | "SELLER") => ({
        displayName: "SYNTHETIC " + role, phoneNumber: "0000000000", phoneShareConsent: false,
        bankDestination: {
          bankCode: role === "BUYER" ? "VCB" : "MB", bankName: role === "BUYER" ? "Vietcombank" : "MB",
          accountNumber: role === "BUYER" ? "000000000001" : "000000000002", accountHolderName: "SYNTHETIC TEST",
        },
      });
      const room = (await call("/rooms", seller, {
        ...person("SELLER"), role: "SELLER", amount: 100000, title: "Synthetic FE4E",
        description: "Offline integration fixture", additionalTerms: "",
      }, 201)).body;
      const roomPath = "/rooms/" + room.roomId;
      await call("/rooms/claim", buyer, { ...person("BUYER"), roomCode: room.roomCode, termsAccepted: true }, 201);
      await call(roomPath + "/resolution", stranger, undefined, 404);
      const before = await call(roomPath + "/resolution", buyer);
      assert.equal(before.body.eligible, false);
      await call(roomPath + "/resolution/proposal", buyer, { type: "REFUND" }, 409);
      const intentPath = roomPath + "/payment-intents";
      const intent = (await call(intentPath, buyer, {}, 201)).body;
      assert.equal(intent.status, "PENDING");
      assert.equal(intent.totalAmount, 105000);
      const reference = "mock:" + intent.id;
      const eventId = randomUUID();
      const body = JSON.stringify({ eventType: "PAYMENT_NOTIFICATION", providerReference: reference,
        amount: 105000, currency: "VND", occurredAt: new Date().toISOString() });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const validSignature = "sha256=" + createHmac("sha256", secret).update(timestamp + "." + eventId + "." + body).digest("hex");
      const notify = async (signature: string, status: number) => {
        const response = await fetch(base + "/api/v1/webhooks/payment/mock", {
          method: "POST", headers: { "content-type": "application/json",
            "x-nguoitrunggian-test-timestamp": timestamp, "x-nguoitrunggian-test-event-id": eventId, "x-nguoitrunggian-test-signature": signature },
          body, signal: AbortSignal.timeout(10000),
        });
        assert.equal(response.status, status);
        return response.json();
      };
      await notify("sha256=" + "0".repeat(64), 401);
      assert.equal((await notify(validSignature, 202)).accepted, true);
      assert.equal((await notify(validSignature, 202)).duplicate, true);
      app.get(MockPaymentProvider).setTestObservationForDevelopment({ providerReference: reference,
        status: "DETECTED", amount: 105000, currency: "VND" });
      const reconciliation = app.get(PaymentReconciliationService);
      await reconciliation.processDueEvents();
      assert.equal((await call(intentPath + "/current", buyer)).body.status, "DETECTED");
      await call(roomPath + "/resolution/proposal", seller, { type: "REFUND" }, 409);
      await pause(5600);
      await reconciliation.processDueEvents();
      assert.equal((await call(intentPath + "/current", buyer)).body.status, "CONFIRMED");

      const res = roomPath + "/resolution";
      const eligible = (await call(res, seller)).body;
      assert.equal(eligible.eligible, true);
      assert.equal(eligible.refundAvailable, true);
      assert.equal(eligible.transactionAmount, 100000);
      const first = (await call(res + "/proposal", seller, { type: "COMPLETION" }, 201)).body;
      await call(res + "/respond", seller, { proposalId: first.id, decision: "ACCEPT" }, 403);
      await call(res + "/respond", buyer, { proposalId: first.id, decision: "DECLINE" }, 201);
      const second = (await call(res + "/proposal", buyer, { type: "REFUND" }, 201)).body;
      assert.notEqual(first.id, second.id);
      await call(res + "/respond", buyer, { proposalId: first.id, decision: "ACCEPT" }, 409);
      const key = randomUUID();
      const decision = { proposalId: second.id, decision: "ACCEPT" };
      const accepted = await call(res + "/respond", seller, decision, 201, key);
      assert.equal(accepted.body.status, "REFUND_READY");
      assert.deepEqual((await call(res + "/respond", seller, decision, 201, key)).body, accepted.body);
      await call(res + "/proposal", seller, { type: "COMPLETION" }, 409);
      assert.equal((await call(res, buyer)).body.proposal.status, "REFUND_READY");
      assert.equal((await call(res, seller)).body.proposal.status, "REFUND_READY");
      const history = await db.query("SELECT status FROM payment_resolution_proposals WHERE payment_intent_id=$1 ORDER BY version", [intent.id]);
      assert.deepEqual(history.rows.map(row => row.status), ["PENDING", "DECLINED", "PENDING", "REFUND_READY"]);
      const ledger = await db.query("SELECT count(*)::int AS count FROM ledger_journals");
      assert.equal(ledger.rows[0].count, beforeLedger.rows[0].count);
      console.log("PASS: identity, create, join, mock payment, signed webhook, reconciliation, decline and refund consent (synthetic only)");
    } finally {
      globalThis.fetch = realFetch;
      await app.close();
    }
  } finally {
    await db.end();
  }
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
