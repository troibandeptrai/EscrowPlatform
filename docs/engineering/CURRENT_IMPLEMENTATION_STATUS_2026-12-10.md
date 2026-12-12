# EscrowPlatform — Current Implementation Status and Handoff
> **Current-status notice (2026-12-12):** This dated snapshot is superseded by [`SESSION_HANDOFF_2026-12-12_FE3_FE4A_CLOSEOUT.md`](SESSION_HANDOFF_2026-12-12_FE3_FE4A_CLOSEOUT.md). FE-3 is now verified/closed based on the user's full Browser E2E confirmation. FE-4A.1 hardening and its tests are complete on a local, uncommitted branch. Do not use the older stopping point or next-step list below as the current work queue.

**Snapshot date:** 2026-12-11
**Repository:** `troibandeptrai/EscrowPlatform`  
**Default branch:** `main`  
**Last verified `main` commit:** `f9ca614ee005d64fc2dd73a1a5bf73912e5057fe`
**Status:** Engineering handoff / implementation snapshot. This is not a new product approval.

---

## 0. Read this file first

At the beginning of the next EscrowPlatform work session, read this document before using older engineering status notes.

This file is the current implementation-status and continuation reference. It records what is implemented, what has actually been tested, what remains unverified, and where work must resume.

It does **not** replace the approved G0 product decisions or silently change product scope. For product requirements, continue to use the approved G0 v1.2 baseline and the latest approved amendments in `docs/g0/G0_v1.2_Decision_Log.md` and `docs/g0/Product_Specification_v1.0.md`. Where an older architecture or engineering document still describes the Room Code as lookup-only or requires a separate Invitation Token, that older statement is superseded by the approved 2026-12-10 Room Code decision recorded below and in the Decision Log.

Do not infer that an endpoint, screen, or financial operation exists merely because it appears in a candidate API table, UX blueprint, or future roadmap.

## 1. Repository and Git baseline

- PR #5, `feat: integrate room code preview and claim flow`, was merged into `main`.
- The merge commit verified on GitHub is `21a22892832fab92cdae396ee5575291a5dc978b`.
- The merged feature commit was `381852b06e170672cd61d512d152c7fda70b8912`.
- At the time of this snapshot, `feat/room-code-one-time-claim` was **2 commits behind `main` and 0 commits ahead**. Do not continue development from that stale branch by default. Start future work from the latest `origin/main`.
- The FE-3 implementation and its dedicated test script are present in the merged repository. The fact that source code is merged does not mean its integration test has passed.

The failed PowerShell documentation-sync script discussed immediately before this snapshot was not successfully executed. Do not assume it changed local files, created a branch, committed, or pushed anything.

## 2. Exact current stopping point

**FE-3 API and extended lifecycle checks: PASS (user-reported). Browser E2E: PARTIAL / PENDING. FE-3 remains OPEN.**

The user reported successful results on 2026-12-11 for:
- pnpm check across frontend structure, TypeScript, ESLint, web production build, API typecheck, and API build.
- Test-Room-Claim-State-Sync.ps1: both participants see WAITING_FOR_PAYMENT, correct server-derived Buyer/Seller roles, persisted terms acceptances, and no principal IDs, phone numbers, or session identifiers in room detail.
- Test-RoomLifecycle-And-Preview.ps1, Test-RoomCode-Preview-And-Claim.ps1, and Test-RoomCode-OneTime-Claim.ps1 for the cases described in the verification record.
- Test-FE3-Lifecycle-Hardening.ps1: claimed setup expiry and Room Code release/pool behavior for COMPLETED and CANCELLED.

The hardening test sets COMPLETED and CANCELLED through a guarded local-only database helper to exercise the database trigger. It does not verify production business-transition APIs.

The user also manually confirmed correct Buyer/Seller role display and rejection of a third participant. A previously observed creation delay was not reproduced on a subsequent attempt. These are spot-checks, not a complete two-profile Browser E2E pass.

