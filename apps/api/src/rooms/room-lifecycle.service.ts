import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { and, asc, eq, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import {
  paymentIntentEvents,
  paymentIntents,
  rooms,
} from "../database/schema";

const SWEEP_INTERVAL_MS = 15_000;
const SWEEP_BATCH_SIZE = 100;

@Injectable()
export class RoomLifecycleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RoomLifecycleService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly database: DatabaseService) {}

  onModuleInit(): void {
    // Run once on startup, then periodically. Multiple API instances are safe
    // because each batch uses row locks with SKIP LOCKED.
    this.runSweep();

    this.timer = setInterval(() => {
      this.runSweep();
    }, SWEEP_INTERVAL_MS);

    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private runSweep(): void {
    void this.expireOverdueSetupRooms()
      .then((count) => {
        if (count > 0) {
          this.logger.log(`Expired ${count} overdue setup room(s).`);
        }
      })
      .catch((error: unknown) => {
        if (process.env.NODE_ENV === "production") {
          this.logger.error("Room lifecycle processing failed.");
        } else {
          this.logger.error(
            error instanceof Error ? error.stack : String(error),
          );
        }
      });
  }

  async expireOverdueSetupRooms(): Promise<number> {
    if (this.running) return 0;
    this.running = true;

    try {
      const now = new Date();

      return await this.database.db.transaction(async (tx) => {
        // Repair rooms claimed by the earlier FE-3 implementation, which
        // consumed the Room Code but left the status at WAITING_FOR_PARTICIPANT.
        await tx.update(rooms)
          .set({ status: "WAITING_FOR_PAYMENT" })
          .where(and(
            eq(rooms.status, "WAITING_FOR_PARTICIPANT"),
            isNotNull(rooms.joinCodeClaimedAt),
            isNull(rooms.codeReleasedAt),
          ));



        const candidates = await tx.select({
          id: rooms.id,
        }).from(rooms).where(and(
          inArray(rooms.status, ["WAITING_FOR_PARTICIPANT", "TERMS_PENDING", "WAITING_FOR_PAYMENT"]),
          lte(rooms.setupExpiresAt, now),
          isNull(rooms.codeReleasedAt),
        )).orderBy(asc(rooms.setupExpiresAt))
          .limit(SWEEP_BATCH_SIZE)
          .for("update", { skipLocked: true });

        let expiredCount = 0;

        for (const candidate of candidates) {
          const detectedIntent = await tx.select({
            id: paymentIntents.id,
          }).from(paymentIntents).where(and(
            eq(paymentIntents.roomId, candidate.id),
            inArray(paymentIntents.status, ["DETECTED", "CONFIRMED"]),
          )).limit(1).for("update");

          if (detectedIntent.length > 0) continue;

          const updated = await tx.update(rooms)
            .set({ status: "EXPIRED" })
            .where(and(
              eq(rooms.id, candidate.id),
              inArray(rooms.status, ["WAITING_FOR_PARTICIPANT", "TERMS_PENDING", "WAITING_FOR_PAYMENT"]),
              lte(rooms.setupExpiresAt, now),
              isNull(rooms.codeReleasedAt),
            ))
            .returning({ id: rooms.id });

          if (updated.length > 0) {
            const intentsToExpire = await tx.select({
              id: paymentIntents.id,
              status: paymentIntents.status,
            }).from(paymentIntents).where(and(
              eq(paymentIntents.roomId, candidate.id),
              inArray(paymentIntents.status, ["CREATED", "PENDING"]),
            )).for("update");

            for (const intent of intentsToExpire) {
              const [expiredIntent] = await tx.update(paymentIntents)
                .set({
                  status: "EXPIRED",
                  updatedAt: now,
                })
                .where(and(
                  eq(paymentIntents.id, intent.id),
                  eq(paymentIntents.status, intent.status),
                ))
                .returning({ id: paymentIntents.id });

              if (!expiredIntent) continue;

              await tx.insert(paymentIntentEvents).values({
                paymentIntentId: intent.id,
                roomId: candidate.id,
                actorPrincipalId: null,
                eventType: "PAYMENT_INTENT_EXPIRED",
                fromStatus: intent.status,
                toStatus: "EXPIRED",
                metadata: { reason: "ROOM_SETUP_EXPIRED" },
              });
            }
          }

          expiredCount += updated.length;
        }

        return expiredCount;
      });
    } finally {
      this.running = false;
    }
  }
}
