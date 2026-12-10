import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { and, eq, gt, isNull } from "drizzle-orm";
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
    return true;
  }
}