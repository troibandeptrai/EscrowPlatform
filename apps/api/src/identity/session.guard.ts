import { traffic } from "./soc";
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ForbiddenException } from "@nestjs/common";
import { settings } from "./admin-policy";
import { sql, and, eq, gt, isNull } from "drizzle-orm";
import { createHash } from "node:crypto";
import { DatabaseService } from "../database/database.service";
import { browserSessions, principals } from "../database/schema";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { IS_PUBLIC_KEY } from "../common/public.decorator";
import { SESSION_COOKIE_NAME } from "./session-cookie";

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly database: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() === "http") {
      const response = context.switchToHttp().getResponse<import("express").Response>();
      response.once("finish", () => traffic.record(response.statusCode));
    }
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = request.cookies?.[SESSION_COOKIE_NAME];
    if (!token) throw new UnauthorizedException("Phiên đăng nhập không hợp lệ.");

    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const [session] = await this.database.db.select({
      id: browserSessions.id,
      principalId: browserSessions.principalId,
      accessLevel: principals.accessLevel,
    }).from(browserSessions).innerJoin(
      principals,
      eq(principals.id, browserSessions.principalId),
    ).where(and(
      eq(browserSessions.tokenHash, tokenHash),
      isNull(browserSessions.revokedAt),
      gt(browserSessions.expiresAt, new Date()),
    )).limit(1);

    if (!session) throw new UnauthorizedException("Phiên đăng nhập không hợp lệ.");
    request.auth = { principalId: session.principalId, sessionId: session.id, accessLevel: session.accessLevel as "USER" | "ADMIN" };
    if (session.accessLevel === "ADMIN") {
      const cfg = settings(session.principalId);
      if (cfg) {
        const grants = await this.database.db.execute(sql`
          SELECT 1 FROM admin_grants g JOIN browser_sessions s ON s.id=g.session_id
          WHERE g.session_id=${session.id} AND g.principal_id=${session.principalId}
          AND g.config_id=${cfg.version} AND g.role=${cfg.role} AND g.expires_at>now()
          AND s.token_hash=${tokenHash} AND s.revoked_at IS NULL AND s.expires_at>now()`);
        if (grants.rows.length) request.auth.adminRole = cfg.role;
      }
      if (!request.auth.adminRole && !this.reflector.get<boolean>("adminChallenge",context.getHandler()))
        throw new ForbiddenException("Cần xác thực quản trị.");
    }
    return true;
  }
}