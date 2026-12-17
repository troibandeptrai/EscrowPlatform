# FE-4E.1 Backend Checkpoint
Date: 2026-12-17
Branch: feat/fe4e1-refund-request
Base commit: aa9ce29d3250d1b49c6d7ad955c0f8cc4033e564

## 1. Checkpoint purpose

This checkpoint records the local FE-4E.1 backend implementation
created after the base commit above.

The worktree changes have not yet been committed at the time this
document is prepared. Test results must be recorded only after the
corresponding commands have actually completed.

## 2. Implemented work

### 2.1 Bank destination integrity v2

Changed:
- apps/api/src/rooms/bank-destination.crypto.ts
- apps/api/src/rooms/bank-destination.service.ts
- apps/api/src/database/schema.ts
- apps/api/src/database/migrate.ts
- apps/api/scripts/fe4a-bank-destination-test-db.ts

Added:
- apps/api/db/migrations/0017_bank_destination_integrity_v2.sql
- apps/api/scripts/test-bank-destination-integrity-v2.ts

Implementation scope:
- Introduces bank destination encryption versioning.
- Adds context-bound bank destination encryption/decryption behavior.
- Adds database integrity rules for bank destination identity and
  permitted lifecycle changes.
- Restricts bank destination changes according to room and payment
  lifecycle conditions.
- Adds a dedicated integrity policy test script.

Security review still required:
- Verify authorization and ownership binding.
- Verify lifecycle transition and concurrent update behavior.
- Verify ciphertext and bank identity validation at the application
  boundary.
- Verify direct SQL cannot bypass the intended policy.
- Verify no unauthorized beneficiary substitution is possible.

### 2.2 Two-party payment outcome resolution

Changed:
- apps/api/src/app.module.ts
- apps/api/src/payments/payment-intent.service.ts
- apps/api/src/rooms/room-lifecycle.service.ts
- apps/api/src/database/schema.ts
- apps/api/src/database/migrate.ts

Added:
- apps/api/src/resolutions/resolution.controller.ts
- apps/api/src/resolutions/resolution.module.ts
- apps/api/src/resolutions/resolution.policy.ts
- apps/api/src/resolutions/resolution.service.ts
- apps/api/db/migrations/0018_payment_intent_resolution.sql
- apps/api/scripts/test-payment-intent-resolution-policy.ts

Implementation scope:
- Adds a resolution aggregate associated with a Payment Intent.
- Models Buyer and Seller choices.
- Supports COMPLETION and REFUND outcomes.
- Requires agreement between both participants for a terminal outcome.
- Adds immutable resolution event records and database constraints.
- Adds validation tying resolution creation to confirmed payment
  evidence and the relevant room participants.

Security review still required:
- Verify participant ownership and role authorization.
- Verify event-to-aggregate consistency.
- Verify concurrent choices and version increments.
- Verify unauthorized direct database writes cannot forge participant
  decisions or resolution evidence.
- Verify a Payment Intent cannot be resolved more than once.

### 2.3 Payment evidence and ledger boundary

Migrations 0015 and 0016 were already present before this local
checkpoint and are not classified as newly added work here.

The existing PaymentLedgerBridge remains a read-only evidence
validation boundary. Ledger posting must remain disabled until the
accounting treatment and production security model are explicitly
approved.

## 3. Product and refund rules

- The system has two human participants: Buyer and Seller.
- Refund applies to the transaction amount, excluding the
  intermediary fee.
- The Buyer refund destination is the bank destination entered by
  the Buyer when joining the room.
- Seller payout belongs to the later FE-4F scope.
- The Seller does not use a QR payment flow.
- Admin transaction details must eventually expose refund status and
  the relevant Buyer bank destination under proper authorization.
- Payment and refund execution remain simulation-only. No real-money
  transfer is enabled by this checkpoint.

## 4. Not completed

This checkpoint does not claim that the complete refund workflow is
finished.

Remaining work includes:
- Refund instruction/record and lifecycle implementation.
- Idempotent refund execution simulation.
- Admin refund details and audit presentation.
- End-to-end tests covering the complete refund lifecycle.
- Database least-privilege role separation.
- Separation of API, payment worker, lifecycle worker, and migration
  credentials/processes.
- Database-enforced protection against forged payment evidence and
  unauthorized event insertion.
- Full security review of race conditions and transaction boundaries.

## 5. Test status

Status: NOT RECORDED.

Do not interpret the presence of test scripts as proof that tests pass.
Record each command, exit code, and relevant output after execution.

Required validation:
- API typecheck/build/lint as configured by the repository.
- Bank destination integrity policy tests.
- Payment intent resolution policy tests.
- Relevant database integration tests against the dedicated test DB.
- git diff --check.

No production database, production credentials, or real payment
provider should be used for these tests.

## 6. Database safety

Do not modify .env, production database credentials, database roles,
grants, revokes, persistent volumes, or production data as part of
this checkpoint.

Use only the dedicated disposable/test database configuration
already established for FE-4E testing.

Do not drop or recreate any database or volume without explicit
approval.

## 7. Git checkpoint contents

Expected local changes:
- 9 modified tracked files.
- 9 new files before this handoff document.
- This handoff document.

Expected branch:
feat/fe4e1-refund-request

Expected base:
aa9ce29d3250d1b49c6d7ad955c0f8cc4033e564

Only the explicitly reviewed FE-4E.1 files should be staged.
Do not use git add -A for this checkpoint.

## 8. Next engineering sequence

1. Review migrations 0017 and 0018 and all resolution module files.
2. Run the dedicated policy tests and API checks.
3. Fix all test failures and security findings.
4. Complete the refund domain and idempotent refund simulation.
5. Implement the authorized Admin refund view.
6. Complete security and integration tests.
7. Update this document with actual test results and the resulting
   commit hash.

## 9. Current completion estimate

The previous engineering estimate was:
- FE-4E.1 backend integrity/resolution: approximately 70%.
- Overall FE-4E refund workflow: approximately 55-60%.

These are planning estimates, not test coverage or acceptance results.
Reassess them after the remaining implementation and security review.