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
  setupExpiresAt: string;
  joinCodeClaimedAt: string | null;
  codeReleasedAt: string | null;
}

export type ApiRoomDetail = ApiRoomSummary;

export interface ApiCreatedRoom {
  roomId: string;
  roomCode: string;
  status: RoomStatus;
  createdAt: string;
}