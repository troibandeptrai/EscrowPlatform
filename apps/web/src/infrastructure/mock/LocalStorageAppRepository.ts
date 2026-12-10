import type { AppRepository } from "@/application/ports/AppRepository";
import type { DemoState, TransactionRoom } from "@/domain/models";
import { createRoomCode } from "@/lib/ids";
import { isValidRoomCode } from "@/lib/room-reference";

const STORAGE_KEY = "escrow-platform.demo.v2";
const LEGACY_STORAGE_KEY = "escrow-platform.demo.v1";

export class LocalStorageAppRepository implements AppRepository {
  async load(): Promise<DemoState | null> {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DemoState & {
        schemaVersion: number;
        rooms: Array<TransactionRoom & { invitationToken?: string }>;
        availableRoomCodes?: string[];
      };
      if (![1, 2].includes(parsed.schemaVersion) || !parsed.principal?.id
        || !Array.isArray(parsed.rooms) || !Array.isArray(parsed.participants)) return null;

      const activeCodes = new Set<string>();
      const availableCodes = Array.isArray(parsed.availableRoomCodes)
        ? [...new Set(parsed.availableRoomCodes.filter(isValidRoomCode))]
        : [];
      for (const room of parsed.rooms) {
        delete room.invitationToken;
        if (room.buyerParticipantId && room.sellerParticipantId && !room.joinCodeClaimedAt) {
          const claimant = parsed.participants.find((participant) =>
            participant.roomId === room.id && participant.principalId !== room.creatorPrincipalId,
          );
          room.joinCodeClaimedAt = claimant?.joinedAt ?? room.lastActivityAt;
        }
        if (["COMPLETED", "EXPIRED", "CANCELLED"].includes(room.status) && !room.codeReleasedAt) {
          room.codeReleasedAt = room.lastActivityAt || room.createdAt;
        }

        if (!/^LP-[A-Za-z0-9]{5}$/.test(room.code) || (!room.codeReleasedAt && activeCodes.has(room.code))) {
          room.code = createRoomCode(new Set([...activeCodes, ...availableCodes]));
        }
        if (room.codeReleasedAt) availableCodes.push(room.code);
        else activeCodes.add(room.code);
      }

      parsed.availableRoomCodes = [...new Set(availableCodes)].filter((code) => !activeCodes.has(code));
      parsed.schemaVersion = 2;
      return parsed as DemoState;
    } catch {
      return null;
    }
  }

  async save(state: DemoState): Promise<void> {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch (error) {
      throw new Error("Không thể lưu dữ liệu prototype trong localStorage.", { cause: error });
    }
  }

  async clear(): Promise<void> {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  }
}

export const appRepository = new LocalStorageAppRepository();