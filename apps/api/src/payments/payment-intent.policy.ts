import { ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";

export type PaymentIntentStatus =
  | "CREATED"
  | "PENDING"
  | "DETECTED"
  | "CONFIRMED"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";

export interface FeeQuote {
  transactionAmount: number;
  feeAmount: number;
  totalAmount: number;
  currency: "VND";
  policyVersion: string;
  expiresAt: Date;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record).sort().map((key) => [key, canonicalize(record[key])]),
    );
  }
  return value;
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function computeTermsFingerprint(
  terms: Record<string, unknown>,
  transactionAmount: number,
): string {
  return sha256(JSON.stringify(canonicalize({
    currency: "VND",
    transactionAmount,
    terms,
  })));
}

export function hashIdempotencyKey(value: string): string {
  return sha256(value);
}

export function computePaymentRequestFingerprint(input: {
  roomId: string;
  buyerParticipantId: string;
  termsFingerprint: string;
  transactionAmount: number;
}): string {
  return sha256(JSON.stringify({
    roomId: input.roomId,
    buyerParticipantId: input.buyerParticipantId,
    termsFingerprint: input.termsFingerprint,
    transactionAmount: input.transactionAmount,
    currency: "VND",
  }));
}

export function assertValidFeeQuote(
  quote: FeeQuote,
  expectedTransactionAmount: number,
  now: Date = new Date(),
): void {
  const valid = quote.currency === "VND"
    && Number.isSafeInteger(quote.transactionAmount)
    && quote.transactionAmount === expectedTransactionAmount
    && Number.isSafeInteger(quote.feeAmount)
    && quote.feeAmount >= 0
    && Number.isSafeInteger(quote.totalAmount)
    && quote.totalAmount === quote.transactionAmount + quote.feeAmount
    && Number.isSafeInteger(quote.totalAmount)
    && typeof quote.policyVersion === "string"
    && quote.policyVersion.trim().length > 0
    && quote.policyVersion.length <= 64
    && quote.expiresAt instanceof Date
    && Number.isFinite(quote.expiresAt.getTime())
    && quote.expiresAt.getTime() > now.getTime();

  if (!valid) {
    throw new ServiceUnavailableException(
      "A valid, current fee quote is not available. Payment intent creation is disabled.",
    );
  }
}

const ALLOWED_TRANSITIONS: Record<PaymentIntentStatus, readonly PaymentIntentStatus[]> = {
  CREATED: ["PENDING", "FAILED", "CANCELLED", "EXPIRED"],
  PENDING: ["DETECTED", "FAILED", "CANCELLED", "EXPIRED"],
  DETECTED: ["CONFIRMED", "FAILED"],
  CONFIRMED: [],
  FAILED: [],
  EXPIRED: [],
  CANCELLED: [],
};

export function canTransitionPaymentIntent(
  from: PaymentIntentStatus,
  to: PaymentIntentStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}
const SAFE_PAYMENT_EVENT_METADATA_VALUES: Record<string, readonly string[]> = {
  provider: ["mock"],
  currency: ["VND"],
  reason: ["FEE_QUOTE_EXPIRED"],
};

/** Allowlist metadata only; never persist request bodies, PII, account data or provider secrets. */
export function assertSafePaymentEventMetadata(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Payment event metadata must be a plain allowlisted object.");
  }

  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length < 1 || entries.length > 2) {
    throw new Error("Payment event metadata contains an unsupported number of fields.");
  }

  const safe: Record<string, string> = {};
  for (const [key, item] of entries) {
    const allowedValues = SAFE_PAYMENT_EVENT_METADATA_VALUES[key];
    if (!allowedValues || typeof item !== "string" || !allowedValues.includes(item)) {
      throw new Error("Payment event metadata contains a non-allowlisted field or value.");
    }
    safe[key] = item;
  }
  return safe;
}

