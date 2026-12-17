import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, desc, eq, inArray } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import {
  feeQuotes,
  paymentIntentEvents,
  paymentIntents,
  roomParticipants,
  rooms,
} from "../database/schema";
import { assertRoomIdInput, toPublicRoomId } from "../rooms/room-id";
import {
  assertValidFeeQuote,
  computePaymentRequestFingerprint,
  computeTermsFingerprint,
  hashIdempotencyKey,
  assertSafePaymentEventMetadata,
} from "./payment-intent.policy";
import {
  FEE_QUOTE_PROVIDER,
  type FeeQuoteProvider,
} from "./fee-quote.provider";
import {
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from "./payment-provider";

const ACTIVE_STATUSES = ["CREATED", "PENDING", "DETECTED"] as const;
const CURRENCY = "VND" as const;
const PROVIDER = "mock" as const;

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === "23505";
}

type PublicPaymentIntent = {
  id: string;
  roomId: string;
  status: string;
  provider: string;
  transactionAmount: number;
  feeAmount: number;
  totalAmount: number;
  currency: string;
  expiresAt: string;
  createdAt: string;
};

@Injectable()
export class PaymentIntentService {
  constructor(
    private readonly database: DatabaseService,
    @Inject(FEE_QUOTE_PROVIDER)
    private readonly feeQuoteProvider: FeeQuoteProvider,
    @Inject(PAYMENT_PROVIDER)
    private readonly paymentProvider: PaymentProvider,
  ) {}

  private async expireOverduePendingIntent(
    roomId: string,
    principalId: string,
  ): Promise<void> {
    // Commit expiry separately so a later missing Fee Quote cannot roll it back.
    await this.database.db.transaction(async (tx) => {
      const [room] = await tx.select({ id: rooms.id }).from(rooms)
        .where(eq(rooms.id, roomId))
        .limit(1)
        .for("update");
      if (!room) {
        throw new NotFoundException(
          "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
        );
      }

      const [membership] = await tx.select({
        id: roomParticipants.id,
        role: roomParticipants.role,
      }).from(roomParticipants).where(and(
        eq(roomParticipants.roomId, roomId),
        eq(roomParticipants.principalId, principalId),
        eq(roomParticipants.isActive, true),
      )).limit(1);

      if (!membership) {
        throw new NotFoundException(
          "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
        );
      }
      if (membership.role !== "BUYER") {
        throw new ForbiddenException(
          "Chỉ Buyer được phép tạo yêu cầu thanh toán.",
        );
      }

      const [activeIntent] = await tx.select().from(paymentIntents)
        .where(and(
          eq(paymentIntents.roomId, roomId),
          inArray(paymentIntents.status, ["CREATED", "PENDING"]),
        ))
        .limit(1)
        .for("update");

      const now = new Date();
      if (!activeIntent || activeIntent.expiresAt.getTime() > now.getTime()) return;

      const [expiredIntent] = await tx.update(paymentIntents)
        .set({ status: "EXPIRED", updatedAt: now })
        .where(and(
          eq(paymentIntents.id, activeIntent.id),
          inArray(paymentIntents.status, ["CREATED", "PENDING"]),
        ))
        .returning({ id: paymentIntents.id });

      if (expiredIntent) {
        await tx.insert(paymentIntentEvents).values({
          paymentIntentId: activeIntent.id,
          roomId,
          actorPrincipalId: null,
          eventType: "PAYMENT_INTENT_EXPIRED",
          fromStatus: activeIntent.status,
          toStatus: "EXPIRED",
          metadata: assertSafePaymentEventMetadata({ reason: "FEE_QUOTE_EXPIRED" }),
        });
      }
    });
  }

