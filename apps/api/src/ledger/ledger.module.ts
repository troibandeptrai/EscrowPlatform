import { Module } from "@nestjs/common";
import { LedgerPostingService } from "./ledger-posting.service";
import { LedgerReversalService } from "./ledger-reversal.service";
import { PaymentLedgerBridge } from "./payment-ledger.bridge";

@Module({
  providers: [LedgerPostingService, LedgerReversalService, PaymentLedgerBridge],
  exports: [PaymentLedgerBridge],
})
export class LedgerModule {}
