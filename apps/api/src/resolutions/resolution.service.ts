import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, eq, inArray } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import {
  participantBankDestinations,
  paymentIntentResolutionEvents,
  paymentIntentResolutions,
  paymentIntentEvents,
  paymentIntents,
  paymentProviderEventInbox,
  roomParticipants,
  rooms,
} from "../database/schema";
import { assertBankDestinationIntegrity } from "../rooms/bank-destination.crypto";
import { assertRoomIdInput, toPublicRoomId } from "../rooms/room-id";
import {
  computeResolutionRequestHash,
  deriveResolution,
  hashIdempotencyKey,
  type ResolutionChoice,
} from "./resolution.policy";

type DatabaseTransaction = Parameters<Parameters<DatabaseService["db"]["transaction"]>[0]>[0];
type ParticipantRow = {
  id: string;
  principalId: string;
  role: string;
};

type ResolutionContext = {
  roomId: string;
  roomStatus: string;
  actor: ParticipantRow;
  buyer: ParticipantRow | null;
  seller: ParticipantRow | null;
  intent: typeof paymentIntents.$inferSelect | null;
  paymentEvidenceVerified: boolean;
};

const TERMINAL_ROOM_STATUSES = new Set(["EXPIRED", "CANCELLED", "COMPLETED"]);

@Injectable()
export class ResolutionService {
  constructor(private readonly database: DatabaseService) {}

  async getCurrent(publicRoomId: string, principalId: string) {
    return this.database.db.transaction(async (tx) => {
      const context = await this.loadContext(tx, publicRoomId, principalId);
      if (!context.buyer || !context.seller || !context.intent || !context.paymentEvidenceVerified) {
        return {
          roomId: toPublicRoomId(context.roomId),
          eligible: false,
          reason: !context.buyer || !context.seller
            ? "PARTICIPANTS_INCOMPLETE"
            : context.intent ? "PAYMENT_EVIDENCE_UNVERIFIED" : "PAYMENT_NOT_CONFIRMED",
          currentUserRole: context.actor.role,
          transactionAmount: null,
          currency: null,
          paymentConfirmedAt: null,
          refundAvailable: false,
          refundUnavailableReason: "PAYMENT_NOT_CONFIRMED",
          resolution: null,
        };
      }

      const resolution = await this.getResolutionRow(tx, context.intent.id);
      const refundDestination = await this.hasIntegrityProtectedBuyerDestination(
        tx,
        context.roomId,
        context.buyer.id,
      );

      return {
        roomId: toPublicRoomId(context.roomId),
        eligible: true,
        reason: null,
        currentUserRole: context.actor.role,
        transactionAmount: context.intent.transactionAmount,
        currency: context.intent.currency,
        paymentConfirmedAt: context.intent.confirmedAt?.toISOString() ?? null,
        refundAvailable: refundDestination,
        refundUnavailableReason: refundDestination ? null : "BUYER_BANK_DESTINATION_NOT_INTEGRITY_PROTECTED",
        resolution: resolution ? {
          status: resolution.status,
          outcome: resolution.outcome,
          version: resolution.version,
          buyerChoice: resolution.buyerChoice,
          sellerChoice: resolution.sellerChoice,
          createdAt: resolution.createdAt.toISOString(),
          updatedAt: resolution.updatedAt.toISOString(),
          resolvedAt: resolution.resolvedAt?.toISOString() ?? null,
        } : null,
      };
    });
  }

