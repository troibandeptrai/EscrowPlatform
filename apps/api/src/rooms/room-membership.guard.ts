import { CanActivate, ExecutionContext, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import { roomParticipants } from "../database/schema";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { parsePublicRoomId } from "./room-id";

@Injectable()
export class RoomMembershipGuard implements CanActivate {
  constructor(private readonly database: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const publicRoomId = request.params.roomId;
    if (typeof publicRoomId !== "string" || !request.auth?.principalId) {
      throw new NotFoundException("Không tìm thấy phòng hoặc bạn không có quyền truy cập.");
    }
    const roomId = parsePublicRoomId(publicRoomId);

    // Admin access is deliberately read-only. Future mutation routes
    // must use explicit action-specific authorization.
    if (request.auth.accessLevel === "ADMIN") {
      if (request.method !== "GET") {
        throw new ForbiddenException("Admin chỉ có quyền đọc phòng qua chính sách này.");
      }
      return true;
    }

    const [membership] = await this.database.db.select({ id: roomParticipants.id })
      .from(roomParticipants)
      .where(and(
        eq(roomParticipants.roomId, roomId),
        eq(roomParticipants.principalId, request.auth.principalId),
        eq(roomParticipants.isActive, true),
      ))
      .limit(1);
    if (!membership) {
      throw new NotFoundException("Không tìm thấy phòng hoặc bạn không có quyền truy cập.");
    }
    return true;
  }
}