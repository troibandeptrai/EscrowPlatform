import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type {
  CreatePaymentRequestInput,
  PaymentProvider,
  PaymentRequestResult,
  ProviderStatusObservation,
} from "./payment-provider";

/** Development-only adapter. It never observes a real bank transfer. */
@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  private readonly observations = new Map<string, ProviderStatusObservation>();

  async createPaymentRequest(
    input: CreatePaymentRequestInput,
  ): Promise<PaymentRequestResult> {
    this.assertMockProviderEnabled();
    const providerReference = `mock:${input.paymentIntentId}`;
    this.observations.set(providerReference, {
      status: "PENDING",
      providerReference,
      amount: input.amount,
      currency: input.currency,
      observedAt: new Date(),
    });
    return { providerReference };
  }

  async getPaymentStatus(
    providerReference: string,
  ): Promise<ProviderStatusObservation> {
    this.assertMockProviderEnabled();
    if (!providerReference.startsWith("mock:")) {
      throw new Error("Unknown mock payment reference.");
    }
    const observation = this.observations.get(providerReference);
    if (!observation) throw new Error("Mock payment reference is not registered.");
    return { ...observation, observedAt: new Date() };
  }

  setTestObservationForDevelopment(input: {
    providerReference: string;
    status: "PENDING" | "DETECTED" | "FAILED";
    amount: number;
    currency: "VND";
  }): void {
    if (
      process.env.NODE_ENV !== "test" ||
      process.env.NGUOITRUNGGIAN_ENABLE_TEST_WEBHOOKS !== "true" ||
      process.env.NGUOITRUNGGIAN_ENABLE_MOCK_PAYMENT_PROVIDER !== "true"
    ) {
      throw new Error("Test observations are disabled.");
    }
    if (
      !input.providerReference.startsWith("mock:") ||
      !Number.isSafeInteger(input.amount) ||
      input.amount <= 0 ||
      input.currency !== "VND"
    ) {
      throw new Error("Invalid test provider observation.");
    }
        this.observations.set(input.providerReference, {
          status: input.status,
          providerReference: input.providerReference,
          amount: input.amount,
          currency: input.currency,
          observedAt: new Date(),
        });
      }

      private assertMockProviderEnabled(): void {
        if (
          (process.env.NODE_ENV !== "development" && process.env.NODE_ENV !== "test") ||
          process.env.NGUOITRUNGGIAN_ENABLE_MOCK_PAYMENT_PROVIDER !== "true"
        ) {
          throw new ServiceUnavailableException("Mock payment provider is disabled.");
        }
      }
    }