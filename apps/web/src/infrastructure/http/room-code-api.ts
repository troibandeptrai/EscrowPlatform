import type {
  BankDestinationInput,
  ParticipantRole,
  RoomStatus,
  RoomTerms,
} from "@/domain/models";
import { apiClient } from "@/infrastructure/http/api-client";

const ROOM_CODE_PATTERN = /^LP-[A-Za-z0-9]{5}$/;
const ROOM_ID_PATTERN =
  /^room_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ROOM_STATUSES = new Set<RoomStatus>([
  "DRAFT",
  "WAITING_FOR_PARTICIPANT",
  "TERMS_PENDING",
  "WAITING_FOR_PAYMENT",
  "PAYMENT_DETECTED",
  "WAITING_FOR_DELIVERY",
  "INSPECTION",
  "OVERDUE",
  "DISPUTED",
  "REFUND_PENDING",
  "PAYOUT_PROCESSING",
  "COMPLETED",
  "EXPIRED",
  "CANCELLED",
]);

export interface ApiRoomCodePreview {
  roomId: string;
  roomCode: string;
  status: RoomStatus;
  amount: number;
  terms: RoomTerms;
  creator: {
    displayName: string;
    role: ParticipantRole;
  };
  joiningRole: ParticipantRole;
  createdAt: string;
  setupExpiresAt: string;
}

export interface ApiRoomClaimResult {
  roomId: string;
  role: ParticipantRole;
  joinedAt: string;
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (
    typeof value !== "object"
    || value === null
    || Array.isArray(value)
  ) {
    throw new Error(`Backend trả về ${label} không hợp lệ.`);
  }

  return value as Record<string, unknown>;
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Backend response thiếu ${label}.`);
  }

  return value;
}

function validDate(value: unknown, label: string): string {
  const result = requiredString(value, label);

  if (!Number.isFinite(Date.parse(result))) {
    throw new Error(`Backend trả về ${label} không hợp lệ.`);
  }

  return result;
}

function parsePreview(value: unknown): ApiRoomCodePreview {
  const record = asRecord(value, "Room Code preview");

  const roomId = requiredString(record.roomId, "roomId");
  if (!ROOM_ID_PATTERN.test(roomId)) {
    throw new Error("Room ID không đúng định dạng.");
  }

  const roomCode = requiredString(record.roomCode, "roomCode");
  if (!ROOM_CODE_PATTERN.test(roomCode)) {
    throw new Error("Room Code không đúng định dạng.");
  }

  const status = record.status;
  if (
    typeof status !== "string"
    || !ROOM_STATUSES.has(status as RoomStatus)
  ) {
    throw new Error("Backend trả về trạng thái phòng không hợp lệ.");
  }

  if (status !== "WAITING_FOR_PARTICIPANT") {
    throw new Error("Phòng không còn nhận người tham gia.");
  }

  const amount = record.amount;
  if (
    typeof amount !== "number"
    || !Number.isSafeInteger(amount)
    || amount <= 0
  ) {
    throw new Error("Backend trả về số tiền không hợp lệ.");
  }

  const rawTerms = asRecord(record.terms, "room terms");

  const title = requiredString(rawTerms.title, "terms.title");
  const description = requiredString(
    rawTerms.description,
    "terms.description",
  );
  const deliveryConditions = requiredString(
    rawTerms.deliveryConditions,
    "terms.deliveryConditions",
  );

  const deliveryPeriodHours = rawTerms.deliveryPeriodHours;
  const inspectionPeriodHours = rawTerms.inspectionPeriodHours;

  if (
    typeof deliveryPeriodHours !== "number"
    || !Number.isSafeInteger(deliveryPeriodHours)
    || deliveryPeriodHours < 1
  ) {
    throw new Error("Thời gian bàn giao không hợp lệ.");
  }

  if (
    typeof inspectionPeriodHours !== "number"
    || !Number.isSafeInteger(inspectionPeriodHours)
    || inspectionPeriodHours < 1
  ) {
    throw new Error("Thời gian kiểm tra không hợp lệ.");
  }

  const additionalTerms = rawTerms.additionalTerms ?? "";

  if (typeof additionalTerms !== "string") {
    throw new Error("Điều khoản bổ sung không hợp lệ.");
  }

  // Support either nested creator data or the equivalent
  // flattened fields. No principal/session data is consumed.
  const creatorRecord =
    typeof record.creator === "object" && record.creator !== null
      ? asRecord(record.creator, "creator")
      : {};

  const creatorName = requiredString(
    creatorRecord.displayName ?? record.creatorDisplayName,
    "creator.displayName",
  );

  const creatorRole =
    creatorRecord.role ?? record.creatorRole;

  if (creatorRole !== "BUYER" && creatorRole !== "SELLER") {
    throw new Error("Backend trả về vai trò người tạo không hợp lệ.");
  }
  const joiningRole = record.joiningRole;
  if (joiningRole !== "BUYER" && joiningRole !== "SELLER") {
    throw new Error("Backend không trả về vai trò participant sẽ claim.");
  }

  return {
    roomId,
    roomCode,
    status: status as RoomStatus,
    amount,
    terms: {
      title,
      description,
      amount,
      deliveryConditions,
      deliveryPeriodHours,
      inspectionPeriodHours,
      additionalTerms,
    },
    creator: {
      displayName: creatorName,
      role: creatorRole,
    },
    joiningRole,
    createdAt: validDate(record.createdAt, "createdAt"),
    setupExpiresAt: validDate(
      record.setupExpiresAt,
      "setupExpiresAt",
    ),
  };
}

function parseClaimResult(value: unknown): ApiRoomClaimResult {
  const record = asRecord(value, "claim response");

  const roomId = requiredString(record.roomId, "roomId");
  if (!ROOM_ID_PATTERN.test(roomId)) {
    throw new Error("Backend trả về Room ID không hợp lệ.");
  }

  const role = record.role;
  if (role !== "BUYER" && role !== "SELLER") {
    throw new Error("Backend trả về participant role không hợp lệ.");
  }

  return {
    roomId,
    role,
    joinedAt: validDate(record.joinedAt, "joinedAt"),
  };
}

class RoomCodeApi {
  async preview(roomCode: string): Promise<ApiRoomCodePreview> {
    if (!ROOM_CODE_PATTERN.test(roomCode)) {
      throw new Error("Room Code không đúng định dạng.");
    }

    const result = await apiClient.post<unknown>("/rooms/lookup", {
      roomCode,
    });

    return parsePreview(result);
  }

  async claim(input: {
    roomCode: string;
    displayName: string;
    phoneNumber: string;
    phoneShareConsent: boolean;
    bankDestination: BankDestinationInput;
  }): Promise<ApiRoomClaimResult> {
    // Deliberately do not accept roomId or role from the client.
    const result = await apiClient.post<unknown>("/rooms/claim", {
      roomCode: input.roomCode,
      displayName: input.displayName,
      phoneNumber: input.phoneNumber,
      phoneShareConsent: input.phoneShareConsent,
      termsAccepted: true,
      bankDestination: input.bankDestination,
    });

    return parseClaimResult(result);
  }
}

export const roomCodeApi = new RoomCodeApi();