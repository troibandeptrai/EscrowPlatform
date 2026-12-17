# FE-4E.1 Backend Implementation Notes — 2026-12-17

## Scope of this checkpoint

This checkpoint implements the backend security and domain foundation for the shared post-payment outcome decision. It is not the full FE-4E.1 closeout: the API-room UI, new-room terms form, legacy mock workflow cleanup, PostgreSQL integration/concurrency tests, and final acceptance review remain pending.

## Confirmed business rules

- Delivery handover, receipt, and inspection are not eligibility conditions for the new workflow. Legacy room terms and historical events are retained for read compatibility; this checkpoint does not destructively delete them.
- Buyer and Seller each choose `COMPLETION` or `REFUND`.
- Different choices remain `PENDING`. Each participant may change only their own choice while unresolved.
- Matching `COMPLETION` choices produce `COMPLETION_READY`; matching `REFUND` choices produce `REFUND_READY`.
- A resolved outcome is terminal and immutable. There is one resolution aggregate per Payment Intent.
- Refund principal is `transaction_amount` only. It excludes intermediary fee and never uses `total_amount`.
- Buyer is the refund beneficiary, selected from the existing room-scoped Buyer bank destination. No beneficiary details are accepted from the resolution API.
- FE-4E.1 does not create a payout/refund instruction, move money, update the ledger, or expose Admin processing. Those are later milestones and remain simulation-only.

## Backend data and API

- Migration `0017_bank_destination_integrity_v2.sql` adds an encryption version and authenticates bank code/name along with account data and the room/participant binding using AES-256-GCM AAD.
- Migration `0018_payment_intent_resolution.sql` creates one mutually exclusive resolution aggregate per Payment Intent and append-only event history.
- `GET /api/v1/rooms/:roomId/resolution` reads eligibility and current choices.
- `POST /api/v1/rooms/:roomId/resolution/choice` records one participant's choice. The request body accepts only `choice`; `Idempotency-Key` is mandatory.
- The service locks the room before the Payment Intent and resolution row, then verifies active Buyer/Seller identity, confirmed payment and provider evidence before writing.
- Confirmed Payment Intents cannot be downgraded after the resolution aggregate exists. A partial unique index prevents multiple confirmed Payment Intents for one room.
- Room setup expiry no longer expires a room that already has a `DETECTED` or `CONFIRMED` Payment Intent.
- Adding a bank destination is blocked after a Payment Intent has been created.

## Bank destination compatibility and limitation

Existing records are marked encryption version 1 and remain readable/maskable. Version 1 did not authenticate the plaintext bank-code/name columns, so it cannot be treated as verified refund beneficiary evidence. Refund choice fails closed for a version-1 Buyer destination. New writes use version 2; existing version-1 records require an explicitly designed and verified re-attestation path before they can be used for refunds. This checkpoint does not silently trust or re-encrypt legacy bank identity fields.

## Migration safety

The migration runner has a separate FE-4E.1 gate. Both new migrations require `NODE_ENV=test`, explicit FE-4E.1 confirmation flags, the exact disposable DB name, a loopback client endpoint, and the pinned PostgreSQL backend address/port. This patch does not run migrations and must never target the development database on port 55432.

## Validation commands after applying the patch

```powershell
pnpm --filter @escrow/api typecheck
pnpm --filter @escrow/api test:resolution:policy
pnpm --filter @escrow/api test:bank-destination:integrity-v2
pnpm --filter @escrow/api build
git diff --check
git status --short --branch
```

Do not run `db:migrate` until the code checks pass and the disposable test database target and FE-4E.1 flags have been independently confirmed. No commit or push is part of this checkpoint.

## Remaining work

1. Run typecheck, unit tests, and API build; fix all compile/runtime issues before applying migrations.
2. Add disposable PostgreSQL tests for migration constraints, immutable audit, role binding, confirmed-payment evidence, and terminal state behavior; add concurrent API tests for conflicting and matching choices.
3. Add the API-room UI to display both choices, pending disagreement, `COMPLETION_READY`, and `REFUND_READY`, with safe retry/idempotency behavior.
4. Remove delivery/inspection fields from new room creation DTO and UI while retaining compatibility for existing persisted terms/events.
5. Retire the old mock delivery/inspection state transitions and update documentation/status after tests pass.