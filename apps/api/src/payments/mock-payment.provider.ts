import { Injectable } from "@nestjs/common";
import type {
  CreatePaymentRequestInput,
  PaymentProvider,
  PaymentRequestResult,
  ProviderStatusObservation,
} from "./payment-provider";

/**
 * Development-only adapter. It never observes a bank transfer and therefore
 * deliberately remains PENDING. There is no public endpoint to advance it.
 */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  async createPaymentRequest(
    input: CreatePaymentRequestInput,
  ): Promise<PaymentRequestResult> {
    return { providerReference: `mock:${input.paymentIntentId}` };
  }

  async getPaymentStatus(
    providerReference: string,
  ): Promise<ProviderStatusObservation> {
    if (!providerReference.startsWith("mock:")) {
      throw new Error("Unknown mock payment reference.");
    }

    return { status: "PENDING", observedAt: new Date() };
  }
}
