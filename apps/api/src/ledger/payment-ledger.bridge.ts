import { Injectable } from "@nestjs/common";
import { and, desc, eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { DatabaseService } from "../database/database.service";
import { feeQuotes, paymentIntentEvents, paymentIntents, paymentProviderEventInbox } from "../database/schema";
import { LedgerDomainError } from "./ledger.policy";

export interface ConfirmedPaymentCandidate {
  paymentIntentId: string;
  confirmationEventId: string;
  roomId: string;
  buyerParticipantId: string;
  feeQuoteId: string;
  provider: string;
  providerReference: string;
  transactionAmount: bigint;
  feeAmount: bigint;
  totalAmount: bigint;
  currency: "VND";
  policyVersion: string;
  sourceFingerprint: string;
  feeQuoted: true;
  feeAssessed: true;
  feeCollected: "NOT_ESTABLISHED";
  revenueRecognized: "NOT_ESTABLISHED";
  postingDisposition: "DISABLED_UNTIL_ACCOUNTING_TREATMENT_APPROVED";
}

@Injectable()
export class PaymentLedgerBridge {
  constructor(private readonly database: DatabaseService) {}

  /**
   * Read-only bridge: validates a confirmed Payment Intent and its immutable quote.
   * It deliberately does not create a Journal because no approved account mapping
   * or fee accounting treatment exists yet.
   */
  async resolveConfirmedCandidate(paymentIntentId: string): Promise<ConfirmedPaymentCandidate> {
    const [intent] = await this.database.db.select().from(paymentIntents)
      .where(eq(paymentIntents.id, paymentIntentId)).limit(1);

    if (!intent) {
      throw new LedgerDomainError("LEDGER_SOURCE_NOT_VERIFIED", "Payment Intent source does not exist.");
    }
    if (
      intent.status !== "CONFIRMED"
      || !intent.confirmedAt
      || !intent.providerReference
      || !Number.isSafeInteger(intent.transactionAmount)
      || !Number.isSafeInteger(intent.feeAmount)
      || !Number.isSafeInteger(intent.totalAmount)
      || intent.transactionAmount <= 0
      || intent.feeAmount < 0
      || intent.totalAmount !== intent.transactionAmount + intent.feeAmount
      || intent.currency !== "VND"
    ) {
      throw new LedgerDomainError("LEDGER_SOURCE_NOT_VERIFIED", "Payment Intent is not an eligible confirmed source.");
    }

    const [confirmation] = await this.database.db.select().from(paymentIntentEvents).where(and(
      eq(paymentIntentEvents.paymentIntentId, intent.id),
      eq(paymentIntentEvents.eventType, "PAYMENT_CONFIRMED"),
      eq(paymentIntentEvents.toStatus, "CONFIRMED"),
    )).orderBy(desc(paymentIntentEvents.createdAt)).limit(1);

    const eventMetadata = confirmation?.metadata;
    const metadata = typeof eventMetadata === "object" && eventMetadata !== null
      ? eventMetadata as Record<string, unknown>
      : {};
    if (
      !confirmation
      || confirmation.fromStatus !== "DETECTED"
      || confirmation.actorPrincipalId !== null
      || metadata.provider !== intent.provider
      || typeof metadata.providerEventId !== "string"
      || metadata.providerEventId.trim().length < 1
      || metadata.providerEventId.trim() !== metadata.providerEventId
      || metadata.providerEventId.length > 128
      || /[\u0000-\u001f\u007f]/.test(metadata.providerEventId)
    ) {
      throw new LedgerDomainError("LEDGER_SOURCE_NOT_VERIFIED", "No authoritative backend confirmation event was found.");
    }

    const [providerInboxEvent] = await this.database.db.select().from(paymentProviderEventInbox).where(and(
      eq(paymentProviderEventInbox.provider, intent.provider),
      eq(paymentProviderEventInbox.providerEventId, metadata.providerEventId),
    )).limit(1);
    if (
      !providerInboxEvent
      || providerInboxEvent.processingStatus !== "PROCESSED"
      || !providerInboxEvent.processedAt
      || providerInboxEvent.eventType !== "PAYMENT_NOTIFICATION"
      || providerInboxEvent.providerReference !== intent.providerReference
      || providerInboxEvent.amount !== intent.totalAmount
      || providerInboxEvent.currency !== intent.currency
    ) {
      throw new LedgerDomainError("LEDGER_SOURCE_NOT_VERIFIED", "The authoritative provider event is not reconciled as processed.");
    }

    const [quote] = await this.database.db.select().from(feeQuotes)
      .where(eq(feeQuotes.id, intent.feeQuoteId)).limit(1);
    if (
      !quote
      || quote.id !== intent.feeQuoteId
      || quote.roomId !== intent.roomId
      || quote.buyerParticipantId !== intent.buyerParticipantId
      || quote.termsFingerprint !== intent.termsFingerprint
      || quote.transactionAmount !== intent.transactionAmount
      || quote.feeAmount !== intent.feeAmount
      || quote.totalAmount !== intent.totalAmount
      || quote.currency !== intent.currency
    ) {
      throw new LedgerDomainError("LEDGER_FEE_SNAPSHOT_MISMATCH", "Payment Intent does not match its immutable Fee Quote snapshot.");
    }

    const fingerprintInput = JSON.stringify({
      paymentIntentId: intent.id,
      confirmationEventId: confirmation.id,
      providerEventId: providerInboxEvent.providerEventId,
      providerPayloadHash: providerInboxEvent.payloadHash,
      provider: intent.provider,
      providerReference: intent.providerReference,
      transactionAmount: intent.transactionAmount,
      feeAmount: intent.feeAmount,
      totalAmount: intent.totalAmount,
      currency: intent.currency,
      feeQuoteId: quote.id,
      policyVersion: quote.policyVersion,
      confirmedAt: intent.confirmedAt.toISOString(),
    });
    const sourceFingerprint = createHash("sha256").update(fingerprintInput, "utf8").digest("hex");

    return {
      paymentIntentId: intent.id,
      confirmationEventId: confirmation.id,
      roomId: intent.roomId,
      buyerParticipantId: intent.buyerParticipantId,
      feeQuoteId: quote.id,
      provider: intent.provider,
      providerReference: intent.providerReference,
      transactionAmount: BigInt(intent.transactionAmount),
      feeAmount: BigInt(intent.feeAmount),
      totalAmount: BigInt(intent.totalAmount),
      currency: "VND",
      policyVersion: quote.policyVersion,
      sourceFingerprint,
      feeQuoted: true,
      feeAssessed: true,
      feeCollected: "NOT_ESTABLISHED",
      revenueRecognized: "NOT_ESTABLISHED",
      postingDisposition: "DISABLED_UNTIL_ACCOUNTING_TREATMENT_APPROVED",
    };
  }
}
