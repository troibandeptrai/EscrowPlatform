import {
  BadRequestException,
  Controller,
  HttpCode,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import type { RawBodyRequest } from "@nestjs/common";
import type { Request } from "express";
import { Public } from "../common/public.decorator";
import { PaymentWebhookService } from "./payment-webhook.service";

@Controller("webhooks/payment")
export class PaymentWebhookController {
  constructor(private readonly webhooks: PaymentWebhookService) {}

  @Post(":provider")
  @Public()
  @HttpCode(202)
  async receive(
    @Param("provider") provider: string,
    @Req() request: RawBodyRequest<Request>,
  ) {
    if (!request.rawBody || !Buffer.isBuffer(request.rawBody)) {
      throw new BadRequestException("Raw webhook body is unavailable.");
    }
    return this.webhooks.accept(provider, request.rawBody, request.headers);
  }
}