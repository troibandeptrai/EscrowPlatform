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
import { z } from "zod";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { EndUserOnlyGuard } from "../rooms/end-user-only.guard";
import { RoomMembershipGuard } from "../rooms/room-membership.guard";
import { ResolutionService } from "./resolution.service";

const choiceSchema = z.object({
  choice: z.enum(["COMPLETION", "REFUND"]),
}).strict();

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

  @Post("choice")
  async setChoice(
    @Param("roomId") roomId: string,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const parsed = choiceSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Lựa chọn kết quả giao dịch không hợp lệ.",
        issues: parsed.error.issues,
      });
    }

    const normalizedKey = typeof idempotencyKey === "string" ? idempotencyKey.trim() : "";
    if (!/^[A-Za-z0-9._:-]{16,128}$/.test(normalizedKey)) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Idempotency-Key phải có từ 16 đến 128 ký tự hợp lệ.",
      });
    }

    return this.resolutions.setChoice(
      roomId,
      request.auth!.principalId,
      parsed.data.choice,
      normalizedKey,
    );
  }
}