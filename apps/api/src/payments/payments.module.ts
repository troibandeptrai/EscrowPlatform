import { Module } from "@nestjs/common";
import { EndUserOnlyGuard } from "../rooms/end-user-only.guard";
import { RoomMembershipGuard } from "../rooms/room-membership.guard";
import { FEE_QUOTE_PROVIDER, UnconfiguredFeeQuoteProvider } from "./fee-quote.provider";
import { MockPaymentProvider } from "./mock-payment.provider";
import { UnconfiguredPaymentProvider } from "./unconfigured-payment.provider";
import { MockHmacWebhookAdapter } from "./mock-hmac-webhook.adapter";
import { PaymentIntentController } from "./payment-intent.controller";
import { PaymentIntentService } from "./payment-intent.service";
import { PaymentWebhookController } from "./payment-webhook.controller";
import { PaymentWebhookService } from "./payment-webhook.service";
import { PaymentReconciliationService } from "./payment-reconciliation.service";
import { PaymentReconciliationWorker } from "./payment-reconciliation.worker";
import { PAYMENT_PROVIDER } from "./payment-provider";
import { PAYMENT_WEBHOOK_ADAPTERS } from "./payment-webhook.types";

@Module({
  controllers: [PaymentIntentController, PaymentWebhookController],
  providers: [
    PaymentIntentService,
    PaymentWebhookService,
    PaymentReconciliationService,
    PaymentReconciliationWorker,
    RoomMembershipGuard,
    EndUserOnlyGuard,
    MockPaymentProvider,
    UnconfiguredPaymentProvider,
    { provide: FEE_QUOTE_PROVIDER, useClass: UnconfiguredFeeQuoteProvider },
    {
      provide: PAYMENT_PROVIDER,
      inject: [MockPaymentProvider, UnconfiguredPaymentProvider],
      useFactory: (
        mockProvider: MockPaymentProvider,
        unconfiguredProvider: UnconfiguredPaymentProvider,
      ) => {
        if (
          (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") &&
          process.env.NGUOITRUNGGIAN_ENABLE_MOCK_PAYMENT_PROVIDER === "true"
        ) {
          return mockProvider;
        }
        return unconfiguredProvider;
      },
    },
    {
      provide: PAYMENT_WEBHOOK_ADAPTERS,
      useFactory: () => {
        if (
          process.env.NODE_ENV !== "test" ||
          process.env.NGUOITRUNGGIAN_ENABLE_TEST_WEBHOOKS !== "true"
        ) {
          return new Map();
        }
        return new Map([["mock", new MockHmacWebhookAdapter()]]);
      },
    },
  ],
})
export class PaymentsModule {}