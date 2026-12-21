import type {
  ParticipantRole,
  RoomStatus,
  RoomTerms,
} from "@/domain/models";

export interface ApiRoomSummary {
  roomId: string;
  roomCode: string | null;
  status: RoomStatus;
  amount: number;
  role: ParticipantRole | null;
  terms: RoomTerms;
  createdAt: string;
  endedAt?: string | null;
  setupExpiresAt: string;
  joinCodeClaimedAt: string | null;
  codeReleasedAt: string | null;
}

export interface ApiRoomParticipant {
  role: ParticipantRole;
  displayName: string;
  joinedAt: string;
  termsAcceptedAt: string | null;
  termsAccepted: boolean;
  isCurrentUser: boolean;
}

export interface ApiRoomDetail extends ApiRoomSummary {
  paymentHint?: "FAILED" | "EXPIRED" | "VERIFYING" | "PENDING" | null;
  interactionAllowed: boolean;
  completedAt: string | null;
  participants: ApiRoomParticipant[];
}

export interface ApiCreatedRoom {
  roomId: string;
  roomCode: string;
  status: RoomStatus;
  createdAt: string;
}