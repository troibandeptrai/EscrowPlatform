import type { BankDestinationInput, ParticipantRole } from "@/domain/models";
import { apiClient } from "@/infrastructure/http/api-client";

export interface BankDestinationSummary {
  bankCode: string;
  bankName: string;
  accountNumberMasked: string;
  accountHolderNameMasked: string;
  createdAt: string;
}

export interface MyBankDestinationResponse {
  roomId: string;
  role: ParticipantRole;
  destination: BankDestinationSummary | null;
  canAddDestination: boolean;
}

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

function parseSafeResponse(value: unknown): MyBankDestinationResponse {
  const record = asRecord(value, "bank destination");
  if (record.role !== "BUYER" && record.role !== "SELLER") {
    throw new Error("Backend trả về participant role không hợp lệ.");
  }
  if (typeof record.canAddDestination !== "boolean") {
    throw new Error("Backend trả về trạng thái bank destination không hợp lệ.");
  }

  let destination: BankDestinationSummary | null = null;
  if (record.destination !== null) {
    const raw = asRecord(record.destination, "bank destination summary");
    const forbidden = ["accountNumber", "accountHolderName", "encryptedPayload", "iv", "authTag"];
    if (forbidden.some((key) => Object.prototype.hasOwnProperty.call(raw, key))) {
      throw new Error("Backend đã trả về trường tài khoản ngân hàng nhạy cảm.");
    }
    const createdAt = requiredString(raw.createdAt, "destination.createdAt");
    if (!Number.isFinite(Date.parse(createdAt))) {
      throw new Error("Backend trả về thời gian lưu tài khoản không hợp lệ.");
    }
    destination = {
      bankCode: requiredString(raw.bankCode, "destination.bankCode"),
      bankName: requiredString(raw.bankName, "destination.bankName"),
      accountNumberMasked: requiredString(raw.accountNumberMasked, "destination.accountNumberMasked"),
      accountHolderNameMasked: requiredString(raw.accountHolderNameMasked, "destination.accountHolderNameMasked"),
      createdAt,
    };
  }

  return {
    roomId: requiredString(record.roomId, "roomId"),
    role: record.role,
    destination,
    canAddDestination: record.canAddDestination,
  };
}

class BankDestinationApi {
  async getMine(roomId: string): Promise<MyBankDestinationResponse> {
    const result = await apiClient.get<unknown>(
      `/rooms/${encodeURIComponent(roomId)}/bank-destination`,
    );
    return parseSafeResponse(result);
  }

  async createMine(
    roomId: string,
    input: BankDestinationInput,
  ): Promise<MyBankDestinationResponse> {
    const result = await apiClient.post<unknown>(
      `/rooms/${encodeURIComponent(roomId)}/bank-destination`,
      input,
    );
    return parseSafeResponse(result);
  }

  async updateMine(
    roomId: string,
    input: BankDestinationInput,
  ): Promise<MyBankDestinationResponse> {
    const result = await apiClient.request<unknown>(
      `/rooms/${encodeURIComponent(roomId)}/bank-destination`,
      {
        method: "PATCH",
        body: JSON.stringify(input),
      },
    );
    return parseSafeResponse(result);
  }
}

export const bankDestinationApi = new BankDestinationApi();
