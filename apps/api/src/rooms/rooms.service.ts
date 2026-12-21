import { roomUnlocked } from "./room-access";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import {
  availableRoomCodes,
  paymentIntents,
  participantBankDestinations,
  roomParticipants,
  rooms,
} from "../database/schema";
import type { CreateRoomDto } from "./create-room.dto";
import { encryptBankDestination } from "./bank-destination.crypto";
import { BankCatalogueService } from "./bank-catalogue.service";
import { createRoomCode } from "./room-code";
import { decryptParticipantPersonalData, encryptParticipantPersonalData } from "../common/personal-data.crypto";
import { assertRoomIdInput, toPublicRoomId } from "./room-id";

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Injectable()
export class RoomsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly bankCatalogue: BankCatalogueService,
  ) {}

  async create(principalId: string, input: CreateRoomDto) {
    const phoneDigits = input.phoneNumber.replace(/\D/g, "");
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      throw new BadRequestException("Số điện thoại cần có từ 8 đến 15 chữ số.");
    }

    const bankDestination = await this.bankCatalogue.validateDestination(input.bankDestination);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await this.database.db.transaction(async (tx) => {
          const [pooled] = await tx.select({ code: availableRoomCodes.code })
            .from(availableRoomCodes)
            .orderBy(asc(availableRoomCodes.releasedAt))
            .limit(1)
            .for("update", { skipLocked: true });
          const createFreshUniqueCode = async (): Promise<string> => {
            for (let codeAttempt = 0; codeAttempt < 32; codeAttempt += 1) {
              const candidate = createRoomCode();
              const [collision] = await tx.select({ id: rooms.id }).from(rooms).where(and(
                eq(rooms.code, candidate),
                isNull(rooms.codeReleasedAt),
              )).limit(1);
              if (!collision) return candidate;
            }
            throw new Error("ROOM_CODE_COLLISION_RETRY");
          };

          let code: string;
          if (pooled) {
            const [activeCollision] = await tx.select({ id: rooms.id }).from(rooms).where(and(
              eq(rooms.code, pooled.code),
              isNull(rooms.codeReleasedAt),
            )).limit(1);
            await tx.delete(availableRoomCodes).where(eq(availableRoomCodes.code, pooled.code));
            code = activeCollision ? await createFreshUniqueCode() : pooled.code;
          } else {
            code = await createFreshUniqueCode();
          }

          const now = new Date();
          const roomId = randomUUID();
          const participantId = randomUUID();
          const terms = {
            title: input.title,
            description: input.description,
            additionalTerms: input.additionalTerms,
          };
          const encryptedPersonalData = encryptParticipantPersonalData({
            displayName: input.displayName,
            phoneNumber: input.phoneNumber,
          }, roomId, participantId);

          const [room] = await tx.insert(rooms).values({
            id: roomId,
            code,
            creatorPrincipalId: principalId,
            status: "WAITING_FOR_PARTICIPANT",
            amount: input.amount,
            terms,
            setupExpiresAt: new Date(now.getTime() + 60 * 60 * 1000),
          }).returning({ id: rooms.id, code: rooms.code, status: rooms.status, createdAt: rooms.createdAt });

          const [participant] = await tx.insert(roomParticipants).values({
            id: participantId,
            roomId: room.id,
            principalId,
            role: input.role,
            ...encryptedPersonalData,
            phoneShareConsent: input.phoneShareConsent,
            termsAcceptedAt: now,
          }).returning({ id: roomParticipants.id });

          if (!participant) {
            throw new Error("Room creator membership could not be created.");
          }

          const encryptedBankDestination = encryptBankDestination(
            bankDestination,
            room.id,
            participant.id,
          );
          await tx.insert(participantBankDestinations).values({
            roomId: room.id,
            participantId: participant.id,
            ...encryptedBankDestination,
          });

          return {
            roomId: toPublicRoomId(room.id),
            roomCode: room.code,
            status: room.status,
            createdAt: room.createdAt.toISOString(),
          };
        });
      } catch (error) {
        const retryable = isUniqueViolation(error)
          || (error instanceof Error && error.message === "ROOM_CODE_COLLISION_RETRY");
        if (retryable && attempt < 4) continue;
        if (retryable) throw new Error("Không thể cấp Room Code duy nhất sau nhiều lần thử.");
        throw error;
      }
    }
    throw new Error("Không thể tạo phòng.");
  }

  async listMine(
    principalId: string,
    accessLevel: "USER" | "ADMIN" = "USER",
  ) {
    const sharedFields = {
      roomId: rooms.id,
      endedAt: sql<Date | string | null>`CASE WHEN ${rooms.status} IN ('COMPLETED','EXPIRED','CANCELLED')
        THEN (SELECT t.posted_at FROM room_timeline t
          WHERE t.room_id=${rooms.id} AND t.kind='STATUS' AND t.body=${rooms.status}
            AND t.posted_at>=${rooms.createdAt} ORDER BY t.seq DESC LIMIT 1)
        ELSE NULL END`,
      roomCode: rooms.code,
      codeReleasedAt: rooms.codeReleasedAt,
      status: rooms.status,
      amount: rooms.amount,
      terms: rooms.terms,
      createdAt: rooms.createdAt,
      setupExpiresAt: rooms.setupExpiresAt,
      joinCodeClaimedAt: rooms.joinCodeClaimedAt,
    };

    if (accessLevel === "ADMIN") {
      const rows = await this.database.db.select({
        ...sharedFields,
        role: sql<"BUYER" | "SELLER" | null>`null`,
      }).from(rooms).where(sql`${rooms.status} <> 'DISPUTED'`).orderBy(desc(rooms.createdAt));

      return rows.map((row) => ({
        roomId: toPublicRoomId(row.roomId),
        roomCode: row.codeReleasedAt ? null : row.roomCode,
        status: row.status,
        amount: row.amount,
        role: null,
        endedAt: row.endedAt ? new Date(row.endedAt).toISOString() : null,
        terms: row.terms,
        createdAt: row.createdAt.toISOString(),
        setupExpiresAt: row.setupExpiresAt.toISOString(),
        joinCodeClaimedAt: row.joinCodeClaimedAt?.toISOString() ?? null,
        codeReleasedAt: row.codeReleasedAt?.toISOString() ?? null,
      }));
    }

    const rows = await this.database.db.select({
      ...sharedFields,
      role: roomParticipants.role,
    }).from(roomParticipants)
      .innerJoin(rooms, eq(roomParticipants.roomId, rooms.id))
      .where(and(
        eq(roomParticipants.principalId, principalId),
        eq(roomParticipants.isActive, true),
      ))
      .orderBy(desc(rooms.createdAt));

    return rows.map((row) => ({
      roomId: toPublicRoomId(row.roomId),
      roomCode: row.codeReleasedAt ? null : row.roomCode,
      status: row.status,
      amount: row.amount,
      role: row.role as "BUYER" | "SELLER",
      endedAt: row.endedAt ? new Date(row.endedAt).toISOString() : null,
      terms: row.terms,
      createdAt: row.createdAt.toISOString(),
      setupExpiresAt: row.setupExpiresAt.toISOString(),
      joinCodeClaimedAt: row.joinCodeClaimedAt?.toISOString() ?? null,
      codeReleasedAt: row.codeReleasedAt?.toISOString() ?? null,
    }));
  }
  async getMemberRoom(publicRoomId: string, principalId: string, isAdmin = false) {
    const roomId = assertRoomIdInput(publicRoomId);

    // MembershipGuard authorizes ordinary members before this method.
    // Admin read access is authorized by the same guard's explicit policy.
    // Closed room history remains readable by the authorized principal.
    const [room] = await this.database.db.select()
      .from(rooms)
      .where(eq(rooms.id, roomId))
      .limit(1);

    if (!room || (isAdmin && room.status === "DISPUTED")) {
      throw new NotFoundException("Không tìm thấy phòng hoặc bạn không có quyền truy cập.");
    }

    // Only a matching terminal event establishes the end time.
    let endedAt: string | null = null;
    if (["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status)) {
      const result = await this.database.db.execute<{ posted_at: Date | string }>(sql`
        SELECT posted_at FROM room_timeline
        WHERE room_id = ${roomId} AND kind = 'STATUS' AND body = ${room.status}
        ORDER BY seq DESC LIMIT 1
      `);
      const posted = result.rows[0]?.posted_at;
      if (posted && new Date(posted).getTime() >= room.createdAt.getTime()) {
        endedAt = new Date(posted).toISOString();
      }
    }

    const participants = await this.database.db.select({
      principalId: roomParticipants.principalId,
      role: roomParticipants.role,
      encryptedPersonalDataPayload: roomParticipants.encryptedPersonalDataPayload,
      personalDataIv: roomParticipants.personalDataIv,
      personalDataAuthTag: roomParticipants.personalDataAuthTag,
      id: roomParticipants.id,
      joinedAt: roomParticipants.joinedAt,
      termsAcceptedAt: roomParticipants.termsAcceptedAt,
    }).from(roomParticipants).where(and(
      eq(roomParticipants.roomId, roomId),
      eq(roomParticipants.isActive, true),
    )).orderBy(asc(roomParticipants.role));

    const participantSummaries = participants.map((participant) => {
      if (participant.role !== "BUYER" && participant.role !== "SELLER") {
        throw new Error("Room participant has an unsupported role.");
      }

      const personalData = decryptParticipantPersonalData(
        participant,
        roomId,
        participant.id,
      );
      return {
        role: participant.role,
        displayName: personalData.displayName,
        joinedAt: participant.joinedAt.toISOString(),
        termsAcceptedAt: participant.termsAcceptedAt?.toISOString() ?? null,
        termsAccepted: participant.termsAcceptedAt !== null,
        isCurrentUser: participant.principalId === principalId,
      };
    });

    // A display hint never grants access. Only roomUnlocked verifies confirmation.
    const [latest] = !isAdmin && ["WAITING_FOR_PAYMENT", "PAYMENT_DETECTED"].includes(room.status)
      ? await this.database.db.select({
          status: paymentIntents.status,
          expiresAt: paymentIntents.expiresAt,
        }).from(paymentIntents)
          .where(eq(paymentIntents.roomId, roomId))
          .orderBy(desc(paymentIntents.createdAt), desc(paymentIntents.id)).limit(1)
      : [];
    const paymentHint = !latest ? null
      : latest.status === "FAILED" || latest.status === "CANCELLED" ? "FAILED"
      : latest.status === "EXPIRED" ? "EXPIRED"
      : latest.status === "DETECTED" || latest.status === "CONFIRMED" ? "VERIFYING"
      : latest.expiresAt.getTime() <= Date.now() ? "EXPIRED" : "PENDING";
    return {
      paymentHint,
      roomId: toPublicRoomId(room.id),
      roomCode: room.codeReleasedAt ? null : room.code,
      status: room.status,
      amount: room.amount,
      terms: room.terms,
      createdAt: room.createdAt.toISOString(),
      setupExpiresAt: room.setupExpiresAt.toISOString(),
      joinCodeClaimedAt: room.joinCodeClaimedAt?.toISOString() ?? null,
      codeReleasedAt: room.codeReleasedAt?.toISOString() ?? null,
      endedAt,
      completedAt: room.status === "COMPLETED" ? endedAt : null,
      interactionAllowed: !isAdmin && await this.database.db.transaction(tx => roomUnlocked(tx, roomId, true)),
      participants: participantSummaries,
    };
  }
}
