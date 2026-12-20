import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import {
  participantBankDestinations,
  feeQuotes,
  proposals,
  paymentIntentResolutions,
  paymentIntentEvents,
  paymentIntents,
  paymentProviderEventInbox,
  roomParticipants,
  rooms,
} from "../database/schema";
import { assertBankDestinationIntegrity } from "../rooms/bank-destination.crypto";
import { assertRoomIdInput } from "../rooms/room-id";
import { randomUUID } from "node:crypto";
import { hashIdempotencyKey, requestHash, responseStatus, type Command } from "./resolution.policy";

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

const BLOCKED_ROOM_STATUSES = new Set(["EXPIRED", "CANCELLED", "COMPLETED", "DISPUTED"]);

@Injectable()
export class ResolutionService {
  constructor(private readonly database: DatabaseService) {}

  private present(row: typeof proposals.$inferSelect) {
    return {
      id: row.proposalId, type: row.kind, status: row.status,
      initiatorRole: row.initiatorRole, createdAt: row.createdAt.toISOString(),
    };
  }

  private async latest(tx: DatabaseTransaction, paymentIntentId: string) {
    const [row] = await tx.select().from(proposals).where(eq(proposals.paymentIntentId, paymentIntentId))
      .orderBy(desc(proposals.version)).limit(1);
    return row ?? null;
  }

  async getCurrent(publicRoomId: string, principalId: string) {
    return this.database.db.transaction(async tx => {
      const c = await this.loadContext(tx, publicRoomId, principalId, false);
      const legacy = c.intent && await this.getResolutionRow(tx, c.intent.id);
      const reason = BLOCKED_ROOM_STATUSES.has(c.roomStatus) ? "ROOM_CLOSED"
        : legacy ? "LEGACY_REVIEW"
        : !c.intent ? "PAYMENT_NOT_CONFIRMED"
        : !c.paymentEvidenceVerified ? "PAYMENT_EVIDENCE_UNVERIFIED" : null;
      const row = c.intent && await this.latest(tx, c.intent.id);
      return {
        eligible: !reason, reason, currentUserRole: c.actor.role,
        transactionAmount: c.intent?.transactionAmount ?? null,
        refundAvailable: !reason && !!c.buyer && await this.hasIntegrityProtectedBuyerDestination(tx, c.roomId, c.buyer.id),
        proposal: row ? this.present(row) : null,
      };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }

  async mutate(publicRoomId: string, principalId: string, command: Command, key: string) {
    return this.database.db.transaction(async tx => {
      // Serialize all actions, including the very first proposal, on the same room.
      const c = await this.loadContext(tx, publicRoomId, principalId, true);
      const { intent, buyer, seller, actor, roomId } = c;
      if (!intent || !buyer || !seller || !c.paymentEvidenceVerified || BLOCKED_ROOM_STATUSES.has(c.roomStatus)
          || await this.getResolutionRow(tx, intent.id)) {
        throw new ConflictException("Giao dịch chưa đủ điều kiện xử lý.");
      }
      const keyHash = hashIdempotencyKey(key);
      const digest = requestHash(command);
      const [saved] = await tx.select().from(proposals).where(and(
        eq(proposals.paymentIntentId, intent.id), eq(proposals.actorId, principalId), eq(proposals.keyHash, keyHash),
      )).limit(1);
      if (saved) {
        if (saved.requestHash !== digest) throw new ConflictException("Khóa đã dùng cho yêu cầu khác.");
        return this.present(saved);
      }
      const prior = await this.latest(tx, intent.id);
      const base = {
        roomId, paymentIntentId: intent.id, buyerId: buyer.id, sellerId: seller.id,
        actorId: principalId, version: (prior?.version ?? 0) + 1, keyHash, requestHash: digest,
      };
      let next: typeof proposals.$inferInsert;
      if (command.action === "proposal") {
        if (prior && prior.status !== "CANCELLED" && prior.status !== "DECLINED") {
          throw new ConflictException("Đã có yêu cầu đang chờ hoặc đã được đồng ý.");
        }
        next = { ...base, proposalId: randomUUID(), kind: command.type, status: "PENDING", initiatorRole: actor.role };
      } else {
        if (!prior || prior.proposalId !== command.proposalId || prior.status !== "PENDING"
            || prior.buyerId !== buyer.id || prior.sellerId !== seller.id) {
          throw new ConflictException("Yêu cầu đã thay đổi. Hãy tải lại phòng.");
        }
        if ((actor.role === prior.initiatorRole) !== (command.action === "cancel")) {
          throw new ForbiddenException("Bạn không có quyền thực hiện thao tác này.");
        }
        next = { ...base, proposalId: prior.proposalId, kind: prior.kind, initiatorRole: prior.initiatorRole,
          status: responseStatus(prior.kind, command) };
      }
      if (next.kind === "REFUND" && (next.status === "PENDING" || next.status === "REFUND_READY")
          && !await this.hasIntegrityProtectedBuyerDestination(tx, roomId, buyer.id)) {
        throw new ConflictException("Không xác minh được tài khoản nhận hoàn tiền của người mua.");
      }
      const [event] = await tx.insert(proposals).values(next).returning();
      return this.present(event);
    });
  }

  private async loadContext(
    tx: DatabaseTransaction,
    publicRoomId: string,
    principalId: string,
    lock: boolean,
  ): Promise<ResolutionContext> {
    const roomId = assertRoomIdInput(publicRoomId);
    const query = tx.select({ id: rooms.id, status: rooms.status, amount: rooms.amount }).from(rooms)
      .where(eq(rooms.id, roomId)).limit(1);
    const [room] = await (lock ? query.for("update") : query);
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

    const payments = tx.select().from(paymentIntents)
      .where(and(eq(paymentIntents.roomId, roomId), eq(paymentIntents.status, "CONFIRMED")));
    const intents = await (lock ? payments.for("update") : payments);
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
    const paymentEvidenceVerified = room.amount === intent.transactionAmount && await this.verifyPaymentEvidence(tx, intent);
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

    const [quote] = await tx.select().from(feeQuotes).where(eq(feeQuotes.id, intent.feeQuoteId)).limit(1);
    if (!quote || quote.roomId !== intent.roomId || quote.buyerParticipantId !== intent.buyerParticipantId
        || quote.termsFingerprint !== intent.termsFingerprint || quote.transactionAmount !== intent.transactionAmount
        || quote.feeAmount !== intent.feeAmount || quote.totalAmount !== intent.totalAmount
        || quote.currency !== intent.currency) return false;

    const confirmationEvents = await tx.select({
      metadata: paymentIntentEvents.metadata,
      fromStatus: paymentIntentEvents.fromStatus,
    }).from(paymentIntentEvents)
      .where(and(
        eq(paymentIntentEvents.paymentIntentId, intent.id),
        eq(paymentIntentEvents.roomId, intent.roomId),
        eq(paymentIntentEvents.eventType, "PAYMENT_CONFIRMED"),
        isNull(paymentIntentEvents.actorPrincipalId),
        eq(paymentIntentEvents.toStatus, "CONFIRMED"),
      ));
    if (confirmationEvents.length === 0) return false;

    const providerEventIds = confirmationEvents.map((event) => {
      const metadata = event.metadata as Record<string, unknown>;
      if (event.fromStatus !== "DETECTED" || metadata?.provider !== intent.provider) return null;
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
      eq(paymentProviderEventInbox.eventType, "PAYMENT_NOTIFICATION"),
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
}
