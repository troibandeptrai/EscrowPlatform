export const PAYMENT_PROVIDER = Symbol("PAYMENT_PROVIDER");

export interface CreatePaymentRequestInput {
  paymentIntentId: string;
  amount: number;
  currency: "VND";
  expiresAt: Date;
}

export interface PaymentRequestResult {
  providerReference: string;
}

export interface ProviderStatusObservation {
  status: "PENDING" | "DETECTED" | "FAILED";
  observedAt: Date;
}

export interface PaymentProvider {
  createPaymentRequest(input: CreatePaymentRequestInput): Promise<PaymentRequestResult>;
  getPaymentStatus(providerReference: string): Promise<ProviderStatusObservation>;
}
