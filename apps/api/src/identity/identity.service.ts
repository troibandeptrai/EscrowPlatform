import { Injectable } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { sql, eq } from "drizzle-orm";
import { IdentityResult } from "./identity.types";
import { DatabaseService } from "../database/database.service";
import { browserSessions, principals } from "../database/schema";
import { SESSION_TTL_DAYS } from "./session-cookie";

@Injectable()
export class IdentityService {
  constructor(private readonly database: DatabaseService) {}

  async createAnonymousPrincipal(): Promise<IdentityResult> {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

    const created = await this.database.db.transaction(async (tx) => {
      const [principal] = await tx.insert(principals).values({}).returning({ id: principals.id });
      const [session] = await tx.insert(browserSessions).values({
        principalId: principal.id,
        tokenHash,
        expiresAt,
      }).returning({ id: browserSessions.id });
      return { principalId: principal.id, sessionId: session.id };
    });

    return { ...created, token, expiresAt };
  }

  async revokeSession(sessionId: string, adminId?: string): Promise<void> {
    const revokedAt = new Date();
    await this.database.db.transaction(async tx=>{
    await tx.update(browserSessions)
      .set({ revokedAt })
      .where(eq(browserSessions.id, sessionId));
    if(adminId) await tx.execute(sql`INSERT INTO admin_auth_events(principal_id,action) VALUES(${adminId},'LOGOUT')`);
    });
  }
}