  async setChoice(
    publicRoomId: string,
    principalId: string,
    choice: ResolutionChoice,
    idempotencyKey: string,
  ) {
    return this.database.db.transaction(async (tx) => {
      const context = await this.loadContext(tx, publicRoomId, principalId);
      if (!context.buyer || !context.seller || !context.intent || !context.paymentEvidenceVerified) {
        throw new ConflictException("Cần đủ hai participant và bằng chứng thanh toán đã xác minh trước khi chọn kết quả giao dịch.");
      }
      if (TERMINAL_ROOM_STATUSES.has(context.roomStatus)) {
        throw new ConflictException("Phòng đã ở trạng thái kết thúc và không thể mở lại.");
      }
      if (choice === "REFUND") {
        const validDestination = await this.hasIntegrityProtectedBuyerDestination(
          tx,
          context.roomId,
          context.buyer.id,
        );
        if (!validDestination) {
          throw new ConflictException("Tài khoản nhận hoàn tiền của Buyer chưa có bằng chứng toàn vẹn hợp lệ. Không thể ghi nhận lựa chọn hoàn tiền.");
        }
      }

      let [resolution] = await tx.select().from(paymentIntentResolutions)
        .where(eq(paymentIntentResolutions.paymentIntentId, context.intent.id))
        .limit(1)
        .for("update");

      if (!resolution) {
        [resolution] = await tx.insert(paymentIntentResolutions).values({
          paymentIntentId: context.intent.id,
          roomId: context.roomId,
          buyerParticipantId: context.buyer.id,
          sellerParticipantId: context.seller.id,
          buyerChoice: null,
          sellerChoice: null,
          status: "PENDING",
          outcome: null,
          version: 0,
        }).returning();
      }
      if (!resolution) throw new Error("Resolution aggregate could not be created.");

      if (
        resolution.buyerParticipantId !== context.buyer.id
        || resolution.sellerParticipantId !== context.seller.id
        || resolution.roomId !== context.roomId
      ) {
        throw new ConflictException("Resolution participant binding does not match the active room members.");
      }

      const keyHash = hashIdempotencyKey(idempotencyKey);
      const requestHash = computeResolutionRequestHash({
        roomId: context.roomId,
        paymentIntentId: context.intent.id,
        participantId: context.actor.id,
        choice,
      });
      const [priorEvent] = await tx.select().from(paymentIntentResolutionEvents).where(and(
        eq(paymentIntentResolutionEvents.resolutionId, resolution.id),
        eq(paymentIntentResolutionEvents.actorParticipantId, context.actor.id),
        eq(paymentIntentResolutionEvents.idempotencyKeyHash, keyHash),
      )).limit(1);

      if (priorEvent) {
        if (priorEvent.requestHash !== requestHash) {
          throw new ConflictException("Idempotency-Key đã được dùng cho một lựa chọn khác.");
        }
        return this.getCurrentInTransaction(tx, context, resolution);
      }

      if (resolution.status !== "PENDING") {
        throw new ConflictException("Hai bên đã thống nhất kết quả. Không thể thay đổi lựa chọn sau khi phân giải.");
      }

      const previousChoice = context.actor.role === "BUYER"
        ? resolution.buyerChoice
        : resolution.sellerChoice;
      if (previousChoice === choice) {
        return this.getCurrentInTransaction(tx, context, resolution);
      }
      const buyerChoice = (context.actor.role === "BUYER" ? choice : resolution.buyerChoice) as ResolutionChoice | null;
      const sellerChoice = (context.actor.role === "SELLER" ? choice : resolution.sellerChoice) as ResolutionChoice | null;
      const derived = deriveResolution(buyerChoice, sellerChoice);
      const now = new Date();

      const [updated] = await tx.update(paymentIntentResolutions).set({
        buyerChoice,
        sellerChoice,
        status: derived.status,
        outcome: derived.outcome,
        version: resolution.version + 1,
        updatedAt: now,
        resolvedAt: derived.resolved ? now : null,
      }).where(and(
        eq(paymentIntentResolutions.id, resolution.id),
        eq(paymentIntentResolutions.version, resolution.version),
        eq(paymentIntentResolutions.status, "PENDING"),
      )).returning();

      if (!updated) {
        throw new ConflictException("Lựa chọn đã được cập nhật bởi một yêu cầu khác. Hãy tải lại trạng thái.");
      }

      await tx.insert(paymentIntentResolutionEvents).values({
        resolutionId: resolution.id,
        paymentIntentId: context.intent.id,
        roomId: context.roomId,
        actorParticipantId: context.actor.id,
        actorPrincipalId: principalId,
        actorRole: context.actor.role,
        version: updated.version,
        eventType: previousChoice === null ? "CHOICE_SET" : "CHOICE_CHANGED",
        choiceBefore: previousChoice,
        choiceAfter: choice,
        resultStatus: updated.status,
        resultOutcome: updated.outcome,
        idempotencyKeyHash: keyHash,
        requestHash,
      });

      return this.getCurrentInTransaction(tx, context, updated);
    });
  }