The full checklist remains docs/engineering/FE3_BROWSER_E2E_CHECKLIST_2026-12-11.md. Do not close FE-3 until the two independent browser profiles, post-refresh state, and isolated non-member denial checks are completed and recorded.

## 3. Implemented backend scope

The local backend is a NestJS API backed by PostgreSQL/Drizzle. The implemented vertical slice includes:

- Anonymous principal/session creation and session inspection/logout endpoints.
- Server-managed browser sessions using an `HttpOnly` cookie; the raw session credential is not stored in browser `localStorage` as the API-mode authentication mechanism.
- Server-generated Room IDs and Room Codes during room creation.
- Room creation, member-scoped room listing, and room detail reads.
- Server-side room membership authorization. A non-member must not obtain room detail by guessing or supplying a Room ID.
- Authenticated Room Code preview at `POST /api/v1/rooms/lookup`.
- Authenticated one-time Room Code claim at `POST /api/v1/rooms/claim`.
- Server-side role assignment for the claimant; the client does not choose the joining role.
- A Room Code pool and lifecycle handling for releasing codes when a room reaches an approved terminal status, plus a scheduled worker for setup-expiry processing.
- Server-side rate limiting for preview/claim attempts. Production deployment must configure the required rate-limit secret and trusted-proxy settings correctly.

These are implementation facts, not a claim that every route or lifecycle edge case has passed a complete production-grade security test.

## 4. Room Code — current approved rule

There is one invitation/claim credential only. A separate Invitation Token is not used.

- Format: `LP-` followed by exactly five case-sensitive alphanumeric characters: `A-Z`, `a-z`, and `0-9`.
- The Room Code can be typed directly or carried in a share link. They are the same credential.
- A valid authenticated USER session may preview a code. Preview is read-only: it does not consume the code, create membership, or grant room-read access.
- The first successful authenticated claimant fills the one vacant participant slot. The backend derives the role opposite to the creator's role.
- Claiming consumes the code for that room and creates membership atomically. A later claimant cannot reuse it.
- The consumed code remains associated with the active/disputed room until valid room closure.
- A room closed as `COMPLETED`, `EXPIRED`, or `CANCELLED` releases its code to the reusable pool. A released code may later point to a different room; the older room's history remains accessible only through authorized Room ID access.
- The Room Code is not a session credential and never grants room detail access by itself. Ordinary participant reads require a valid session and active membership.
- Preview and claim failures must not reveal whether a code is unknown, expired, already claimed, or otherwise unavailable. Do not log raw Room Codes.

Do not restore the earlier lookup-only Room Code plus separate Invitation Token design.

## 5. Frontend integration status

The frontend has two explicitly selected runtime modes:

- **Mock mode:** retains the browser-local prototype and its localStorage-backed mock repository.
- **API mode:** uses typed HTTP adapters and server-backed data for the integrated identity/session and room flows. API errors must not silently fall back to mock data.

The current API-mode integration includes:

- Identity/session initialization.
- Room creation through the backend.
- Room list and room detail reads from the backend.
- Room Code preview and claim through the backend.
- Server-issued Room ID navigation after a successful claim.

Room detail is currently read-only in this integration milestone. The presence of a UI panel or prototype behavior in mock mode does not prove that the same feature is connected to the backend.

Recovery and notification experiences remain demo/mock scope unless a backend endpoint and API adapter are explicitly implemented and verified. Do not describe them as operational server-backed features.

Local development configuration is expected to use the ignored local environment file, for example:

```dotenv
NEXT_PUBLIC_APP_MODE=api
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:4000/api/v1
```

The API base URL is a build-time frontend setting. Do not hardcode local hostnames or port `4000` throughout application source.

## 6. Verification record — distinguish PASS from pending

All entries below are user-reported local results from 2026-12-11 unless stated otherwise. They are not independently rerun CI results.

