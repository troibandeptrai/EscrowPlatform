import type { IncomingHttpHeaders } from "node:http";

export const PAYMENT_WEBHOOK_ADAPTERS = Symbol("PAYMENT_WEBHOOK_ADAPTERS");

export interface VerifiedPaymentWebhookEvent {
  providerEventId: string;
  eventType: string;
  providerReference: string;
  amount: number;
  currency: "VND";
  occurredAt: Date;
  signedAt: Date;
  payloadHash: string;
}

export interface PaymentWebhookAdapter {
  verifyAndNormalize(
    rawBody: Buffer,
    headers: IncomingHttpHeaders,
  ): VerifiedPaymentWebhookEvent;
}