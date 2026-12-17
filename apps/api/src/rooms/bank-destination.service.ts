import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import {
  bankDestinationAuditLogs,
  paymentIntents,
  participantBankDestinations,
  roomParticipants,
  rooms,
} from "../database/schema";
import type { BankDestinationDto } from "./bank-destination.dto";
import {
  encryptBankDestination,
  toSafeBankDestination,
} from "./bank-destination.crypto";
import { assertRoomIdInput, toPublicRoomId } from "./room-id";
import { BankCatalogueService } from "./bank-catalogue.service";

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === "23505";
}

export function canUpdateBankDestination(
  roomStatus: string,
  creatorPrincipalId: string,
  principalId: string,
): boolean {
  return roomStatus === "WAITING_FOR_PARTICIPANT" && creatorPrincipalId === principalId;
}

@Injectable()
export class BankDestinationService {
  constructor(
    private readonly database: DatabaseService,
    private readonly bankCatalogue: BankCatalogueService,
  ) {}

  async getMine(publicRoomId: string, principalId: string) {
    const roomId = assertRoomIdInput(publicRoomId);
    const [row] = await this.database.db.select({
      participantId: roomParticipants.id,
      role: roomParticipants.role,
      creatorPrincipalId: rooms.creatorPrincipalId,
      status: rooms.status,
      destinationId: participantBankDestinations.id,
      bankCode: participantBankDestinations.bankCode,
      bankName: participantBankDestinations.bankName,
      encryptedPayload: participantBankDestinations.encryptedPayload,
      iv: participantBankDestinations.iv,
      authTag: participantBankDestinations.authTag,
      encryptionVersion: participantBankDestinations.encryptionVersion,
      createdAt: participantBankDestinations.createdAt,
    }).from(roomParticipants)
      .innerJoin(rooms, eq(roomParticipants.roomId, rooms.id))
      .leftJoin(
        participantBankDestinations,
        and(
          eq(participantBankDestinations.roomId, rooms.id),
          eq(participantBankDestinations.participantId, roomParticipants.id),
        ),
      )
      .where(and(
        eq(roomParticipants.roomId, roomId),
        eq(roomParticipants.principalId, principalId),
        eq(roomParticipants.isActive, true),
      ))
      .limit(1);

    if (!row) {
      throw new NotFoundException(
        "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
      );
    }

    const [paymentIntent] = await this.database.db.select({ id: paymentIntents.id })
      .from(paymentIntents)
      .where(eq(paymentIntents.roomId, roomId))
      .limit(1);

    const destination = row.destinationId
      ? toSafeBankDestination({
          bankCode: row.bankCode!,
          bankName: row.bankName!,
          encryptedPayload: row.encryptedPayload!,
          iv: row.iv!,
          authTag: row.authTag!,
          encryptionVersion: row.encryptionVersion ?? 1,
          createdAt: row.createdAt!,
        }, roomId, row.participantId)
      : null;

    const canAddDestination = !destination && !paymentIntent && (
      row.status === "WAITING_FOR_PAYMENT"
      || (
        row.status === "WAITING_FOR_PARTICIPANT"
        && row.creatorPrincipalId === principalId
      )
    );

    return {
      roomId: toPublicRoomId(roomId),
      role: row.role,
      destination,
      canAddDestination,
    };
  }

