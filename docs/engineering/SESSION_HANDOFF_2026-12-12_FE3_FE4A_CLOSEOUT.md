# Session Handoff - FE-3 and FE-4A Closeout (2026-12-12)

- Repository: `troibandeptrai/EscrowPlatform`
- Local repository: `C:\Users\ADMIN\source\repos\EscrowPlatform`
- Base commit: `f015dc9ecfca4bc2aeb9b19c0190fc4f41619fa7`
- Current local branch: `fix/fe4a-bank-destination-hardening-2026-12-12`
- Git policy: no commit, push, PR, merge, reset, rebase, or branch switch has been performed for FE-4A.1.

## 1. FE-3 status: VERIFIED / CLOSED

The user confirmed that every item in `FE3_BROWSER_E2E_CHECKLIST_2026-12-11.md` passed. This covers two independent browser profiles, Room Code preview without membership, successful opposite-role claim, both participants observing `WAITING_FOR_PAYMENT` after refresh, direct room-read denial for a non-member, and rejection of preview/reuse of the consumed code.

The earlier API/lifecycle test record remains user-reported PASS. The guarded local DB helper used for COMPLETED/CANCELLED status cases tested the database trigger only; it did not prove a production completion/cancellation business-transition API.

## 2. FE-4A status

- PR #9 merged room-scoped participant bank destinations.
- PR #11 merged the bank catalogue selector and destination update UI/API.
- FE-4A.1 local hardening adds an independent backend catalogue service using VietQR `/v3/banks`, validates/canonicalizes code and short name, caches catalogue data for 24 hours, and fails closed on provider errors or malformed data.
- Destination PATCH is permitted only to the room creator while the room is `WAITING_FOR_PARTICIPANT`. Once the second participant joins and the room reaches `WAITING_FOR_PAYMENT`, PATCH is rejected. The UI hides the edit action after that cutoff.
- The POST backfill remains only for a participant destination that is missing; it is not a replacement/update path.
- No bank-account ownership or receiving-account verification is implemented.

## 3. FE-4A.1 verification evidence (user-run, 2026-12-12)

| Check | Result |
|---|---|
| `pnpm --filter @escrow/api exec tsx scripts/test-bank-destination-hardening.ts` | PASS |
| `pnpm api:typecheck` | PASS |
| `pnpm api:build` | PASS |
| `pnpm check` | PASS |
| `git -c core.safecrlf=false diff --check` | PASS |
| FE-4A.1 browser scenarios | PASS, user-confirmed |

`pnpm check` includes structure verification, frontend typecheck/lint/build, API typecheck and API build. These are local user-run results, not a claim of independent CI execution.

## 4. Local working tree before this documentation script

The FE-4A.1 implementation consisted of the following 8 paths:

1. `apps/api/src/rooms/rooms.module.ts`
2. `apps/api/src/rooms/rooms.service.ts`
3. `apps/api/src/rooms/room-code-claim.service.ts`
4. `apps/api/src/rooms/bank-destination.service.ts`
5. `apps/api/src/rooms/bank-catalogue.service.ts` (new)
6. `apps/api/scripts/test-bank-destination-hardening.ts` (new)
7. `apps/web/src/features/room/BankDestinationPanel.tsx`
8. `docs/engineering/FE4A_BANK_DESTINATION_UPDATE_IMPLEMENTATION_2026-12-12.md`

This documentation script adds or updates Markdown files only. It does not stage, commit, push, or alter the existing 8 FE-4A.1 implementation paths.

## 5. FE-4B entry conditions and scope

FE-4B begins with backend-only payment infrastructure:

- Define a provider-neutral `PaymentProvider` port.
- Implement `MockPaymentProvider` only; no live provider calls.
- Define server-created Payment Intent, amount/currency/room/terms binding, expiry, idempotency, and explicit state transitions.
- Distinguish provider payment detection from backend-confirmed payment. A browser action or mock callback must never directly set a trusted confirmed state.
- Add negative tests for duplicate requests, mismatched room/amount/currency/reference, expired intents, invalid transitions, and replayed provider events.
- Keep provider secrets and provider callbacks server-side.

Open gates that must not be guessed: fee formula/thresholds/caps/rounding, exact payOS merchant/account eligibility and sandbox access, provider conditional-hold capability, and legal/operator authority. Until the fee policy is approved, the payment-intent contract must require a server-issued fee quote or remain non-operational for payable amount calculation; do not silently set the fee to zero or invent a formula.

Live customer collection, custody, conditional holding, refunds, payouts, and settlement remain out of scope.

## 6. Current continuation order

1. Review the documentation diff created by this script and run `git diff --check` plus `pnpm check`.
2. Review the FE-4B design document `FE4B_PAYMENT_INTENT_DESIGN_2026-12-12.md` against G0 v1.2 and approve its technical contract without changing unresolved business decisions.
3. Begin FE-4B implementation on a separate sub-branch only after the current FE-4A.1 work has been preserved and the branch plan is agreed. Do not overwrite or discard the existing working tree.