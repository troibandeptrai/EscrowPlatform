import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "express";

@Injectable()
export class RoomOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { headers } = context.switchToHttp().getRequest<Request>();
    const origin = headers.origin;
    // Non-browser clients may omit both headers. Session and role checks still apply.
    if (origin === undefined) {
      const site = headers["sec-fetch-site"];
      return site === undefined || site === "same-origin";
    }
    if (!origin || origin === "null") return false;
    return (process.env.FRONTEND_ORIGIN ?? "").split(",").some((value) => value.trim() === origin);
  }
}
