import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { PaymentReconciliationService } from "./payment-reconciliation.service";

const INTERVAL_MS = 10_000;

@Injectable()
export class PaymentReconciliationWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentReconciliationWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly reconciliation: PaymentReconciliationService) {}

  onModuleInit(): void {
    if (process.env.NGUOITRUNGGIAN_DISABLE_PAYMENT_RECONCILIATION_WORKER === "true") return;
    this.timer = setInterval(() => void this.run(), INTERVAL_MS);
    this.timer.unref();
    void this.run();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const processed = await this.reconciliation.processDueEvents(20);
      if (processed > 0) this.logger.log(`Claimed ${processed} payment event(s) for reconciliation.`);
    } catch {
      this.logger.error("Payment reconciliation worker iteration failed.");
    } finally {
      this.running = false;
    }
  }
}