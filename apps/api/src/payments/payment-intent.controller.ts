import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { EndUserOnlyGuard } from "../rooms/end-user-only.guard";
import { RoomMembershipGuard } from "../rooms/room-membership.guard";
import { PaymentIntentService } from "./payment-intent.service";

@Controller("rooms/:roomId/payment-intents")
@UseGuards(RoomMembershipGuard, EndUserOnlyGuard)
export class PaymentIntentController {
  constructor(private readonly paymentIntents: PaymentIntentService) {}

  @Post()
  async create(
    @Param("roomId") roomId: string,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    const normalizedKey = typeof idempotencyKey === "string"
      ? idempotencyKey.trim()
      : "";

    if (!/^[A-Za-z0-9._:-]{16,128}$/.test(normalizedKey)) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Idempotency-Key must contain 16 to 128 valid characters.",
      });
    }

    return this.paymentIntents.createForBuyer(
      roomId,
      request.auth!.principalId,
      normalizedKey,
    );
  }

  @Get("current")
  async getCurrent(
    @Param("roomId") roomId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.paymentIntents.getCurrent(
      roomId,
      request.auth!.principalId,
    );
  }
}
