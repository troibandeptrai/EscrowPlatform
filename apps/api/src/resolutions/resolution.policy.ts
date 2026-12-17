import { createHash } from "node:crypto";

export type ResolutionChoice = "COMPLETION" | "REFUND";
export type ResolutionStatus = "PENDING" | "COMPLETION_READY" | "REFUND_READY";
export type ResolutionOutcome = "COMPLETION" | "REFUND" | null;

export interface DerivedResolution {
  status: ResolutionStatus;
  outcome: ResolutionOutcome;
  resolved: boolean;
}

export function deriveResolution(
  buyerChoice: ResolutionChoice | null,
  sellerChoice: ResolutionChoice | null,
): DerivedResolution {
  if (buyerChoice !== null && buyerChoice !== "COMPLETION" && buyerChoice !== "REFUND") {
    throw new Error("Unsupported Buyer resolution choice.");
  }
  if (sellerChoice !== null && sellerChoice !== "COMPLETION" && sellerChoice !== "REFUND") {
    throw new Error("Unsupported Seller resolution choice.");
  }

  if (buyerChoice !== null && buyerChoice === sellerChoice) {
    return buyerChoice === "COMPLETION"
      ? { status: "COMPLETION_READY", outcome: "COMPLETION", resolved: true }
      : { status: "REFUND_READY", outcome: "REFUND", resolved: true };
  }
  return { status: "PENDING", outcome: null, resolved: false };
}

export function hashIdempotencyKey(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function computeResolutionRequestHash(input: {
  roomId: string;
  paymentIntentId: string;
  participantId: string;
  choice: ResolutionChoice;
}): string {
  return createHash("sha256").update(JSON.stringify({
    roomId: input.roomId,
    paymentIntentId: input.paymentIntentId,
    participantId: input.participantId,
    choice: input.choice,
  }), "utf8").digest("hex");
}