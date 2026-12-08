/**
 * Provisional UI-only fee policy for the frontend prototype.
 * The final fee is a backend-owned configuration and must never be trusted from the browser.
 */
export const PROTOTYPE_FEE_POLICY = {
  mode: "PERCENT_WITH_MIN_AND_MAX",
  rate: 0.01,
  minimumVnd: 1_000,
  maximumVnd: 50_000,
  label: "Phí mẫu – chưa chốt",
} as const;

export function estimatePrototypeFee(amountVnd: number): number {
  return Math.min(
    PROTOTYPE_FEE_POLICY.maximumVnd,
    Math.max(PROTOTYPE_FEE_POLICY.minimumVnd, Math.round(amountVnd * PROTOTYPE_FEE_POLICY.rate)),
  );
}
