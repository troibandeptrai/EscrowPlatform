# Escrow Platform — G0 v1.2 package

**Updated:** 2026-12-10
**Status:** G0 v1.2 architecture and finance/security decisions consolidated. Next: G1 user UX completion and G1.1 unified Admin Console UX.

## Canonical documents

- `Architecture_Contract_G0_v1.2.md` — canonical architecture, system boundaries, unified Admin Console, Seller payout destinations, controlled manual payout, reconciliation, security, data model, and roadmap.
- `G0_v1.2_Decision_Log.md` — approved decisions from G0 v1.1 and the additional decisions approved on 2026-12-08, plus unresolved items.
- `Product_Specification_v1.0.md` — original product scope and Buyer/Seller journeys.
- `G1_UIUX_Blueprint_v1.0.md` — original public/user-facing UX blueprint.

## Version precedence

G0 v1.2 carries forward the approved two-party, anonymous-identity, terms, deadline, chat, dispute, notification, and mock-payment rules from G0 v1.1.

For Admin, Seller payout destinations, finance dashboard, payout controls, reconciliation, and additional security requirements, G0 v1.2 is the latest and authoritative decision. The older Product Specification and G1 UI/UX documents remain versioned historical baselines and must be read together with the G0 v1.2 contract and Decision Log.

The Admin Console is one staff-only product surface at `/admin` with one `ADMIN` role. Room/group management and finance/payout tasks are not separate Admin types. Maker-checker approval requires two different Admin accounts for a sensitive payout action; it does not create separate Admin roles. Backend fee/provider configuration is a protected deployment/secret-management change-control process, not a second in-app staff role.

Room Code is the only invitation credential: `LP-` plus five case-sensitive alphanumeric characters. The first successful invitee claim consumes it. When a room is completed, expired, or cancelled, its code returns to the reusable pool; closed-room history remains internal and is no longer found by that code. No separate Invitation Token exists. See the 2026-12-10 amendment in the Decision Log.

## Current implementation checkpoint - 2026-12-12

- FE-3 Room Code Preview/One-Time Claim, participant consent, lifecycle, and full two-profile Browser E2E are VERIFIED / CLOSED based on user-reported checks and confirmation on 2026-12-12.
- FE-4A room-scoped bank destinations and searchable catalogue/update UX have been merged.
- FE-4A.1 bank-catalogue server validation and restricted destination-update policy have passed the user-run hardening test, API typecheck/build, full `pnpm check`, `git diff --check`, and browser checks on local branch `fix/fe4a-bank-destination-hardening-2026-12-12`.
- FE-4A.1 remains local and uncommitted/unpushed. No DB migration was added in FE-4A.1.
- The current frontend/API supports server-backed identity and room creation/list/detail/claim flows. Mock-only/demo areas must still be distinguished from API-backed functionality.
- FE-4B is the next engineering milestone: backend Mock Payment Provider and Payment Intent. No live payment, custody, refund, payout, or settlement is authorized.


## Important financial boundary

- The current frontend remains a local prototype using mock data/localStorage.
- Payment provider behavior remains mock/sandbox only.
- The future manual payout workflow records and controls a transfer performed in an authorized external banking channel; it does not establish escrow custody or a provider's conditional hold/release capability.
- Do not accept, hold, transfer, refund, or pay out real customer funds until provider capability, contracts, legal/operator authority, bank process, security, reconciliation, and operational readiness are independently approved.
- Fee formula, payout calculation, refund initiator, legal operator, bank-provider capability, and retention schedules remain open where listed in the Decision Log.

## Next roadmap

1. G1: Complete Buyer/Seller sitemap, journeys, wireframes, responsive UX, and user-facing states.
2. G1.1: Design the unified Admin Console UX: dashboard, rooms/transactions, payout queue, reconciliation, Dispute ID access, and audit/security.
3. G2: Update user frontend prototype with mock services.
4. G2.1: Build the Admin Console frontend prototype with mock financial data only.
5. G3: Define API/database contracts, payout and ledger state machines, and threat model.
6. G4–G8: Backend, rooms/realtime, sandbox payments/ledger/payout simulation, notifications/Admin integration, security and operational testing.

Do not treat this documentation update as implementation or production authorization.