  private async loadContext(
    tx: DatabaseTransaction,
    publicRoomId: string,
    principalId: string,
  ): Promise<ResolutionContext> {
    const roomId = assertRoomIdInput(publicRoomId);
    const [room] = await tx.select({ id: rooms.id, status: rooms.status }).from(rooms)
      .where(eq(rooms.id, roomId)).limit(1).for("update");
    if (!room) throw new NotFoundException("Không tìm thấy phòng hoặc bạn không có quyền truy cập.");

    const participants = await tx.select({
      id: roomParticipants.id,
      principalId: roomParticipants.principalId,
      role: roomParticipants.role,
    }).from(roomParticipants).where(and(
      eq(roomParticipants.roomId, roomId),
      eq(roomParticipants.isActive, true),
    ));

    const actor = participants.find((item) => item.principalId === principalId);
    if (!actor) throw new NotFoundException("Không tìm thấy phòng hoặc bạn không có quyền truy cập.");
    if (participants.length > 2) {
      throw new ConflictException("Phòng có nhiều hơn hai participant đang hoạt động.");
    }
    const buyer = participants.find((item) => item.role === "BUYER") ?? null;
    const seller = participants.find((item) => item.role === "SELLER") ?? null;
    if (participants.length === 2 && (!buyer || !seller || buyer.id === seller.id)) {
      throw new ConflictException("Room membership không có đúng một Buyer và một Seller.");
    }
    if (actor.role !== "BUYER" && actor.role !== "SELLER") {
      throw new ForbiddenException("Chỉ Buyer và Seller được chọn kết quả giao dịch.");
    }
    if (!buyer || !seller) {
      return { roomId, roomStatus: room.status, actor, buyer, seller, intent: null, paymentEvidenceVerified: false };
    }

    const intents = await tx.select().from(paymentIntents)
      .where(eq(paymentIntents.roomId, roomId))
      .for("update");
    const confirmedIntents = intents.filter((item) => item.status === "CONFIRMED");
    if (confirmedIntents.length > 1) {
      throw new ConflictException("Phòng có nhiều Payment Intent đã xác nhận. Từ chối phân giải để cần kiểm tra thủ công.");
    }
    const intent = confirmedIntents[0] ?? null;
    if (!intent) {
      return { roomId, roomStatus: room.status, actor, buyer, seller, intent: null, paymentEvidenceVerified: false };
    }

    if (intent.buyerParticipantId !== buyer.id) {
      throw new ConflictException("Payment Intent Buyer binding does not match the active Buyer participant.");
    }
    const paymentEvidenceVerified = await this.verifyPaymentEvidence(tx, intent);
    return { roomId, roomStatus: room.status, actor, buyer, seller, intent, paymentEvidenceVerified };
  }

