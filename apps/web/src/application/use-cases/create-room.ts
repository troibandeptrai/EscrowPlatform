import type { CreateRoomInput, Participant, RoomEvent, TransactionRoom } from "@/domain/models";
import { nextSequence } from "@/domain/rules";
import { estimatePrototypeFee } from "@/domain/policies/fee-policy";
import { createId, createInviteToken, createRoomCode } from "@/lib/ids";

export interface CreatedRoomAggregate {
  room: TransactionRoom;
  participant: Participant;
  events: RoomEvent[];
}

/**
 * Creates the complete room aggregate in one application operation.
 * The room is never persisted as a half-filled DRAFT from the UI wizard.
 */
export function createRoomAggregate(principalId: string, input: CreateRoomInput, now = new Date()): CreatedRoomAggregate {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new Error("Số tiền giao dịch phải là số nguyên dương hợp lệ.");
  }
  if (!Number.isSafeInteger(input.deliveryPeriodHours) || input.deliveryPeriodHours < 1) {
    throw new Error("Thời gian bàn giao phải là số giờ nguyên lớn hơn 0.");
  }
  if (!Number.isSafeInteger(input.inspectionPeriodHours) || input.inspectionPeriodHours < 1) {
    throw new Error("Thời gian kiểm tra phải là số giờ nguyên lớn hơn 0.");
  }
  if (!input.title.trim() || !input.description.trim() || !input.deliveryConditions.trim()) {
    throw new Error("Thiếu thông tin điều kiện giao dịch bắt buộc.");
  }
  if (!input.displayName.trim()) throw new Error("Tên hiển thị không được để trống.");
  const phoneDigits = input.phoneNumber.replace(/\D/g, "");
  if (phoneDigits.length < 8 || phoneDigits.length > 15) {
    throw new Error("Số điện thoại cần có từ 8 đến 15 chữ số.");
  }

  const roomId = createId("room");
  const participantId = createId("participant");
  const createdAt = now.toISOString();
  const setupExpiresAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const room: TransactionRoom = {
    id: roomId,
    code: createRoomCode(),
    invitationToken: createInviteToken(),
    creatorPrincipalId: principalId,
    status: "WAITING_FOR_PARTICIPANT",
    terms: {
      title: input.title.trim(),
      description: input.description.trim(),
      amount: input.amount,
      deliveryConditions: input.deliveryConditions.trim(),
      deliveryPeriodHours: input.deliveryPeriodHours,
      inspectionPeriodHours: input.inspectionPeriodHours,
      additionalTerms: input.additionalTerms.trim(),
    },
    termsVersion: 1,
    termsAcceptedBy: {
      BUYER: input.role === "BUYER" ? 1 : null,
      SELLER: input.role === "SELLER" ? 1 : null,
    },
    buyerParticipantId: input.role === "BUYER" ? participantId : undefined,
    sellerParticipantId: input.role === "SELLER" ? participantId : undefined,
    payment: {
      status: "NOT_STARTED",
      amount: input.amount,
      feeAmount: estimatePrototypeFee(input.amount),
      provider: "MOCK",
    },
    createdAt,
    setupExpiresAt,
    completionConsents: { BUYER: false, SELLER: false },
    extensionRequests: [],
    lastActivityAt: createdAt,
    isDemo: true,
  };

  const participant: Participant = {
    id: participantId,
    roomId,
    principalId,
    role: input.role,
    displayName: input.displayName.trim(),
    phoneNumber: input.phoneNumber.trim(),
    phoneShareConsent: input.phoneShareConsent,
    termsAcceptedVersion: 1,
    joinedAt: createdAt,
    isCurrentPrincipal: true,
  };

  const roleLabel = input.role === "BUYER" ? "Người mua" : "Người bán";
  const events: RoomEvent[] = [
    {
      id: createId("event"), roomId, type: "ROOM_CREATED", actorLabel: "Bot hệ thống",
      message: "Phòng giao dịch được tạo.", details: `Vai trò người tạo: ${roleLabel}.`,
      createdAt, sequence: nextSequence(roomId, [], []),
    },
    {
      id: createId("event"), roomId, type: input.role === "BUYER" ? "BUYER_JOINED" : "SELLER_JOINED", actorLabel: "Bot hệ thống",
      message: `${roleLabel} đã tham gia phòng.`, createdAt, sequence: 2,
    },
    {
      id: createId("event"), roomId, type: "TERMS_ISSUED", actorLabel: "Bot hệ thống",
      message: "Điều kiện giao dịch phiên bản 1 đã được công bố.", createdAt, sequence: 3,
    },
    {
      id: createId("event"), roomId, type: "TERMS_ACCEPTED", actorLabel: "Bot hệ thống",
      message: `${roleLabel} đã xác nhận điều kiện phiên bản 1.`, createdAt, sequence: 4,
    },
  ];

  return { room, participant, events };
}
