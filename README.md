# EscrowPlatform

A web-first transaction coordination platform. The current project baseline is documentation and UX-first implementation; live-money flows are out of scope until payment-provider capabilities, contracts, and legal requirements are verified.

## Current status

- G0 architecture/product baseline: v1.2 consolidated, with a Room Code lifecycle amendment dated 2026-12-10.
- Current invitation rule: one `LP-` code with five case-sensitive alphanumeric characters; first successful claim consumes it, and closed rooms release it to the reusable pool.
- Next phase: finish G1 user-flow alignment, then G1.1 unified Admin Console UX and subsequent mock frontend work.
- Backend and live payment integration are intentionally deferred.
- Public brand name is undecided; `escrow-platform` is a technical working name only.

## Documentation

See [`docs/g0/`](docs/g0/) for the approved G0 baseline:

- `Product_Specification_v1.0.md` — product scope, actors, user flows, business rules, and MVP boundaries.
- `Architecture_Contract_G0_v1.2.md` — current architecture, one-time reusable Room Code, transaction lifecycle, unified Admin Console, finance/security boundaries, and roadmap.
- `G0_v1.2_Decision_Log.md` — approved decisions, including the 2026-12-10 Room Code amendment and unresolved items.
- `README_G0_v1.2.md` — current documentation package guide and version precedence.
- `Product_Specification_v1.0.md` and `G1_UIUX_Blueprint_v1.0.md` — historical user-flow baselines; read with the current G0 v1.2 contract and Decision Log.

## Important boundaries

- Buyer/Seller use anonymous principals; no traditional account registration in the MVP.
- Phone numbers are unverified contact data, not identity proof.
- Recovery uses a one-time high-entropy recovery secret; never commit actual recovery codes or secrets.
- Payment development starts with mock/sandbox providers only. Do not collect, hold, refund, or pay out real funds from this prototype.
- Do not commit API keys, bank credentials, merchant secrets, personal data, or real transaction records.
- The existence of a payment API does not establish escrow custody or conditional settlement capability.

## Next step

Complete G1 user-flow alignment for the reusable Room Code, then design the unified Admin Console in G1.1. Continue frontend/backend work only against the approved contracts; live-money flows remain disabled.
