import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import {
  and,
  asc,
  eq,
  gt,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import {
  paymentIntentEvents,
  paymentIntents,
  paymentProviderEventInbox,
  rooms,
} from "../database/schema";
import {
  PAYMENT_PROVIDER,
  type PaymentProvider,
  type ProviderStatusObservation,
} from "./payment-provider";
import { canTransitionPaymentIntent, type PaymentIntentStatus } from "./payment-intent.policy";

const MAX_ATTEMPTS = 8;
const LEASE_MS = 60_000;
const BASE_RETRY_MS = 5_000;
const MAX_RETRY_MS = 15 * 60_000;
const FINAL_CONFIRMATION_RECHECK_MS = 5_000;

@Injectable()
export class PaymentReconciliationService {
  constructor(
    private readonly database: DatabaseService,
    @Inject(PAYMENT_PROVIDER)
    private readonly paymentProvider: PaymentProvider,
  ) {}

  async processDueEvents(batchSize = 20): Promise<number> {
    const limit = Number.isInteger(batchSize) ? Math.min(Math.max(batchSize, 1), 100) : 20;
    const now = new Date();

    const claimed = await this.database.db.transaction(async (tx) => {
      const due = await tx.select().from(paymentProviderEventInbox).where(or(
        eq(paymentProviderEventInbox.processingStatus, "RECEIVED"),
        and(
          eq(paymentProviderEventInbox.processingStatus, "RETRY_WAIT"),
          or(
            isNull(paymentProviderEventInbox.nextAttemptAt),
            lte(paymentProviderEventInbox.nextAttemptAt, now),
          ),
        ),
        and(
          eq(paymentProviderEventInbox.processingStatus, "PROCESSING"),
          or(
            isNull(paymentProviderEventInbox.processingLeaseUntil),
            lte(paymentProviderEventInbox.processingLeaseUntil, now),
          ),
        ),
      )).orderBy(asc(paymentProviderEventInbox.receivedAt))
        .limit(limit)
        .for("update", { skipLocked: true });

      const result: Array<{
        event: typeof paymentProviderEventInbox.$inferSelect;
        claimToken: string;
      }> = [];
      for (const row of due) {
        const claimToken = randomUUID();
        const [updated] = await tx.update(paymentProviderEventInbox).set({
          processingStatus: "PROCESSING",
          attemptCount: sql`${paymentProviderEventInbox.attemptCount} + 1`,
          processingLeaseUntil: new Date(now.getTime() + LEASE_MS),
          processingClaimToken: claimToken,
          nextAttemptAt: null,
          lastErrorCode: null,
        }).where(eq(paymentProviderEventInbox.id, row.id)).returning();
        if (updated) result.push({ event: updated, claimToken });
      }
      return result;
    });

    for (const claim of claimed) {
      const { event, claimToken } = claim;
      try {
        await this.processClaimedEvent(event, claimToken);
      } catch {
        await this.scheduleRetry(event.id, event.attemptCount, claimToken, "PROCESSING_ERROR");
      }
    }
    return claimed.length;
  }

  private async processClaimedEvent(
    event: typeof paymentProviderEventInbox.$inferSelect,
    claimToken: string,
  ): Promise<void> {
    const [intent] = await this.database.db.select({
      id: paymentIntents.id,
      roomId: paymentIntents.roomId,
      provider: paymentIntents.provider,
      providerReference: paymentIntents.providerReference,
      status: paymentIntents.status,
      totalAmount: paymentIntents.totalAmount,
      currency: paymentIntents.currency,
    }).from(paymentIntents).where(and(
      eq(paymentIntents.provider, event.provider),
      eq(paymentIntents.providerReference, event.providerReference),
    )).limit(1);

    if (!intent) {
      await this.markManualReview(event.id, claimToken, "INTENT_NOT_FOUND");
      return;
    }

    if (event.amount !== intent.totalAmount || event.currency !== intent.currency) {
      await this.markManualReview(event.id, claimToken, "WEBHOOK_AMOUNT_MISMATCH");
      return;
    }

    let observation: ProviderStatusObservation;
    try {
      observation = await this.paymentProvider.getPaymentStatus(event.providerReference);
    } catch {
      await this.scheduleRetry(event.id, event.attemptCount, claimToken, "PROVIDER_LOOKUP_FAILED");
      return;
    }

    if (
      observation.providerReference !== event.providerReference ||
      observation.amount !== intent.totalAmount ||
      observation.currency !== intent.currency ||
      !Number.isSafeInteger(observation.amount) ||
      !Number.isFinite(observation.observedAt.getTime())
    ) {
      await this.markManualReview(event.id, claimToken, "PROVIDER_RECONCILIATION_MISMATCH");
      return;
    }

    if (observation.status === "PENDING") {
      if (intent.status !== "PENDING") {
          await this.markManualReview(event.id, claimToken, "PROVIDER_STATUS_REGRESSION");
        } else {
          await this.scheduleRetry(event.id, event.attemptCount, claimToken, "PROVIDER_PENDING");
      }
      return;
    }

    await this.applyAuthoritativeObservation(event.id, intent.id, observation, claimToken);
  }

  private async applyAuthoritativeObservation(
    inboxId: string,
      intentId: string,
      observation: ProviderStatusObservation,
      claimToken: string,
    ): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      const [inbox] = await tx.select().from(paymentProviderEventInbox)
          .where(eq(paymentProviderEventInbox.id, inboxId)).limit(1).for("update");
        if (
          !inbox ||
          inbox.processingStatus !== "PROCESSING" ||
          inbox.processingClaimToken !== claimToken ||
          !inbox.processingLeaseUntil ||
          inbox.processingLeaseUntil.getTime() <= Date.now()
        ) return;

      const [intentSnapshot] = await tx.select({ roomId: paymentIntents.roomId })
        .from(paymentIntents).where(eq(paymentIntents.id, intentId)).limit(1);
      if (!intentSnapshot) {
        await tx.update(paymentProviderEventInbox).set({
          processingStatus: "MANUAL_REVIEW",
          processingLeaseUntil: null,
          processingClaimToken: null,
          nextAttemptAt: null,
          lastErrorCode: "INTENT_NOT_FOUND",
        }).where(eq(paymentProviderEventInbox.id, inboxId));
        return;
      }

      await tx.select({ id: rooms.id }).from(rooms)
        .where(eq(rooms.id, intentSnapshot.roomId)).limit(1).for("update");
      const [intent] = await tx.select().from(paymentIntents)
        .where(eq(paymentIntents.id, intentId)).limit(1).for("update");
      if (!intent) throw new Error("Payment intent disappeared during reconciliation.");

      const now = new Date();
      if (observation.status === "FAILED") {
        if (intent.status === "FAILED") {
          await this.markProcessedInTransaction(tx, inboxId, now);
          return;
        }
        if (!canTransitionPaymentIntent(intent.status as PaymentIntentStatus, "FAILED")) {
          await this.markManualInTransaction(tx, inboxId, "INVALID_FAILURE_TRANSITION");
          return;
        }

        await tx.update(paymentIntents).set({ status: "FAILED", updatedAt: now })
          .where(eq(paymentIntents.id, intent.id));
        await tx.insert(paymentIntentEvents).values({
          paymentIntentId: intent.id,
          roomId: intent.roomId,
          actorPrincipalId: null,
          eventType: "PAYMENT_PROVIDER_FAILED",
          fromStatus: intent.status,
          toStatus: "FAILED",
          metadata: { provider: intent.provider, providerEventId: inbox.providerEventId },
        });
        await this.markProcessedInTransaction(tx, inboxId, now);
        return;
      }

      if (observation.status !== "DETECTED") {
        await this.markManualInTransaction(tx, inboxId, "UNKNOWN_PROVIDER_STATUS");
        return;
      }

      if (intent.status === "PENDING") {
        await tx.update(paymentIntents).set({
          status: "DETECTED",
          detectedAt: now,
          updatedAt: now,
        }).where(eq(paymentIntents.id, intent.id));
        await tx.insert(paymentIntentEvents).values({
          paymentIntentId: intent.id,
          roomId: intent.roomId,
          actorPrincipalId: null,
          eventType: "PAYMENT_PROVIDER_DETECTED",
          fromStatus: "PENDING",
          toStatus: "DETECTED",
          metadata: { provider: intent.provider, providerEventId: inbox.providerEventId },
        });
        await tx.update(paymentProviderEventInbox).set({
          processingStatus: "RETRY_WAIT",
          processingLeaseUntil: null,
          processingClaimToken: null,
          nextAttemptAt: new Date(now.getTime() + FINAL_CONFIRMATION_RECHECK_MS),
          lastErrorCode: "AWAITING_FINAL_RECONCILIATION",
        }).where(eq(paymentProviderEventInbox.id, inboxId));
        return;
      }

      if (intent.status === "DETECTED") {
        if (!intent.detectedAt) {
          await this.markManualInTransaction(tx, inboxId, "DETECTED_TIMESTAMP_MISSING");
          return;
        }

        const earliestConfirmationAt = intent.detectedAt.getTime() + FINAL_CONFIRMATION_RECHECK_MS;
        if (
          now.getTime() < earliestConfirmationAt ||
          observation.observedAt.getTime() < earliestConfirmationAt
        ) {
          await tx.update(paymentProviderEventInbox).set({
            processingStatus: "RETRY_WAIT",
            processingLeaseUntil: null,
            processingClaimToken: null,
            nextAttemptAt: new Date(Math.max(
              earliestConfirmationAt,
              now.getTime() + BASE_RETRY_MS,
            )),
            lastErrorCode: "AWAITING_FINAL_RECONCILIATION",
          }).where(eq(paymentProviderEventInbox.id, inboxId));
          return;
        }

        if (!canTransitionPaymentIntent("DETECTED", "CONFIRMED")) {
          await this.markManualInTransaction(tx, inboxId, "INVALID_CONFIRMATION_TRANSITION");
          return;
        }
        await tx.update(paymentIntents).set({
          status: "CONFIRMED",
          confirmedAt: now,
          updatedAt: now,
        }).where(eq(paymentIntents.id, intent.id));
        await tx.insert(paymentIntentEvents).values({
          paymentIntentId: intent.id,
          roomId: intent.roomId,
          actorPrincipalId: null,
          eventType: "PAYMENT_CONFIRMED",
          fromStatus: "DETECTED",
          toStatus: "CONFIRMED",
          metadata: { provider: intent.provider, providerEventId: inbox.providerEventId },
        });
        await this.markProcessedInTransaction(tx, inboxId, now);
        return;
      }

      if (intent.status === "CONFIRMED") {
        await this.markProcessedInTransaction(tx, inboxId, now);
        return;
      }

      await this.markManualInTransaction(tx, inboxId, "INTENT_NOT_RECONCILABLE");
    });
  }

  private async scheduleRetry(
    inboxId: string,
    attemptCount: number,
    claimToken: string,
    errorCode: string,
  ): Promise<void> {
    if (attemptCount >= MAX_ATTEMPTS) {
      await this.markManualReview(inboxId, claimToken, "RETRY_LIMIT_REACHED");
      return;
    }
    const exponent = Math.min(Math.max(attemptCount - 1, 0), 8);
    const delay = Math.min(BASE_RETRY_MS * (2 ** exponent), MAX_RETRY_MS);
    await this.database.db.update(paymentProviderEventInbox).set({
          processingStatus: "RETRY_WAIT",
          processingLeaseUntil: null,
          processingClaimToken: null,
          nextAttemptAt: new Date(Date.now() + delay),
          lastErrorCode: errorCode,
        }).where(and(
          eq(paymentProviderEventInbox.id, inboxId),
          eq(paymentProviderEventInbox.processingStatus, "PROCESSING"),
          eq(paymentProviderEventInbox.processingClaimToken, claimToken),
          gt(paymentProviderEventInbox.processingLeaseUntil, new Date()),
        ));
      }

      private async markManualReview(
        inboxId: string,
        claimToken: string,
        errorCode: string,
      ): Promise<void> {
    await this.database.db.update(paymentProviderEventInbox).set({
          processingStatus: "MANUAL_REVIEW",
          processingLeaseUntil: null,
          processingClaimToken: null,
          nextAttemptAt: null,
          lastErrorCode: errorCode,
        }).where(and(
          eq(paymentProviderEventInbox.id, inboxId),
          eq(paymentProviderEventInbox.processingStatus, "PROCESSING"),
          eq(paymentProviderEventInbox.processingClaimToken, claimToken),
          gt(paymentProviderEventInbox.processingLeaseUntil, new Date()),
        ));
      }

  private async markManualInTransaction(tx: any, inboxId: string, errorCode: string): Promise<void> {
    await tx.update(paymentProviderEventInbox).set({
      processingStatus: "MANUAL_REVIEW",
      processingLeaseUntil: null,
      processingClaimToken: null,
      nextAttemptAt: null,
      lastErrorCode: errorCode,
    }).where(eq(paymentProviderEventInbox.id, inboxId));
  }

  private async markProcessedInTransaction(tx: any, inboxId: string, now: Date): Promise<void> {
    await tx.update(paymentProviderEventInbox).set({
      processingStatus: "PROCESSED",
      processingLeaseUntil: null,
      processingClaimToken: null,
      nextAttemptAt: null,
      lastErrorCode: null,
      processedAt: now,
    }).where(eq(paymentProviderEventInbox.id, inboxId));
  }
}