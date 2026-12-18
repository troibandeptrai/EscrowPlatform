import type { ParticipantRole } from "@/domain/models";
import { apiClient } from "@/infrastructure/http/api-client";

type Outcome = "COMPLETION" | "REFUND";
const statuses = ["PENDING", "DECLINED", "CANCELLED", "COMPLETION_READY", "REFUND_READY"] as const;

export interface ResolutionSnapshot {
  eligible: boolean;
  reason: string | null;
  currentUserRole: ParticipantRole;
  transactionAmount: number | null;
  refundAvailable: boolean;
  proposal: null | {
    id: string;
    type: Outcome;
    initiatorRole: ParticipantRole;
    status: (typeof statuses)[number];
    createdAt: string;
  };
}

export type ResolutionCommand =
  | { path: "proposal"; body: { type: Outcome } }
  | { path: "cancel"; body: { proposalId: string } }
  | { path: "respond"; body: { proposalId: string; decision: "ACCEPT" | "DECLINE" } };

function endpoint(roomId: string) {
  return `/rooms/${encodeURIComponent(roomId)}/resolution`;
}

export async function readResolution(roomId: string, role: ParticipantRole, amount: number) {
  const data = await apiClient.request<ResolutionSnapshot>(endpoint(roomId), {
    method: "GET", signal: AbortSignal.timeout(12_000),
  });
  const p = data.proposal;
  if (
    data.currentUserRole !== role ||
    typeof data.eligible !== "boolean" ||
    (data.eligible && (data.transactionAmount !== amount || typeof data.refundAvailable !== "boolean")) ||
    (p !== null && (
      typeof p.id !== "string" || !p.id ||
      !["BUYER", "SELLER"].includes(p.initiatorRole) ||
      !["REFUND", "COMPLETION"].includes(p.type) ||
      !statuses.includes(p.status) ||
      !Number.isFinite(Date.parse(p.createdAt)) ||
      (p.status.endsWith("_READY") && p.status !== `${p.type}_READY`)
    ))
  ) throw new Error("Dữ liệu đề xuất không khớp với phòng.");
  return data;
}

export function writeResolution(roomId: string, command: ResolutionCommand, key: string) {
  return apiClient.request<unknown>(`${endpoint(roomId)}/${command.path}`, {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: JSON.stringify(command.body),
    signal: AbortSignal.timeout(15_000),
  });
}
