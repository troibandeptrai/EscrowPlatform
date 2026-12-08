import type { PaymentStatus } from "@/domain/models";

export interface CreatePaymentIntentCommand {
  roomId: string;
  roomCode: string;
  amountVnd: number;
  feeVnd: number;
}

export interface PaymentIntentResult {
  provider: string;
  reference: string;
  status: Extract<PaymentStatus, "PENDING">;
  createdAt: string;
}

/**
 * Application boundary for a payment provider. A future payOS adapter should
 * implement this port through the backend; browser code must never hold a
 * provider secret or call privileged payout endpoints directly.
 */
export interface PaymentGateway {
  createIntent(command: CreatePaymentIntentCommand): Promise<PaymentIntentResult>;
}

/** Test-only operation used by the prototype controls to mimic a provider event. */
export interface MockPaymentScenario {
  confirmIncomingPayment(reference: string): Promise<{ detectedAt: string; confirmedAt: string }>;
}
