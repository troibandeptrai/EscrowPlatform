# EscrowPlatform

A web-first transaction coordination platform. The current project baseline is documentation and UX-first implementation; live-money flows are out of scope until payment-provider capabilities, contracts, and legal requirements are verified.

## Current status · 2026-12-21

- [FE-7K room cancellation and synthetic profiles](docs/engineering/FE7K_ROOM_PREVIEW.md)

- [FE-7 phase 1 handoff (Vietnamese)](docs/engineering/FE7_ADMIN_CORE_2026-12-21.md) — integrated admin overview, room filters and read-only observation.
- [Updated roadmap FE-7 through FE-14 (Vietnamese)](docs/engineering/ROADMAP_FE7_FE14_2026-12-21.md) — adds the main-web completion milestone and renumbers the remaining work.

- [FE-6 handoff, test evidence and remaining work (Vietnamese)](docs/engineering/FE6_HANDOFF_2026-12-21.md)
- The main web app supports two-party room entry, consent checks, chat, dispute observation and closed-room history. FE-6H adds audited, read-only observation outside disputes.
- Room payment confirmation in the browser tests uses synthetic fixtures. The QR preview is illustrative. Live-money operations remain out of scope.
- [FE-4 review and integration limits](docs/engineering/FE4_MASTER_REVIEW_2026-12-20.md)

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

Verify [FE-7 phase 2](docs/engineering/FE7_PHASE2_2026-12-21.md) on Windows. Follow the updated roadmap, keeping simulated financial features explicitly labeled. The repository contains no verified live-money integration.