| Check | Recorded status | Scope / limitation |
|---|---|---|
| pnpm check | PASS — user reported | Frontend structure, TypeScript, ESLint, Next.js production build, API typecheck, and API build. |
| Test-Room-Claim-State-Sync.ps1 | PASS — user reported | Independent principals, opposite server-derived roles, both participant slots, persisted terms acceptance, shared WAITING_FOR_PAYMENT state, and private-field omission. |
| Test-RoomLifecycle-And-Preview.ps1 | PASS — user reported for exercised cases | Read-only preview, claim, setup expiry, history, release, and pool reuse. |
| Test-RoomCode-Preview-And-Claim.ps1 | PASS — user reported | Preview allowlist, no membership before claim, successful claim, member access, and consumed-code rejection. |
| Test-RoomCode-OneTime-Claim.ps1 | PASS — user reported | Concurrent claims; exactly one claimant succeeds; competing and third-party access denied. |
| Test-FE3-Lifecycle-Hardening.ps1 | PASS — user reported | Claimed WAITING_FOR_PAYMENT expiry; Room Code release for COMPLETED and CANCELLED. Terminal states were set through a guarded local DB helper to test the database trigger only. |
| Manual browser spot-check | PARTIAL | Correct roles and third-party rejection reported; delay not reproduced. Full two-profile checklist remains pending. |
| git diff --check | NOT CONFIRMED | Captured output showed LF-to-CRLF warnings but did not include an explicit exit code. Re-run before closeout. |
| Admin Console browser E2E | NOT RUN | Admin UI and its browser verification are outside FE-3. |

Never convert a user-reported check into a CI badge or independently verified result. Preserve the distinction between code implemented, test script created, test executed, and test passed.

## 7. Features not yet integrated end-to-end

The following transaction workflows must be treated as future work unless separate implementation and verification evidence is added:

- Versioned transaction terms update, accept, and decline flows.
- Chat, timeline/event stream, read cursors, and WebSocket realtime updates.
- Delivery submission, receipt confirmation, delivery extensions, and inspection workflow.
- Mutual completion consent and dispute workflow.
- Production-grade notification delivery and preference persistence.
- Recovery-code redemption/recovery API and fully server-backed recovery UI.
- Payment-provider integration, verified collection, immutable double-entry ledger, refunds, payouts, reconciliation, and settlement.

Candidate endpoints documented in `API_INTEGRATION_CONTRACT.md` are not automatically implemented endpoints.

## 8. Admin access and Admin Console boundary

The approved product direction is one unified staff-only Admin Console at `/admin` and one staff role: `ADMIN`. Do not introduce separate MVP roles such as `GROUP_MANAGER`, `FINANCE_OPERATOR`, `FINANCE_APPROVER`, `PAYOUT_ADMIN`, or `SUPER_ADMIN`.

The backend access policy is intended to allow an authenticated ADMIN to list/read rooms globally, including rooms for which the Admin is not a participant. This is read-only access by default:

- ADMIN is not a Buyer or Seller and does not occupy a participant slot.
- ADMIN cannot create rooms or claim Room Codes with the Admin session.
- Global read access does not grant transaction mutation or financial authority.
- Administrative reads must be auditable.
- Any later Admin mutation or money-related operation requires its own explicit server-side authorization and audit policy.

The unified Admin frontend, route guard, operational dashboards, and browser-level Admin verification remain outside the current FE-3 stopping point. Do not start Admin UI work before FE-3 is verified and the Admin UX scope is ready for implementation.

## 9. Financial and security boundaries

- A room's `amount` is the amount declared by the participants. It is **not** proof that money has been collected, held, or paid out.
- Current payment behavior is mock/sandbox only. No real-money custody, collection, refund, payout, or settlement is enabled by this prototype.
- A payment API or provider integration by itself does not prove that conditional escrow holding/release is supported.
- Do not report room totals as funds received, funds held, revenue, or settled payouts without verified provider records and a reconciled immutable ledger.
- Do not place provider secrets, bank credentials, API keys, recovery secrets, real transaction records, or personal data in Git.
- Keep authorization, claim atomicity, rate limits, financial state transitions, and secrets on the backend. Browser restrictions and minification are deterrents, not substitutes for server-side security.

