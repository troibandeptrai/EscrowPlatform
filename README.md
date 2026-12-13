# EscrowPlatform

A web-first transaction coordination platform. The current project baseline is documentation and UX-first implementation; live-money flows are out of scope until payment-provider capabilities, contracts, and legal requirements are verified.

## Current status

- G0 v1.2 remains the approved product and architecture baseline. Live-money operations are not authorized.
- FE-3 Room Code Preview/One-Time Claim, participant consent, lifecycle, and full two-profile Browser E2E are VERIFIED / CLOSED based on user-reported test results and the user's confirmation on 2026-12-12.
- FE-4A room-scoped bank destinations and FE-4A catalogue/update UI were merged through PR #9 and PR #11.
- FE-4A.1 security hardening is implemented and user-tested on local branch `fix/fe4a-bank-destination-hardening-2026-12-12`. All current work remains local and uncommitted/unpushed.
- FE-4A.1 hardening tests and the relevant API/browser checks were user-reported PASS. The latest repository-wide `pnpm check` also passed after the FE-4B lifecycle changes.
- FE-4B backend foundation is implemented locally: Payment Intent persistence, provider-neutral service, Mock Provider, fee-quote fail-closed behavior, and room-lifecycle synchronization. Policy, PostgreSQL, lifecycle, and HTTP/session tests passed on 2026-12-12.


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

FE-4C webhook inbox and reconciliation foundation implemented locally. The HMAC protocol is test-only; production provider integration remains disabled until a provider is selected and its official verification specification is implemented. Next: select a provider and complete provider-specific signature verification and authoritative lookup. Keep live-money operations disabled.
