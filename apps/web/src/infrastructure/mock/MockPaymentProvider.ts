import type { MockPaymentScenario, PaymentGateway, CreatePaymentIntentCommand, PaymentIntentResult } from "@/application/ports/PaymentGateway";
import { createId } from "@/lib/ids";

/** Local-only adapter. It creates fake references and never contacts a bank. */
export class MockPaymentProvider implements PaymentGateway, MockPaymentScenario {
  async createIntent(command: CreatePaymentIntentCommand): Promise<PaymentIntentResult> {
    return {
      provider: "MOCK",
      reference: `MOCK-${command.roomCode}-${createId("pay")}`,
      status: "PENDING",
      createdAt: new Date().toISOString(),
    };
  }

  async confirmIncomingPayment(reference: string): Promise<{ detectedAt: string; confirmedAt: string }> {
    if (!reference.startsWith("MOCK-")) throw new Error("Mock provider chỉ nhận mã tham chiếu mô phỏng.");
    const detectedAt = new Date().toISOString();
    return { detectedAt, confirmedAt: new Date().toISOString() };
  }
}