## 10. Required next steps — resume in this order

1. Complete FE3_BROWSER_E2E_CHECKLIST_2026-12-11.md with two independent browser profiles; include post-refresh WAITING_FOR_PAYMENT confirmation for both participants.
2. Verify a third isolated profile cannot read the room or preview/redeem the consumed Room Code.
3. Re-run git -c core.safecrlf=false diff --check and record its exit code; review the final PR diff and changed-file list.
4. Reconcile remaining documentation/status discrepancies without changing approved product requirements.
5. Only after browser checks and diff review pass, mark FE-3 VERIFIED/CLOSED. Then proceed to FE-4 Payment sandbox. Do not merge PR #8 before its review/closeout gates pass.

Do not delete local test data or the database as a shortcut. Use isolated test principals/rooms and preserve data unless a specific cleanup is deliberately designed and approved.

## 11. Older documentation that must be read with care

Some existing documentation still contains stale implementation status or contradictory historical text. This snapshot is intended to prevent those sections from steering the next task incorrectly; it does not silently rewrite or delete those files.

- `README.md` still describes backend integration as deferred and points to the old G1/mock-only next step. That is no longer an accurate implementation-status summary.
- `docs/engineering/API_INTEGRATION_CONTRACT.md` contains a malformed control character in the `mock`/`api` introduction, stale mock/localStorage-only wording, and duplicate/conflicting section numbering/status text. Use this handoff for the current implemented frontend/API boundary until that contract is cleaned up.
- `docs/engineering/FRONTEND_README.md`, `FRONTEND_ARCHITECTURE.md`, and `FRONTEND_VERIFICATION.md` contain earlier mock-only or authoring-stage descriptions that may not reflect the merged API work.
- `docs/g0/README_G0_v1.2.md` and parts of `docs/g0/Architecture_Contract_G0_v1.2.md` contain implementation-status text that predates the latest backend/frontend slice. Their approved product decisions remain useful, but do not use their stale status paragraphs as proof of what is or is not implemented.
- `docs/engineering/FE3_IMPLEMENTATION_STATUS_2026-12-10.md` is updated on the PR #8 branch to reflect user-reported API/lifecycle PASS results and the still-pending full Browser E2E.
- `docs/g0/G0_v1.2_Decision_Log.md` remains the place to consult for approved user decisions. Its implementation checkpoint should be reconciled with actual test output when FE-3 is verified.

Do not mass-edit these older documents during the next FE-3 test task. First verify the code and record test evidence; documentation cleanup can then be planned as a separate, controlled change.

---

**Continuation rule:** FE-3 API and lifecycle checks are user-reported PASS; full two-profile Browser E2E and a confirmed git diff --check exit code are the remaining closeout gates. Do not mark FE-3 closed or begin FE-4 implementation until those gates pass.

## Verification addendum — 2026-12-11

The following local results were subsequently reported by the user and supersede the earlier FE-3 Preview → Claim “NOT RUN” entry above:

- `pnpm check`: PASS (frontend structure, typecheck, lint, web build, API typecheck/build).
- `Test-Room-Claim-State-Sync.ps1`: PASS; both members and both room lists show `WAITING_FOR_PAYMENT`, both persisted terms acceptances are visible, roles are server-derived, and private fields are not returned.
- `Test-RoomLifecycle-And-Preview.ps1`: PASS for the exercised `WAITING_FOR_PARTICIPANT` expiry and code-pool cases.
- `Test-RoomCode-Preview-And-Claim.ps1`: PASS.
- `Test-RoomCode-OneTime-Claim.ps1`: PASS, including concurrent claimant exclusivity.

The extended lifecycle hardening test was run locally on 2026-12-11 and passed. It covered expiry of a claimed `WAITING_FOR_PAYMENT` room and Room Code release for `COMPLETED` and `CANCELLED`. The latter cases use a guarded local DB helper only to exercise the database trigger; they do not prove the business transition API. Two-profile Browser E2E remains pending. **FE-3 is not yet closed.**
