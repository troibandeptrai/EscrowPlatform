import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { FeeQuote } from "./payment-intent.policy";

export const FEE_QUOTE_PROVIDER = Symbol("FEE_QUOTE_PROVIDER");

export interface FeeQuoteInput {
  roomId: string;
  buyerParticipantId: string;
  termsFingerprint: string;
  transactionAmount: number;
  currency: "VND";
}

export interface FeeQuoteProvider {
  createQuote(input: FeeQuoteInput): Promise<FeeQuote>;
}

/**
 * Safe default until nguoitrunggian's fee formula, rounding, caps and policy version
 * are explicitly approved and implemented. Never substitutes a zero fee.
 */
@Injectable()
export class UnconfiguredFeeQuoteProvider implements FeeQuoteProvider {
  async createQuote(_input: FeeQuoteInput): Promise<FeeQuote> {
    throw new ServiceUnavailableException(
      "Payment is disabled until the nguoitrunggian fee policy has been configured.",
    );
  }
}
