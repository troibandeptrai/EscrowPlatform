import { Module } from "@nestjs/common";
import { EndUserOnlyGuard } from "../rooms/end-user-only.guard";
import { RoomMembershipGuard } from "../rooms/room-membership.guard";
import { FEE_QUOTE_PROVIDER, UnconfiguredFeeQuoteProvider } from "./fee-quote.provider";
import { MockPaymentProvider } from "./mock-payment.provider";
import { PaymentIntentController } from "./payment-intent.controller";
import { PaymentIntentService } from "./payment-intent.service";
import { PAYMENT_PROVIDER } from "./payment-provider";

@Module({
  controllers: [PaymentIntentController],
  providers: [
    PaymentIntentService,
    RoomMembershipGuard,
    EndUserOnlyGuard,
    { provide: FEE_QUOTE_PROVIDER, useClass: UnconfiguredFeeQuoteProvider },
    { provide: PAYMENT_PROVIDER, useClass: MockPaymentProvider },
  ],
})
export class PaymentsModule {}
