import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { commands } from "./resolution.policy";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { EndUserOnlyGuard } from "../rooms/end-user-only.guard";
import { RoomMembershipGuard } from "../rooms/room-membership.guard";
import { ResolutionService } from "./resolution.service";

@Controller("rooms/:roomId/resolution")
@UseGuards(RoomMembershipGuard, EndUserOnlyGuard)
export class ResolutionController {
  constructor(private readonly resolutions: ResolutionService) {}

  @Get()
  async getCurrent(
    @Param("roomId") roomId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.resolutions.getCurrent(roomId, request.auth!.principalId);
  }

  @Post(["proposal", "respond", "cancel"])
  async mutate(
    @Param("roomId") roomId: string,
    @Headers("idempotency-key") key: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    if (!key || !/^[A-Za-z0-9._:-]{16,128}$/.test(key)) {
      throw new BadRequestException("Idempotency-Key không hợp lệ.");
    }
    const action = request.path.split("/").filter(Boolean).at(-1);
    const principal = request.auth!.principalId;
    if (action === "proposal") {
      const parsed = commands.proposal.safeParse(body);
      if (parsed.success) return this.resolutions.mutate(roomId, principal, { action, ...parsed.data }, key);
    } else if (action === "respond") {
      const parsed = commands.respond.safeParse(body);
      if (parsed.success) return this.resolutions.mutate(roomId, principal, { action, ...parsed.data }, key);
    } else if (action === "cancel") {
      const parsed = commands.cancel.safeParse(body);
      if (parsed.success) return this.resolutions.mutate(roomId, principal, { action, ...parsed.data }, key);
    }
    throw new BadRequestException("Yêu cầu không hợp lệ.");
  }
}
