import assert from "node:assert/strict";
import { ServiceUnavailableException } from "@nestjs/common";
import { UnconfiguredFeeQuoteProvider } from "../src/payments/fee-quote.provider";
import {
  assertValidFeeQuote,
  canTransitionPaymentIntent,
  computePaymentRequestFingerprint,
  computeTermsFingerprint,
  hashIdempotencyKey,
} from "../src/payments/payment-intent.policy";
import { MockPaymentProvider } from "../src/payments/mock-payment.provider";

async function main(): Promise<void> {
  const termsA = { title: "Service", details: { warranty: "7 days", scope: "A" } };
  const termsB = { details: { scope: "A", warranty: "7 days" }, title: "Service" };
  const fingerprintA = computeTermsFingerprint(termsA, 250_000);
  const fingerprintB = computeTermsFingerprint(termsB, 250_000);
  assert.equal(fingerprintA, fingerprintB, "Object key order must not change the fingerprint.");
  assert.notEqual(
    fingerprintA,
    computeTermsFingerprint(termsA, 250_001),
    "A changed transaction amount must produce a different fingerprint.",
  );

  const requestFingerprint = computePaymentRequestFingerprint({
    roomId: "room-id",
    buyerParticipantId: "buyer-id",
    termsFingerprint: fingerprintA,
    transactionAmount: 250_000,
  });
  assert.equal(requestFingerprint.length, 64);
  assert.equal(hashIdempotencyKey("nguoitrunggian-fe4b-test-key-001").length, 64);

  const validQuote = {
    transactionAmount: 250_000,
    feeAmount: 5_000,
    totalAmount: 255_000,
    currency: "VND" as const,
    policyVersion: "test-policy-v1",
    expiresAt: new Date(Date.now() + 60_000),
  };
  assert.doesNotThrow(() => assertValidFeeQuote(validQuote, 250_000));
  assert.throws(
    () => assertValidFeeQuote({ ...validQuote, totalAmount: 250_000 }, 250_000),
    ServiceUnavailableException,
    "A mismatched quote total must fail closed.",
  );
  assert.throws(
    () => assertValidFeeQuote({ ...validQuote, transactionAmount: 249_999 }, 250_000),
    ServiceUnavailableException,
    "A quote for another transaction amount must fail closed.",
  );
  assert.throws(
    () => assertValidFeeQuote({ ...validQuote, expiresAt: new Date(Date.now() - 1_000) }, 250_000),
    ServiceUnavailableException,
    "An expired quote must fail closed.",
  );
  assert.throws(
    () => assertValidFeeQuote({ ...validQuote, totalAmount: Number.MAX_SAFE_INTEGER + 1 }, 250_000),
    ServiceUnavailableException,
    "Unsafe integer totals must fail closed.",
  );

  const unavailableFeeProvider = new UnconfiguredFeeQuoteProvider();
  await assert.rejects(
    () => unavailableFeeProvider.createQuote({
      roomId: "room-id",
      buyerParticipantId: "buyer-id",
      termsFingerprint: fingerprintA,
      transactionAmount: 250_000,
      currency: "VND",
    }),
    ServiceUnavailableException,
    "The default fee provider must never silently create a zero-fee quote.",
  );

  assert.equal(canTransitionPaymentIntent("CREATED", "PENDING"), true);
  assert.equal(canTransitionPaymentIntent("PENDING", "DETECTED"), true);
  assert.equal(canTransitionPaymentIntent("DETECTED", "CONFIRMED"), true);
  assert.equal(canTransitionPaymentIntent("PENDING", "CONFIRMED"), false);
  assert.equal(canTransitionPaymentIntent("CREATED", "CONFIRMED"), false);
  assert.equal(canTransitionPaymentIntent("CONFIRMED", "PENDING"), false);

  const mockProvider = new MockPaymentProvider();
  const mockRequest = await mockProvider.createPaymentRequest({
    paymentIntentId: "intent-123",
    amount: 255_000,
    currency: "VND",
    expiresAt: new Date(Date.now() + 60_000),
  });
  assert.equal(mockRequest.providerReference, "mock:intent-123");
  const mockStatus = await mockProvider.getPaymentStatus(mockRequest.providerReference);
  assert.equal(mockStatus.status, "PENDING", "The mock adapter must not simulate a real transfer.");
  await assert.rejects(() => mockProvider.getPaymentStatus("real-provider-reference"));

  process.stdout.write("Payment intent policy tests: PASS\n");
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
