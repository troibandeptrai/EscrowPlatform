import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type {
  CreatePaymentRequestInput,
  PaymentProvider,
  PaymentRequestResult,
  ProviderStatusObservation,
} from "./payment-provider";

@Injectable()
export class UnconfiguredPaymentProvider implements PaymentProvider {
  async createPaymentRequest(
    _input: CreatePaymentRequestInput,
  ): Promise<PaymentRequestResult> {
    throw new ServiceUnavailableException(
      "Payment provider is not configured. Payment requests are disabled.",
    );
  }

  async getPaymentStatus(
    _providerReference: string,
  ): Promise<ProviderStatusObservation> {
    throw new ServiceUnavailableException(
      "Payment provider is not configured. Status lookup is disabled.",
    );
  }
}