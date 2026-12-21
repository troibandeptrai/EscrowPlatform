import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DatabaseService } from "../database/database.service";
import {
  feeQuotes,
  paymentIntentEvents,
  paymentIntents,
  paymentProviderEventInbox,
} from "../database/schema";

type DatabaseTransaction = Parameters<
  Parameters<DatabaseService["db"]["transaction"]>[0]
>[0];

// Some earlier rooms still have WAITING_FOR_PAYMENT after the confirmation event.
// The label alone never grants permission.
export function actionableStatus(status: string) {
  return status === "AWAITING_RESOLUTION" || status === "WAITING_FOR_PAYMENT";
}

export async function roomUnlocked(
  tx: DatabaseTransaction,
  id: string,
  chat = false,
) {
  const result = await tx.execute<{
    status: string;
    buyer: string;
    amount: string;
  }>(sql`
    SELECT r.status,r.amount::text AS amount,b.id AS buyer FROM rooms r
    JOIN room_participants b ON b.room_id=r.id AND b.is_active AND b.role='BUYER'
    JOIN room_participants s ON s.room_id=r.id AND s.is_active AND s.role='SELLER'
    WHERE r.id=${id} AND b.principal_id<>s.principal_id
      AND b.terms_accepted_at IS NOT NULL AND s.terms_accepted_at IS NOT NULL
      AND (SELECT count(*) FROM room_participants WHERE room_id=r.id AND is_active)=2`);
  const room = result.rows[0];
  if (
    !room ||
    !(actionableStatus(room.status) || (chat && room.status === "DISPUTED"))
  )
    return false;
  const intents = await tx
    .select()
    .from(paymentIntents)
    .where(
      and(
        eq(paymentIntents.roomId, id),
        eq(paymentIntents.status, "CONFIRMED"),
      ),
    )
    .limit(2);
  const intent = intents[0];
  return (
    intents.length === 1 &&
    intent.buyerParticipantId === room.buyer &&
    intent.transactionAmount === Number(room.amount) &&
    (await verifyPaymentEvidence(tx, intent))
  );
}

export async function verifyPaymentEvidence(
  tx: DatabaseTransaction,
  intent: typeof paymentIntents.$inferSelect,
): Promise<boolean> {
  if (
    intent.status !== "CONFIRMED" ||
    !intent.confirmedAt ||
    !intent.providerReference ||
    !Number.isSafeInteger(intent.transactionAmount) ||
    intent.transactionAmount <= 0 ||
    !Number.isSafeInteger(intent.feeAmount) ||
    intent.feeAmount < 0 ||
    !Number.isSafeInteger(intent.totalAmount) ||
    intent.totalAmount !== intent.transactionAmount + intent.feeAmount ||
    intent.currency !== "VND"
  )
    return false;

  const [quote] = await tx
    .select()
    .from(feeQuotes)
    .where(eq(feeQuotes.id, intent.feeQuoteId))
    .limit(1);
  if (
    !quote ||
    quote.roomId !== intent.roomId ||
    quote.buyerParticipantId !== intent.buyerParticipantId ||
    quote.termsFingerprint !== intent.termsFingerprint ||
    quote.transactionAmount !== intent.transactionAmount ||
    quote.feeAmount !== intent.feeAmount ||
    quote.totalAmount !== intent.totalAmount ||
    quote.currency !== intent.currency
  )
    return false;

  const confirmationEvents = await tx
    .select({
      metadata: paymentIntentEvents.metadata,
      fromStatus: paymentIntentEvents.fromStatus,
    })
    .from(paymentIntentEvents)
    .where(
      and(
        eq(paymentIntentEvents.paymentIntentId, intent.id),
        eq(paymentIntentEvents.roomId, intent.roomId),
        eq(paymentIntentEvents.eventType, "PAYMENT_CONFIRMED"),
        isNull(paymentIntentEvents.actorPrincipalId),
        eq(paymentIntentEvents.toStatus, "CONFIRMED"),
      ),
    );
  if (confirmationEvents.length === 0) return false;

  const providerEventIds = confirmationEvents
    .map((event) => {
      const metadata = event.metadata as Record<string, unknown>;
      if (
        event.fromStatus !== "DETECTED" ||
        metadata?.provider !== intent.provider
      )
        return null;
      return typeof metadata.providerEventId === "string"
        ? metadata.providerEventId
        : null;
    })
    .filter((value): value is string => value !== null);
  if (providerEventIds.length === 0) return false;

  const inboxRows = await tx
    .select({
      providerEventId: paymentProviderEventInbox.providerEventId,
      amount: paymentProviderEventInbox.amount,
      currency: paymentProviderEventInbox.currency,
      processingStatus: paymentProviderEventInbox.processingStatus,
      processedAt: paymentProviderEventInbox.processedAt,
    })
    .from(paymentProviderEventInbox)
    .where(
      and(
        eq(paymentProviderEventInbox.provider, intent.provider),
        eq(
          paymentProviderEventInbox.providerReference,
          intent.providerReference,
        ),
        eq(paymentProviderEventInbox.eventType, "PAYMENT_NOTIFICATION"),
        eq(paymentProviderEventInbox.processingStatus, "PROCESSED"),
        inArray(paymentProviderEventInbox.providerEventId, providerEventIds),
      ),
    );

  return inboxRows.some(
    (row) =>
      row.processingStatus === "PROCESSED" &&
      row.processedAt !== null &&
      row.amount === intent.totalAmount &&
      row.currency === intent.currency,
  );
}