  private async verifyPaymentEvidence(
    tx: DatabaseTransaction,
    intent: typeof paymentIntents.$inferSelect,
  ): Promise<boolean> {
    if (
      intent.status !== "CONFIRMED"
      || !intent.confirmedAt
      || !intent.providerReference
      || !Number.isSafeInteger(intent.transactionAmount)
      || intent.transactionAmount <= 0
      || !Number.isSafeInteger(intent.feeAmount)
      || intent.feeAmount < 0
      || !Number.isSafeInteger(intent.totalAmount)
      || intent.totalAmount !== intent.transactionAmount + intent.feeAmount
      || intent.currency !== "VND"
    ) return false;

    const confirmationEvents = await tx.select({
      metadata: paymentIntentEvents.metadata,
      fromStatus: paymentIntentEvents.fromStatus,
    }).from(paymentIntentEvents)
      .where(and(
        eq(paymentIntentEvents.paymentIntentId, intent.id),
        eq(paymentIntentEvents.roomId, intent.roomId),
        eq(paymentIntentEvents.eventType, "PAYMENT_CONFIRMED"),
        eq(paymentIntentEvents.toStatus, "CONFIRMED"),
      ));
    if (confirmationEvents.length === 0) return false;

    const providerEventIds = confirmationEvents.map((event) => {
      const metadata = event.metadata as Record<string, unknown>;
      if (event.fromStatus !== "DETECTED" || metadata.provider !== intent.provider) return null;
      return typeof metadata.providerEventId === "string" ? metadata.providerEventId : null;
    }).filter((value): value is string => value !== null);
    if (providerEventIds.length === 0) return false;

    const inboxRows = await tx.select({
      providerEventId: paymentProviderEventInbox.providerEventId,
      amount: paymentProviderEventInbox.amount,
      currency: paymentProviderEventInbox.currency,
      processingStatus: paymentProviderEventInbox.processingStatus,
      processedAt: paymentProviderEventInbox.processedAt,
    }).from(paymentProviderEventInbox).where(and(
      eq(paymentProviderEventInbox.provider, intent.provider),
      eq(paymentProviderEventInbox.providerReference, intent.providerReference),
      eq(paymentProviderEventInbox.processingStatus, "PROCESSED"),
      inArray(paymentProviderEventInbox.providerEventId, providerEventIds),
    ));

    return inboxRows.some((row) =>
      row.processingStatus === "PROCESSED"
      && row.processedAt !== null
      && row.amount === intent.totalAmount
      && row.currency === intent.currency,
    );
  }

  private async hasIntegrityProtectedBuyerDestination(
    tx: DatabaseTransaction,
    roomId: string,
    buyerParticipantId: string,
  ): Promise<boolean> {
    const [destination] = await tx.select().from(participantBankDestinations).where(and(
      eq(participantBankDestinations.roomId, roomId),
      eq(participantBankDestinations.participantId, buyerParticipantId),
    )).limit(1);
    if (!destination) return false;
    try {
      assertBankDestinationIntegrity(destination, roomId, buyerParticipantId);
      return true;
    } catch {
      return false;
    }
  }

  private async getResolutionRow(tx: DatabaseTransaction, paymentIntentId: string) {
    const [resolution] = await tx.select().from(paymentIntentResolutions)
      .where(eq(paymentIntentResolutions.paymentIntentId, paymentIntentId)).limit(1);
    return resolution ?? null;
  }

  private async getCurrentInTransaction(
    tx: DatabaseTransaction,
    context: ResolutionContext,
    suppliedResolution?: typeof paymentIntentResolutions.$inferSelect,
  ) {
    const intent = context.intent;
    if (!intent || !context.buyer || !context.seller) {
      throw new ConflictException("Cần đủ hai participant và Payment Intent đã xác nhận.");
    }
    const resolution = suppliedResolution ?? await this.getResolutionRow(tx, intent.id);
    const refundAvailable = await this.hasIntegrityProtectedBuyerDestination(tx, context.roomId, context.buyer.id);
    return {
      roomId: toPublicRoomId(context.roomId),
      eligible: true,
      reason: null,
      currentUserRole: context.actor.role,
      transactionAmount: intent.transactionAmount,
      currency: intent.currency,
      paymentConfirmedAt: intent.confirmedAt?.toISOString() ?? null,
      refundAvailable,
      refundUnavailableReason: refundAvailable ? null : "BUYER_BANK_DESTINATION_NOT_INTEGRITY_PROTECTED",
      resolution: resolution ? {
        status: resolution.status,
        outcome: resolution.outcome,
        version: resolution.version,
        buyerChoice: resolution.buyerChoice,
        sellerChoice: resolution.sellerChoice,
        createdAt: resolution.createdAt.toISOString(),
        updatedAt: resolution.updatedAt.toISOString(),
        resolvedAt: resolution.resolvedAt?.toISOString() ?? null,
      } : null,
    };
  }
}