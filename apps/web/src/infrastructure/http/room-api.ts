import type { CreateRoomInput, RoomStatus, RoomTerms } from "@/domain/models";
import type {
  ApiCreatedRoom,
  ApiRoomDetail,
  ApiRoomParticipant,
  ApiRoomSummary,
} from "@/domain/api-room";
import { apiClient } from "@/infrastructure/http/api-client";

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

const ROOM_CODE_PATTERN = /^LP-[A-Za-z0-9]{5}$/;
const ROOM_ID_PATTERN =
  /^room_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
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

function isoDate(value: unknown, label: string): string {
  const result = requiredString(value, label);

  if (!Number.isFinite(Date.parse(result))) {
    throw new Error(`Backend trả về ${label} không phải ISO date hợp lệ.`);
  }

  return result;
}

function nullableIsoDate(value: unknown, label: string): string | null {
  if (value === null || value === undefined) return null;
  return isoDate(value, label);
}

function roomStatus(value: unknown): RoomStatus {
  if (typeof value !== "string" || !ROOM_STATUSES.has(value as RoomStatus)) {
    throw new Error("Backend trả về trạng thái phòng không được hỗ trợ.");
  }

  return value as RoomStatus;
}

function roomAmount(value: unknown): number {
  if (
    typeof value !== "number"
    || !Number.isSafeInteger(value)
    || value <= 0
  ) {
    throw new Error("Backend trả về số tiền giao dịch không hợp lệ.");
  }

  return value;
}

function roomTerms(value: unknown, amount: number): RoomTerms {
  const record = asRecord(value, "room terms");

  const title = requiredString(record.title, "terms.title");
  const description = requiredString(record.description, "terms.description");
  const deliveryConditions = requiredString(
    record.deliveryConditions,
    "terms.deliveryConditions",
  );

  const deliveryPeriodHours = record.deliveryPeriodHours;
  const inspectionPeriodHours = record.inspectionPeriodHours;
  const additionalTerms = record.additionalTerms;

  if (
    typeof deliveryPeriodHours !== "number"
    || !Number.isSafeInteger(deliveryPeriodHours)
    || deliveryPeriodHours < 1
  ) {
    throw new Error("Backend trả về thời gian bàn giao không hợp lệ.");
  }

  if (
    typeof inspectionPeriodHours !== "number"
    || !Number.isSafeInteger(inspectionPeriodHours)
    || inspectionPeriodHours < 1
  ) {
    throw new Error("Backend trả về thời gian kiểm tra không hợp lệ.");
  }

  if (typeof additionalTerms !== "string") {
    throw new Error("Backend trả về điều khoản bổ sung không hợp lệ.");
  }

  return {
    title,
    description,
    amount,
    deliveryConditions,
    deliveryPeriodHours,
    inspectionPeriodHours,
    additionalTerms,
  };
}

function roomCode(value: unknown): string | null {
  if (value === null) return null;

  if (typeof value !== "string" || !ROOM_CODE_PATTERN.test(value)) {
    throw new Error("Backend trả về Room Code không hợp lệ.");
  }

  return value;
}

function parseRoomSummary(value: unknown): ApiRoomSummary {
  const record = asRecord(value, "room summary");

  const amount = roomAmount(record.amount);
  const roleValue = record.role;

  if (
    roleValue !== null
    && roleValue !== "BUYER"
    && roleValue !== "SELLER"
  ) {
    throw new Error("Backend trả về participant role không hợp lệ.");
  }

  const roomId = requiredString(record.roomId, "roomId");
  if (!ROOM_ID_PATTERN.test(roomId)) {
    throw new Error("Backend trả về Room ID không đúng định dạng.");
  }

  return {
    roomId,
    roomCode: roomCode(record.roomCode),
    status: roomStatus(record.status),
    amount,
    role: roleValue,
    terms: roomTerms(record.terms, amount),
    createdAt: isoDate(record.createdAt, "createdAt"),
    setupExpiresAt: isoDate(record.setupExpiresAt, "setupExpiresAt"),
    joinCodeClaimedAt: nullableIsoDate(
      record.joinCodeClaimedAt,
      "joinCodeClaimedAt",
    ),
    codeReleasedAt: nullableIsoDate(
      record.codeReleasedAt,
      "codeReleasedAt",
    ),
  };
}

function parseRoomDetail(value: unknown): ApiRoomDetail {
  const record = asRecord(value, "room detail");
  const summary = parseRoomSummary({
    ...record,
    role: null,
  });

  if (!Array.isArray(record.participants) || record.participants.length < 1 || record.participants.length > 2) {
    throw new Error("Backend trả về danh sách thành viên không hợp lệ.");
  }

  const participants: ApiRoomParticipant[] = record.participants.map((value, index) => {
    const participant = asRecord(value, `participant ${index + 1}`);
    const role = participant.role;

    if (role !== "BUYER" && role !== "SELLER") {
      throw new Error("Backend trả về vai trò thành viên không hợp lệ.");
    }

    if (typeof participant.isCurrentUser !== "boolean") {
      throw new Error("Backend trả về cờ thành viên hiện tại không hợp lệ.");
    }

    if (typeof participant.termsAccepted !== "boolean") {
      throw new Error("Backend trả về trạng thái đồng ý điều kiện không hợp lệ.");
    }

    return {
      role,
      displayName: requiredString(participant.displayName, `participants[${index}].displayName`),
      joinedAt: isoDate(participant.joinedAt, `participants[${index}].joinedAt`),
      termsAcceptedAt: nullableIsoDate(participant.termsAcceptedAt, `participants[${index}].termsAcceptedAt`),
      termsAccepted: participant.termsAccepted,
      isCurrentUser: participant.isCurrentUser,
    };
  });

  if (new Set(participants.map((participant) => participant.role)).size !== participants.length) {
    throw new Error("Backend trả về thành viên trùng vai trò.");
  }

  return {
    ...summary,
    participants,
  };
}

function parseCreatedRoom(value: unknown): ApiCreatedRoom {
  const record = asRecord(value, "create room response");
  const roomId = requiredString(record.roomId, "roomId");

  if (!ROOM_ID_PATTERN.test(roomId)) {
    throw new Error("Backend trả về Room ID không đúng định dạng.");
  }

  const code = roomCode(record.roomCode);
  if (!code) {
    throw new Error("Backend không cấp Room Code cho phòng mới.");
  }

  return {
    roomId,
    roomCode: code,
    status: roomStatus(record.status),
    createdAt: isoDate(record.createdAt, "createdAt"),
  };
}

class RoomApi {
  async create(input: CreateRoomInput): Promise<ApiCreatedRoom> {
    if (!input.bankDestination) {
      throw new Error("Cần nhập tài khoản ngân hàng riêng cho phòng giao dịch.");
    }
    const result = await apiClient.post<unknown>("/rooms", input);
    return parseCreatedRoom(result);
  }

  async listMine(): Promise<ApiRoomSummary[]> {
    const result = await apiClient.get<unknown>("/rooms");

    if (!Array.isArray(result)) {
      throw new Error("Backend trả về danh sách phòng không hợp lệ.");
    }

    return result.map(parseRoomSummary);
  }

  async getRoom(roomId: string): Promise<ApiRoomDetail> {
    if (!ROOM_ID_PATTERN.test(roomId)) {
      throw new Error("Room ID không đúng định dạng.");
    }

    const result = await apiClient.get<unknown>(
      `/rooms/${encodeURIComponent(roomId)}`,
    );

    return parseRoomDetail(result);
  }
}

export const roomsApi = new RoomApi();