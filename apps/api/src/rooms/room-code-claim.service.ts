import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { createHmac, randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import {
  participantBankDestinations,
  roomParticipants,
  rooms,
} from "../database/schema";
import type { ClaimRoomCodeDto } from "./room-code-claim.dto";
import { encryptBankDestination } from "./bank-destination.crypto";
import { BankCatalogueService } from "./bank-catalogue.service";
import { toPublicRoomId } from "./room-id";
import { decryptParticipantPersonalData, encryptParticipantPersonalData } from "../common/personal-data.crypto";

const ROOM_UNAVAILABLE_MESSAGE =
  "Không tìm thấy phòng hoặc bạn không thể tham gia phòng này.";

const CLAIM_WINDOW_SECONDS = 15 * 60;
const PRINCIPAL_LIMIT = 5;
const NETWORK_LIMIT = 20;

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === "23505";
}

@Injectable()
export class RoomCodeClaimService {
  private readonly rateLimitSecret: string;
  private lastCleanupAt = 0;

  constructor(
    private readonly database: DatabaseService,
    private readonly bankCatalogue: BankCatalogueService,
  ) {
    const configuredSecret = process.env.ROOM_CODE_RATE_LIMIT_SECRET;

    if (
      process.env.NODE_ENV === "production"
      && (!configuredSecret || configuredSecret.length < 32)
    ) {
      throw new Error(
        "ROOM_CODE_RATE_LIMIT_SECRET must contain at least 32 characters in production.",
      );
    }

    this.rateLimitSecret =
      configuredSecret ?? "local-development-only-room-code-rate-limit-secret";
  }

  private hashBucket(kind: "principal" | "network", value: string): string {
    return createHmac("sha256", this.rateLimitSecret)
      .update(`${kind}:${value}`, "utf8")
      .digest("hex");
  }