  async createForBuyer(
    publicRoomId: string,
    principalId: string,
    idempotencyKey: string,
  ): Promise<PublicPaymentIntent> {
    const roomId = assertRoomIdInput(publicRoomId);
    const idempotencyKeyHash = hashIdempotencyKey(idempotencyKey);
    await this.expireOverduePendingIntent(roomId, principalId);

    try {
      return await this.database.db.transaction(async (tx) => {
        // The room lock serializes intent creation across API instances.
        const [room] = await tx.select({
          id: rooms.id,
          status: rooms.status,
          amount: rooms.amount,
          terms: rooms.terms,
        }).from(rooms)
          .where(eq(rooms.id, roomId))
          .limit(1)
          .for("update");

        if (!room) {
          throw new NotFoundException(
            "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
          );
        }

        const participants = await tx.select({
          id: roomParticipants.id,
          principalId: roomParticipants.principalId,
          role: roomParticipants.role,
          termsAcceptedAt: roomParticipants.termsAcceptedAt,
        }).from(roomParticipants).where(and(
          eq(roomParticipants.roomId, roomId),
          eq(roomParticipants.isActive, true),
        ));

        const requester = participants.find(
          (participant) => participant.principalId === principalId,
        );
        if (!requester) {
          throw new NotFoundException(
            "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
          );
        }
        if (requester.role !== "BUYER") {
          throw new ForbiddenException(
            "Chỉ Buyer được phép tạo yêu cầu thanh toán.",
          );
        }
        if (room.status !== "WAITING_FOR_PAYMENT") {
          throw new ConflictException(
            "Phòng chưa ở trạng thái chờ thanh toán.",
          );
        }

        const buyer = participants.find((participant) => participant.role === "BUYER");
        const seller = participants.find((participant) => participant.role === "SELLER");
        if (
          !buyer
          || buyer.principalId !== principalId
          || !seller
          || buyer.termsAcceptedAt === null
          || seller.termsAcceptedAt === null
        ) {
          throw new ConflictException(
            "Cả Buyer và Seller phải tham gia và xác nhận điều khoản trước khi tạo yêu cầu thanh toán.",
          );
        }

        if (!Number.isSafeInteger(room.amount) || room.amount <= 0) {
          throw new ConflictException(
            "Số tiền giao dịch không hợp lệ để tạo yêu cầu thanh toán.",
          );
        }

        // The current model has no termsVersion column. A canonical content
        // fingerprint binds this intent to the exact terms and room amount.
        const termsFingerprint = computeTermsFingerprint(room.terms, room.amount);
        const requestFingerprint = computePaymentRequestFingerprint({
          roomId,
          buyerParticipantId: buyer.id,
          termsFingerprint,
          transactionAmount: room.amount,
        });

        const [existingForKey] = await tx.select().from(paymentIntents).where(and(
          eq(paymentIntents.roomId, roomId),
          eq(paymentIntents.buyerParticipantId, buyer.id),
          eq(paymentIntents.idempotencyKeyHash, idempotencyKeyHash),
        )).limit(1);

        if (existingForKey) {
          if (existingForKey.requestHash !== requestFingerprint) {
            throw new ConflictException(
              "Idempotency-Key đã được dùng cho một nội dung yêu cầu khác.",
            );
          }
          return this.toPublicIntent(existingForKey);
        }
        const [confirmedIntent] = await tx.select({ id: paymentIntents.id })
          .from(paymentIntents)
          .where(and(
            eq(paymentIntents.roomId, roomId),
            eq(paymentIntents.status, "CONFIRMED"),
          ))
          .limit(1)
          .for("update");
        if (confirmedIntent) {
          throw new ConflictException(
            "Phòng đã có thanh toán được xác nhận. Không thể tạo Payment Intent mới.",
          );
        }

        const now = new Date();
        const [activeIntent] = await tx.select({ id: paymentIntents.id })
          .from(paymentIntents)
          .where(and(
            eq(paymentIntents.roomId, roomId),
            inArray(paymentIntents.status, [...ACTIVE_STATUSES]),
          ))
          .limit(1);

        if (activeIntent) {
          throw new ConflictException(
            "Phòng đã có một yêu cầu thanh toán đang hoạt động. Hãy đọc yêu cầu hiện tại trước khi tạo yêu cầu mới.",
          );
        }

        // The configured default provider intentionally fails closed. It does
        // not invent a fee or create a zero-fee payment request.
        const quote = await this.feeQuoteProvider.createQuote({
          roomId,
          buyerParticipantId: buyer.id,
          termsFingerprint,
          transactionAmount: room.amount,
          currency: CURRENCY,
        });
        assertValidFeeQuote(quote, room.amount, now);

        const [quoteRow] = await tx.insert(feeQuotes).values({
          roomId,
          buyerParticipantId: buyer.id,
          termsFingerprint,
          transactionAmount: quote.transactionAmount,
          feeAmount: quote.feeAmount,
          totalAmount: quote.totalAmount,
          currency: quote.currency,
          policyVersion: quote.policyVersion,
          expiresAt: quote.expiresAt,
        }).returning({ id: feeQuotes.id });

        if (!quoteRow) throw new Error("Fee quote persistence failed.");

        const [createdIntent] = await tx.insert(paymentIntents).values({
          roomId,
          buyerParticipantId: buyer.id,
          feeQuoteId: quoteRow.id,
          termsFingerprint,
          transactionAmount: quote.transactionAmount,
          feeAmount: quote.feeAmount,
          totalAmount: quote.totalAmount,
          currency: CURRENCY,
          provider: PROVIDER,
          status: "CREATED",
          idempotencyKeyHash,
          requestHash: requestFingerprint,
          expiresAt: quote.expiresAt,
        }).returning();

        if (!createdIntent) throw new Error("Payment intent persistence failed.");

        await tx.insert(paymentIntentEvents).values({
          paymentIntentId: createdIntent.id,
          roomId,
          actorPrincipalId: principalId,
          eventType: "PAYMENT_INTENT_CREATED",
          fromStatus: null,
          toStatus: "CREATED",
          metadata: assertSafePaymentEventMetadata({ provider: PROVIDER, currency: CURRENCY }),
        });

        // The only configured adapter is deterministic and local. A live
        // provider must use an outbox/saga; network I/O must not be added here.
        const providerRequest = await this.paymentProvider.createPaymentRequest({
          paymentIntentId: createdIntent.id,
          amount: quote.totalAmount,
          currency: CURRENCY,
          expiresAt: quote.expiresAt,
        });
        if (
          typeof providerRequest.providerReference !== "string"
          || providerRequest.providerReference.length < 1
          || providerRequest.providerReference.length > 128
        ) {
          throw new Error("Payment provider returned an invalid reference.");
        }

        const [pendingIntent] = await tx.update(paymentIntents)
          .set({
            providerReference: providerRequest.providerReference,
            status: "PENDING",
            updatedAt: new Date(),
          })
          .where(and(
            eq(paymentIntents.id, createdIntent.id),
            eq(paymentIntents.status, "CREATED"),
          ))
          .returning();

        if (!pendingIntent) {
          throw new ConflictException(
            "Không thể chuyển yêu cầu thanh toán sang trạng thái chờ xử lý.",
          );
        }

        await tx.insert(paymentIntentEvents).values({
          paymentIntentId: createdIntent.id,
          roomId,
          actorPrincipalId: principalId,
          eventType: "PAYMENT_REQUEST_CREATED",
          fromStatus: "CREATED",
          toStatus: "PENDING",
          metadata: assertSafePaymentEventMetadata({ provider: PROVIDER }),
        });

        return this.toPublicIntent(pendingIntent);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          "Phòng đã có yêu cầu thanh toán tương ứng hoặc Idempotency-Key bị trùng.",
        );
      }
      throw error;
    }
  }

