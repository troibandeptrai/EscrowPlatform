import { Injectable } from "@nestjs/common";
import { DatabaseService } from "../database/database.service";
import { adminAuditLogs } from "../database/schema";

@Injectable()
export class AdminAuditService {
  constructor(private readonly database: DatabaseService) {}

  async recordRoomList(adminPrincipalId: string): Promise<void> {
    await this.database.db.insert(adminAuditLogs).values({
      adminPrincipalId,
      action: "ROOM_LIST",
    });
  }

  async recordRoomRead(
    adminPrincipalId: string,
    roomId: string,
  ): Promise<void> {
    await this.database.db.insert(adminAuditLogs).values({
      adminPrincipalId,
      roomId,
      action: "ROOM_READ",
    });
  }
}