  private async enforceRateLimits(
    principalId: string,
    remoteAddress: string,
  ): Promise<void> {
    const principalAllowed = await this.database.consumeRoomCodeClaimAttempt(
      this.hashBucket("principal", principalId),
      CLAIM_WINDOW_SECONDS,
      PRINCIPAL_LIMIT,
    );

    const networkAllowed = await this.database.consumeRoomCodeClaimAttempt(
      this.hashBucket("network", remoteAddress),
      CLAIM_WINDOW_SECONDS,
      NETWORK_LIMIT,
    );

    if (!principalAllowed || !networkAllowed) {
      throw new HttpException(
        "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (Date.now() - this.lastCleanupAt > 60 * 60 * 1000) {
      this.lastCleanupAt = Date.now();
      void this.database.pruneRoomCodeClaimRateLimits().catch(() => undefined);
    }
  }

  async preview(
    principalId: string,
    remoteAddress: string,
    roomCode: string,
  ) {
    // Preview and claim share the same principal/network buckets.
    // Alternating endpoints cannot bypass Room Code attempt limits.
    await this.enforceRateLimits(principalId, remoteAddress || "unknown");

    const now = new Date();

    const [room] = await this.database.db.select({
      id: rooms.id,
      creatorPrincipalId: rooms.creatorPrincipalId,
      code: rooms.code,
      status: rooms.status,
      amount: rooms.amount,
      terms: rooms.terms,
      createdAt: rooms.createdAt,
      setupExpiresAt: rooms.setupExpiresAt,
    }).from(rooms).where(and(
      eq(rooms.code, roomCode),
      eq(rooms.status, "WAITING_FOR_PARTICIPANT"),
      isNull(rooms.joinCodeClaimedAt),
      isNull(rooms.codeReleasedAt),
      gt(rooms.setupExpiresAt, now),
    )).limit(1);

    if (!room) {
      throw new NotFoundException(ROOM_UNAVAILABLE_MESSAGE);
    }

    const activeParticipants = await this.database.db.select({
      principalId: roomParticipants.principalId,
      id: roomParticipants.id,
      role: roomParticipants.role,
      encryptedPersonalDataPayload: roomParticipants.encryptedPersonalDataPayload,
      personalDataIv: roomParticipants.personalDataIv,
      personalDataAuthTag: roomParticipants.personalDataAuthTag,
    }).from(roomParticipants).where(and(
      eq(roomParticipants.roomId, room.id),
      eq(roomParticipants.isActive, true),
    ));

    if (
      activeParticipants.length !== 1 ||
      activeParticipants[0].principalId !== room.creatorPrincipalId ||
      activeParticipants[0].principalId === principalId ||
      (activeParticipants[0].role !== "BUYER" &&
        activeParticipants[0].role !== "SELLER")
    ) {
      throw new NotFoundException(ROOM_UNAVAILABLE_MESSAGE);
    }

    const creator = activeParticipants[0];
    const creatorPersonalData = decryptParticipantPersonalData(
      creator,
      room.id,
      creator.id,
    );

    // Explicit allowlist: never return phone numbers, principal IDs,
    // session information, or arbitrary database fields.
    return {
      roomId: toPublicRoomId(room.id),
      roomCode: room.code,
      status: room.status,
      amount: room.amount,
      terms: room.terms,
      creator: {
        displayName: creatorPersonalData.displayName,
        role: creator.role,
      },
      joiningRole: creator.role === "BUYER" ? "SELLER" : "BUYER",
      createdAt: room.createdAt.toISOString(),
      setupExpiresAt: room.setupExpiresAt.toISOString(),
    };
  }
  async claim(
    principalId: string,
    remoteAddress: string,
    input: ClaimRoomCodeDto,
  ) {
    await this.enforceRateLimits(principalId, remoteAddress || "unknown");

    const phoneDigits = input.phoneNumber.replace(/\D/g, "");
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      throw new NotFoundException(ROOM_UNAVAILABLE_MESSAGE);
    }

    const bankDestination = await this.bankCatalogue.validateDestination(input.bankDestination);
    const now = new Date();

    try {
      return await this.database.db.transaction(async (tx) => {
        // Serialize all claim attempts for this Room Code.
        const [room] = await tx
          .select({
            id: rooms.id,
            creatorPrincipalId: rooms.creatorPrincipalId,
            status: rooms.status,
            setupExpiresAt: rooms.setupExpiresAt,
            joinCodeClaimedAt: rooms.joinCodeClaimedAt,
          })
          .from(rooms)
          .where(and(
            eq(rooms.code, input.roomCode),
            isNull(rooms.codeReleasedAt),
          ))
          .limit(1)
          .for("update");

        if (
          !room
          || room.status !== "WAITING_FOR_PARTICIPANT"
          || room.joinCodeClaimedAt !== null
          || room.setupExpiresAt.getTime() <= now.getTime()
        ) {
          throw new NotFoundException(ROOM_UNAVAILABLE_MESSAGE);
        }

        const activeParticipants = await tx
          .select({
            principalId: roomParticipants.principalId,
            role: roomParticipants.role,
          })
          .from(roomParticipants)
          .where(and(
            eq(roomParticipants.roomId, room.id),
            eq(roomParticipants.isActive, true),
          ));

        // A claim is only valid when exactly the creator occupies one slot.
        if (activeParticipants.length !== 1) {
          throw new NotFoundException(ROOM_UNAVAILABLE_MESSAGE);
        }

        const creator = activeParticipants[0];

        if (
          creator.principalId !== room.creatorPrincipalId
          || creator.principalId === principalId
          || (creator.role !== "BUYER" && creator.role !== "SELLER")
        ) {
          throw new NotFoundException(ROOM_UNAVAILABLE_MESSAGE);
        }

        const joiningRole: "BUYER" | "SELLER" =
          creator.role === "BUYER" ? "SELLER" : "BUYER";

        // Mark the credential consumed in the same transaction as membership.
        const [claimMarker] = await tx
          .update(rooms)
          .set({ joinCodeClaimedAt: now, status: "WAITING_FOR_PAYMENT" })
          .where(and(
            eq(rooms.id, room.id),
            isNull(rooms.joinCodeClaimedAt),
            isNull(rooms.codeReleasedAt),
            eq(rooms.status, "WAITING_FOR_PARTICIPANT"),
            gt(rooms.setupExpiresAt, now),
          ))
          .returning({ id: rooms.id });

        if (!claimMarker) {
          throw new NotFoundException(ROOM_UNAVAILABLE_MESSAGE);
        }

        const participantId = randomUUID();
        const encryptedPersonalData = encryptParticipantPersonalData({
          displayName: input.displayName,
          phoneNumber: input.phoneNumber,
        }, room.id, participantId);
        const [participant] = await tx.insert(roomParticipants).values({
          id: participantId,
          roomId: room.id,
          principalId,
          role: joiningRole,
          ...encryptedPersonalData,
          phoneShareConsent: input.phoneShareConsent,
          termsAcceptedAt: now,
          isActive: true,
        }).returning({ id: roomParticipants.id });

        if (!participant) {
          throw new Error("Claimed participant membership could not be created.");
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
          role: joiningRole,
          joinedAt: now.toISOString(),
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new NotFoundException(ROOM_UNAVAILABLE_MESSAGE);
      }
      throw error;
    }
  }
}