  async getCurrent(
    publicRoomId: string,
    principalId: string,
  ): Promise<PublicPaymentIntent | null> {
    const roomId = assertRoomIdInput(publicRoomId);
    return this.database.db.transaction(async (tx) => {
      const [room] = await tx.select({ id: rooms.id }).from(rooms)
        .where(eq(rooms.id, roomId))
        .limit(1)
        .for("update");
      if (!room) {
        throw new NotFoundException(
          "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
        );
      }

      const [membership] = await tx.select({
        id: roomParticipants.id,
      }).from(roomParticipants).where(and(
        eq(roomParticipants.roomId, roomId),
        eq(roomParticipants.principalId, principalId),
        eq(roomParticipants.isActive, true),
      )).limit(1);

      if (!membership) {
        throw new NotFoundException(
          "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
        );
      }

      const [intent] = await tx.select().from(paymentIntents)
        .where(eq(paymentIntents.roomId, roomId))
        .orderBy(desc(paymentIntents.createdAt))
        .limit(1)
        .for("update");

      if (!intent) return null;

      const now = new Date();
      const canExpire = intent.status === "CREATED" || intent.status === "PENDING";
      if (canExpire && intent.expiresAt.getTime() <= now.getTime()) {
        const [expiredIntent] = await tx.update(paymentIntents)
          .set({ status: "EXPIRED", updatedAt: now })
          .where(and(
            eq(paymentIntents.id, intent.id),
            inArray(paymentIntents.status, ["CREATED", "PENDING"]),
          ))
          .returning();

        if (expiredIntent) {
          await tx.insert(paymentIntentEvents).values({
            paymentIntentId: intent.id,
            roomId,
            actorPrincipalId: null,
            eventType: "PAYMENT_INTENT_EXPIRED",
            fromStatus: intent.status,
            toStatus: "EXPIRED",
            metadata: assertSafePaymentEventMetadata({ reason: "FEE_QUOTE_EXPIRED" }),
          });
          return this.toPublicIntent(expiredIntent);
        }
      }

      return this.toPublicIntent(intent);
    });
  }

  private toPublicIntent(intent: {
    id: string;
    roomId: string;
    status: string;
    provider: string;
    transactionAmount: number;
    feeAmount: number;
    totalAmount: number;
    currency: string;
    expiresAt: Date;
    createdAt: Date;
  }): PublicPaymentIntent {
    return {
      id: intent.id,
      roomId: toPublicRoomId(intent.roomId),
      status: intent.status,
      provider: intent.provider,
      transactionAmount: intent.transactionAmount,
      feeAmount: intent.feeAmount,
      totalAmount: intent.totalAmount,
      currency: intent.currency,
      expiresAt: intent.expiresAt.toISOString(),
      createdAt: intent.createdAt.toISOString(),
    };
  }
}
