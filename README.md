# EscrowPlatform

A web-first transaction coordination platform. The current project baseline is documentation and UX-first implementation; live-money flows are out of scope until payment-provider capabilities, contracts, and legal requirements are verified.

## Current status

- G0 architecture/product baseline: v1.1 consolidated.
- Next phase: G1 Product Design & UI/UX, followed by frontend implementation using mock services.
- Backend and live payment integration are intentionally deferred.
- Public brand name is undecided; `escrow-platform` is a technical working name only.

## Documentation

See [`docs/g0/`](docs/g0/) for the approved G0 baseline:

- `Product_Specification_v1.0.md` — product scope, actors, user flows, business rules, and MVP boundaries.
- `Architecture_Contract_G0_v1.1.md` — system architecture, identity, multi-room, transaction lifecycle, chat, payment boundary, security, and modules.
- `G1_UIUX_Blueprint_v1.0.md` — sitemap, homepage, room flows, transaction workspace, chat, responsive behavior, and UI acceptance criteria.
- `G0_v1.1_Decision_Log.md` — approved decisions and explicitly open decisions.
- `README_G0_v1.1.md` — documentation package guide.

## Important boundaries

- Buyer/Seller use anonymous principals; no traditional account registration in the MVP.
- Phone numbers are unverified contact data, not identity proof.
- Recovery uses a one-time high-entropy recovery secret; never commit actual recovery codes or secrets.
- Payment development starts with mock/sandbox providers only. Do not collect, hold, refund, or pay out real funds from this prototype.
- Do not commit API keys, bank credentials, merchant secrets, personal data, or real transaction records.
- The existence of a payment API does not establish escrow custody or conditional settlement capability.

## Next step

Complete G1 UI/UX artifacts, then build the Next.js frontend with mock data/services. Backend work follows after the frontend flows and API contract are reviewed.
