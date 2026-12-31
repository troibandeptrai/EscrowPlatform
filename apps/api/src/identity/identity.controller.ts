import { SetMetadata, Header, Controller, Get, Post, Req, Res } from "@nestjs/common";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { Public } from "../common/public.decorator";
import { IdentityService } from "./identity.service";
import { SESSION_COOKIE_NAME } from "./session-cookie";

@Controller("identity")
export class IdentityController {
  constructor(private readonly identity: IdentityService) {}

  @Post()
  @Public()
  async create(@Res({ passthrough: true }) response: Response) {
    const result = await this.identity.createAnonymousPrincipal();
    response.cookie(SESSION_COOKIE_NAME, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: result.expiresAt,
    });
    return { principalId: result.principalId, expiresAt: result.expiresAt.toISOString() };
  }

  @Get()
  @Header("Cache-Control","private, no-store")
  @SetMetadata("adminChallenge",true)
  current(@Req() request: AuthenticatedRequest) {
    return { principalId: request.auth!.principalId, accessLevel: request.auth!.accessLevel };
  }

  @Post("logout")
  @SetMetadata("adminChallenge",true)
  async logout(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    await this.identity.revokeSession(request.auth!.sessionId, request.auth!.accessLevel === "ADMIN" ? request.auth!.principalId : undefined);
    response.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });
    return { status: "ok" as const };
  }
}