  async createForMine(
    publicRoomId: string,
    principalId: string,
    input: BankDestinationDto,
  ) {
    const roomId = assertRoomIdInput(publicRoomId);
    const bankDestination = await this.bankCatalogue.validateDestination(input);

    try {
      await this.database.db.transaction(async (tx) => {
        const [room] = await tx.select({
          id: rooms.id,
          creatorPrincipalId: rooms.creatorPrincipalId,
          status: rooms.status,
        }).from(rooms)
          .where(eq(rooms.id, roomId))
          .limit(1)
          .for("update");

        if (!room) {
          throw new NotFoundException(
            "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
          );
        }

        const [participant] = await tx.select({
          id: roomParticipants.id,
        }).from(roomParticipants).where(and(
          eq(roomParticipants.roomId, roomId),
          eq(roomParticipants.principalId, principalId),
          eq(roomParticipants.isActive, true),
        )).limit(1);

        if (!participant) {
          throw new NotFoundException(
            "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
          );
        }

        const allowed = room.status === "WAITING_FOR_PAYMENT"
          || (
            room.status === "WAITING_FOR_PARTICIPANT"
            && room.creatorPrincipalId === principalId
          );
        if (!allowed) {
          throw new BadRequestException(
            "Không thể bổ sung tài khoản ngân hàng ở trạng thái phòng hiện tại.",
          );
        }

        const [existingPaymentIntent] = await tx.select({ id: paymentIntents.id })
          .from(paymentIntents)
          .where(eq(paymentIntents.roomId, roomId))
          .limit(1)
          .for("update");
        if (existingPaymentIntent) {
          throw new ConflictException("Không thể bổ sung tài khoản ngân hàng sau khi Payment Intent đã được tạo.");
        }

        const [existing] = await tx.select({
          id: participantBankDestinations.id,
        }).from(participantBankDestinations).where(and(
          eq(participantBankDestinations.roomId, roomId),
          eq(participantBankDestinations.participantId, participant.id),
        )).limit(1);

        if (existing) {
          throw new ConflictException(
            "Tài khoản ngân hàng cho participant này đã được lưu và không thể thay đổi trong luồng hiện tại.",
          );
        }

        const encrypted = encryptBankDestination(bankDestination, roomId, participant.id);
        await tx.insert(participantBankDestinations).values({
          roomId,
          participantId: participant.id,
          ...encrypted,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          "Tài khoản ngân hàng cho participant này đã được lưu và không thể thay đổi trong luồng hiện tại.",
        );
      }
      throw error;
    }

    return this.getMine(publicRoomId, principalId);
  }

  async updateForMine(
    publicRoomId: string,
    principalId: string,
    input: BankDestinationDto,
  ) {
    const roomId = assertRoomIdInput(publicRoomId);
    const bankDestination = await this.bankCatalogue.validateDestination(input);

    await this.database.db.transaction(async (tx) => {
      // Lock the room first so destination updates serialize with room lifecycle changes.
      const [room] = await tx.select({
        id: rooms.id,
        creatorPrincipalId: rooms.creatorPrincipalId,
        status: rooms.status,
      }).from(rooms)
        .where(eq(rooms.id, roomId))
        .limit(1)
        .for("update");

      if (!room) {
        throw new NotFoundException(
          "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
        );
      }

      const [participant] = await tx.select({
        id: roomParticipants.id,
      }).from(roomParticipants).where(and(
        eq(roomParticipants.roomId, roomId),
        eq(roomParticipants.principalId, principalId),
        eq(roomParticipants.isActive, true),
      )).limit(1);

      if (!participant) {
        throw new NotFoundException(
          "Không tìm thấy phòng hoặc bạn không có quyền truy cập.",
        );
      }

      // Only the creator may change their destination before the second participant joins.
      const allowed = canUpdateBankDestination(
        room.status,
        room.creatorPrincipalId,
        principalId,
      );
      if (!allowed) {
        throw new ConflictException(
          "Không thể thay đổi tài khoản ngân hàng sau khi phòng rời trạng thái thiết lập hoặc chờ thanh toán.",
        );
      }

      const [existing] = await tx.select({
        id: participantBankDestinations.id,
      }).from(participantBankDestinations).where(and(
        eq(participantBankDestinations.roomId, roomId),
        eq(participantBankDestinations.participantId, participant.id),
      )).limit(1).for("update");

      if (!existing) {
        throw new NotFoundException(
          "Chưa có tài khoản ngân hàng để cập nhật.",
        );
      }

      const encrypted = encryptBankDestination(bankDestination, roomId, participant.id);
      const updated = await tx.update(participantBankDestinations)
        .set(encrypted)
        .where(and(
          eq(participantBankDestinations.id, existing.id),
          eq(participantBankDestinations.roomId, roomId),
          eq(participantBankDestinations.participantId, participant.id),
        ))
        .returning({ id: participantBankDestinations.id });

      if (updated.length !== 1) {
        throw new ConflictException(
          "Tài khoản ngân hàng đã thay đổi bởi một yêu cầu khác. Vui lòng tải lại phòng.",
        );
      }

      // Audit metadata intentionally excludes account details and cryptographic material.
      await tx.insert(bankDestinationAuditLogs).values({
        actorPrincipalId: principalId,
        roomId,
        participantId: participant.id,
        action: "BANK_DESTINATION_UPDATED",
      });
    });

    return this.getMine(publicRoomId, principalId);
  }
}
