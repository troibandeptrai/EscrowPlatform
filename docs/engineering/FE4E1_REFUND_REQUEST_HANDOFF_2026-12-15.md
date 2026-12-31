# FE-4E.1 — Refund Request & Mutual Outcome Resolution
## Session handoff — 2026-12-15

> **Checkpoint type:** Domain decisions confirmed; implementation has not started.
>
> **Repository:** `troibandeptrai/EscrowPlatform`
>
> **Local path:** `C:\Users\ADMIN\source\repos\EscrowPlatform`
>
> **Working branch:** `feat/fe4e1-refund-request`

---

## 1. Purpose of this checkpoint

This document records the business rules and implementation boundary agreed for FE-4E.1 so the next development session can proceed without reinterpreting earlier decisions.

The immediate goal is to implement a secure, auditable, mutually exclusive resolution workflow after a payment is confirmed:

- **Mutual completion confirmation** is the only route that makes a transaction eligible for seller payout.
- **Mutual refund consent** is the route that makes a refund ready for later Admin processing.
- Both outcomes must be mutually exclusive for the same Payment Intent.

This milestone is a simulated workflow foundation. It does not move real money and does not implement Admin disbursement.

## 2. Confirmed business decisions

### 2.1 Remove delivery and inspection stages

The product workflow will no longer require:
- Seller delivery submission;
- Buyer delivery receipt;
- inspection period;
- inspection completion;
- delivery-period or inspection-period timers as conditions for resolving a transaction.

Do not preserve these as active requirements in the new user flow, API validation, domain rules, or new documentation.

**Migration compatibility rule:** do not destructively remove historical database columns, persisted room-term JSON properties, or historical event/state values merely because the new workflow no longer uses them. First identify every reference and distinguish:
1. active behavior that must be removed or replaced;
2. legacy data that must remain readable;
3. historical events that must remain auditable.

No destructive schema migration is authorized by this decision alone.

### 2.2 Mutual completion → payout eligibility

A transaction becomes eligible to enter the future seller-payout queue only after:
- the Buyer explicitly confirms completion; and
- the Seller explicitly confirms completion.

One party's confirmation alone is not enough. It must not create payout eligibility, a payout instruction, or a disbursement.

Actual Admin payout processing and seller settlement remain outside FE-4E.1 and belong to later FE-4F work.

### 2.3 Mutual refund consent

Either Buyer or Seller may initiate a refund request.

- The initiator's action records that participant's consent to the refund.
- The other participant must separately consent.
- A refund is not ready for Admin merely because one participant requested it.
- Both participants must select the same outcome before the Payment Intent is resolved.

Refund amount:
- Refund only `PaymentIntent.transactionAmount`.
- Do not refund `feeAmount`.
- Never use `totalAmount` as the refund amount.
- No partial refund in this milestone.
- The amount must be a positive integer in the Payment Intent's exact currency.

Refund beneficiary:
- The Buyer is the refund beneficiary.
- Reuse the existing Buyer bank destination bound to the same room and participant.
- Never accept bank details or beneficiary overrides from the client as part of a refund request.
- Validate the persisted destination and its room/participant ownership on the server.
- Verify encrypted destination data using the existing AES-GCM/AAD binding.
- Never expose decrypted bank details in refund API responses or ordinary logs.

### 2.4 Conflicting choices — agreed resolution rule

**Agreed:** both participants must confirm the same outcome. If their current choices differ, the resolution remains pending.

Examples:
- Buyer selects completion; Seller has not selected: pending.
- Buyer selects completion; Seller selects refund: pending conflict.
- Seller changes their own pending choice to completion: mutual completion may resolve.
- Either participant changes their own pending choice before mutual resolution: record the change as a new append-only event.
- The same applies in the opposite direction for refund.

A participant may change only their own pending choice. A participant must never be able to alter the other participant's choice.

Until both participants select the same outcome:
- no payout eligibility;
- no refund readiness;
- no Admin disbursement;
- no terminal resolution.

When both choices match, exactly one outcome may win for that Payment Intent. The completion and refund paths must not both become successful.

### 2.5 No invented expiry or dispute policy

Do not add an arbitrary pending-consent expiry (for example, 72 hours) without explicit approval.

Do not introduce new dispute-based blockers or hidden eligibility conditions without documenting the current implemented dispute model and obtaining a business decision where needed. Preserve existing security and payment-evidence checks.

## 3. Shared resolution model — required architectural property

Do not implement completion and refund as two independent state machines that can each resolve the same Payment Intent.

They must share one authoritative resolution boundary, or an equivalent database-enforced design, so that a Payment Intent can resolve to at most one outcome:

- `COMPLETION`; or
- `REFUND`.

The implementation must support per-participant choices and append-only choice history. The exact table and enum names are implementation decisions, not yet finalized.

Required invariants:
1. One active resolution aggregate per Payment Intent.
2. Exactly the two active room participants may make choices: one Buyer and one Seller.
3. Each participant can update only their own pending choice.
4. Every choice or choice change creates immutable audit evidence.
5. A resolution can become successful only when both participants choose the same outcome.
6. `COMPLETION` and `REFUND` are mutually exclusive.
7. Concurrent requests cannot resolve both outcomes.
8. Repeated requests are idempotent where the same idempotency key and request fingerprint are reused.
9. Reusing an idempotency key with a different request fingerprint must conflict.
10. No client-supplied amount, role, participant ID, Payment Intent ID binding, or bank beneficiary may override server-authoritative data.
11. No terminal room or Payment Intent state may be silently reopened.
12. Existing payment evidence remains immutable and must be verified before either outcome can resolve.

## 4. FE-4E.1 refund eligibility and evidence checks

A refund choice/request must be rejected unless the server verifies all applicable conditions:

- The Payment Intent exists and belongs to the specified room.
- The Payment Intent is `CONFIRMED`.
- `confirmedAt` is present.
- The actor is an active participant in that room.
- The room has exactly the expected active Buyer and Seller participants.
- The Payment Intent's Buyer participant binding matches the actual Buyer participant.
- The refund beneficiary is the persisted Buyer bank destination for that same room and participant.
- The Buyer bank destination exists, is valid, and can be authenticated/decrypted using the established cryptographic binding.
- The immutable payment evidence is present and consistent:
  - a `PAYMENT_CONFIRMED` Payment Intent event;
  - the matching Provider Inbox event is `PROCESSED`;
  - provider reference, amount, and currency agree with the confirmed Payment Intent evidence.
- Amount and currency are derived from trusted Payment Intent data, not client input.
- The Payment Intent has not already resolved to completion or refund.
- No duplicate active resolution or refund request can be created.

Payment collection amount and refund amount are different concepts:
- Buyer payment confirmation evidence checks the amount actually collected, including the fee where the provider contract defines that as `totalAmount`.
- Refund principal is `transactionAmount` only.
- Do not accidentally compare or refund the wrong amount field.

Do not rely on frontend state, client-provided role labels, or a client assertion that payment was completed.

## 5. Concurrency, transaction boundaries, and database integrity

The implementation must be safe under simultaneous Buyer/Seller actions and competing completion/refund requests.

Within a single database transaction:
1. Lock the relevant room and Payment Intent in a consistent lock order.
2. Reload and validate the authoritative room, participant, Payment Intent, and evidence state.
3. Create or update only the acting participant's pending choice.
4. Append immutable choice/event evidence.
5. Re-evaluate both participants' current choices.
6. Resolve only if both choices match and the Payment Intent has no prior resolution.
7. Enforce the same invariant at the database layer wherever practical.

Do not rely on application-level checks alone for uniqueness or mutually exclusive resolution.

Test:
- two participants choosing the same outcome concurrently;
- conflicting completion/refund choices;
- simultaneous completion and refund requests;
- repeated identical requests;
- idempotency-key reuse with changed payload;
- duplicate event delivery or retry;
- attempts to change another participant's choice;
- attempts to resolve an already resolved Payment Intent;
- transaction rollback after a partial failure.

Ambiguous database or external-operation outcomes must not trigger an unsafe automatic retry that could duplicate a financial action. FE-4E.1 does not perform an external transfer.

## 6. Security requirements

Security remains the highest priority.

### Authorization and identity
- Use authenticated server-side principal identity.
- Enforce active room membership and EndUser-only access for participant mutations.
- Derive the participant and role from the database; never trust client-supplied role or participant identifiers.
- Verify room ownership/binding for every Payment Intent and bank destination access.
- Admin read access must not imply participant mutation authority.
- Do not add Admin disbursement permissions to FE-4E.1.

### Integrity and injection resistance
- Use parameterized Drizzle/database operations.
- Audit dynamic SQL and reject unsafe user-controlled query fragments.
- Validate all state transitions server-side.
- Use database constraints, unique indexes, and immutable-event protections.
- Do not silently overwrite conflicting or immutable financial evidence.

### Sensitive data
- Keep Buyer bank details encrypted under the existing personal-data encryption policy.
- Do not encrypt general transaction/business data such as terms, amounts, statuses, timestamps, or ordinary metadata unless separately approved.
- Do not log plaintext bank details, secrets, credentials, or full sensitive payloads.
- Do not return decrypted bank destination values from refund endpoints.

### Auditability
- Record actor, participant, previous choice, new choice, Payment Intent, room, and timestamp as appropriate.
- Choice history must be append-only.
- A current-choice projection may be updated only in a way that preserves the immutable event history.
- Rejected attempts and conflicts should be observable through safe structured audit/logging without leaking sensitive data.

## 7. FE-4E.1 scope boundary

### Included
- Remove delivery/inspection as active workflow requirements.
- Shared mutually exclusive completion/refund resolution foundation.
- Per-participant pending choice and choice-change behavior.
- Mutual completion confirmation.
- Mutual refund request/consent.
- Refund eligibility and Buyer beneficiary validation.
- Idempotency, concurrency controls, database constraints, immutable audit evidence.
- Participant API and UI for choosing/changing a pending outcome.
- Tests and engineering documentation.

### Explicitly excluded
- Admin refund processing.
- Admin maker-checker approval.
- Actual bank transfer or payment-provider refund API.
- Seller payout execution or settlement.
- Manual transfer evidence.
- Production payment-provider adapter or live-money enablement.
- Pending-consent expiry.
- New dispute policy not already approved.

FE-4E.1 may record that mutual completion makes a transaction **payout-eligible**. It must not create or execute a seller payout. FE-4F will implement the payout queue and settlement simulation.

## 8. Current repository and Git checkpoint

Last known user-provided Git state before this handoff:

```text
ad9d135 (HEAD -> feat/fe4e1-refund-request, origin/main, origin/HEAD)
Merge pull request #16 from troibandeptrai/feat/fe4e-refund-workflow

1600c24 (origin/feat/fe4e-refund-workflow, feat/fe4e-refund-workflow)
docs(fe4e): add session handoff and evidence test hardening

b08416f Merge pull request #15 from troibandeptrai/feat/fe4e-refund-workflow

3354022 chore(fe4e): checkpoint refund contract and evidence hardening
```

Important:
- This is the last known state, not a guarantee of the current working tree.
- FE-4E.1 implementation had not started at the time of this checkpoint.
- Confirm current branch, `git status`, and recent commits before editing.
- Do not reset, stash, stage, commit, or push unrelated work.
- Do not claim tests passed unless they were actually run and their output reviewed.

## 9. Known code areas requiring a complete repository audit

Initial source inspection on `main` at `ad9d135` found these known references. This is not a complete file inventory; search the full repository before editing.

### API
- `apps/api/src/rooms/create-room.dto.ts`
  - Existing schema requires `deliveryConditions`, `deliveryPeriodHours`, and `inspectionPeriodHours`.
- `apps/api/src/rooms/rooms.service.ts`
  - Existing room-term persistence includes delivery and inspection properties.
- `apps/api/src/rooms/`
  - Inspect room lifecycle, participant membership, guards, and room state handling.
- `apps/api/src/payments/`
  - Inspect Payment Intent confirmation, reconciliation evidence, and payment event handling.
- `apps/api/src/database/schema.ts`
  - Inspect current tables, enums, foreign keys, indexes, and immutable evidence constraints.
- `apps/api/db/migrations/`
  - Latest known immutable payment evidence migration is `0015_immutable_payment_evidence.sql`.
- `apps/api/src/database/migrate.ts`
  - New migration must have its own explicit disposable-test-database gate; do not assume earlier migration gates protect it.
- `apps/api/src/app.module.ts`
  - Add a dedicated module only if the architecture requires it; preserve module boundaries and avoid circular dependencies.

### Web
- `apps/web/src/domain/rules.ts`
  - Old states/events include delivery and inspection concepts such as `WAITING_FOR_DELIVERY`, `INSPECTION`, `DELIVERY_SUBMITTED`, `INSPECTION_STARTED`, and `BUYER_CONFIRMED`.
- Search all web pages, components, API clients, validation schemas, tests, fixtures, and copy for delivery/inspection assumptions.
- Remove obsolete user-facing instructions from the new workflow without breaking historical records or unrelated room setup.

### Repository-wide search targets

At minimum search for:
- `deliveryConditions`
- `deliveryPeriodHours`
- `inspectionPeriodHours`
- `WAITING_FOR_DELIVERY`
- `INSPECTION`
- `DELIVERY_SUBMITTED`
- `INSPECTION_STARTED`
- `BUYER_CONFIRMED`
- existing completion, dispute, refund, and payout states/events
- `transactionAmount`, `feeAmount`, `totalAmount`
- `PAYMENT_CONFIRMED`
- Provider Inbox `PROCESSED`
- participant bank destination reads and decrypt paths

For every match, classify whether it is active logic, UI, test/fixture, migration/schema compatibility, or historical documentation.

## 10. Isolated PostgreSQL test environment — safety boundary

Known isolated FE-4E test environment:

- Container: `escrow-platform-fe4e-test-postgres`
- PostgreSQL: 18.7
- Test database: `escrow_platform_test_fe4e`
- User: `escrow_test`
- Host port: `127.0.0.1:55433` → container port `5432`
- Container backend address previously observed: `172.17.0.2`
- Development database uses `127.0.0.1:55432` and must not be used for disposable migration tests.

Known test environment variables:

```powershell
$env:NODE_ENV = "test"
$env:DATABASE_URL = "postgresql://escrow_test:<hex-secret>@127.0.0.1:55433/escrow_platform_test_fe4e"
$env:NGUOITRUNGGIAN_CONFIRM_LEDGER_MIGRATION = "true"
$env:NGUOITRUNGGIAN_CONFIRM_LEDGER_TEST_DATABASE = "true"
$env:NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_DATABASE_NAME = "escrow_platform_test_fe4e"
$env:NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_SERVER_ADDRESS = "172.17.0.2"
$env:NGUOITRUNGGIAN_EXPECTED_LEDGER_TEST_SERVER_PORT = "5432"
```

The placeholder above is documentation only. Never print, commit, or request the actual secret.

Safety requirements:
- Never run migrations or destructive tests against port `55432`.
- Do not edit `apps/api/.env` to point at the test database.
- Do not stop, remove, reset, or delete the development container or its volume.
- A new migration must fail closed unless its own exact test-database safeguards pass.
- Verify the actual container address before running a migration; do not assume the old address is unchanged.
- Keep the 0009/0010 sensitive-data migrations deferred unless their separate approved gate is intentionally addressed.

## 11. Required implementation workflow for the next session

### Phase A — verify working tree and inspect source
1. Confirm branch and working tree:
   - `git status --short --branch`
   - `git log --oneline --decorate -8`
2. Confirm the current branch is `feat/fe4e1-refund-request`.
3. Search the entire repository for delivery/inspection and existing outcome/refund/payout concepts.
4. Read the complete relevant API, schema, migration runner, web, and test files.
5. Produce a file-by-file implementation plan based on actual current source, not assumptions from this handoff.

### Phase B — finalize domain and database design
1. Define the shared Payment Intent resolution aggregate.
2. Define allowed outcomes and per-participant choice states.
3. Define append-only event evidence and current-choice representation.
4. Define database uniqueness and mutual-exclusion constraints.
5. Define transaction locking order and idempotency fingerprint.
6. Define API authorization and DTO contracts.
7. Review migration rollback/compatibility and test-database safety before applying changes.

### Phase C — implement cohesive FE-4E.1 package
Implement the API, database, frontend, tests, and docs as one coherent milestone package. Do not leave the frontend presenting a workflow the backend does not enforce.

### Phase D — verify
At minimum:
- API typecheck/build/lint;
- web typecheck/build/lint;
- unit and service integration tests;
- database migration tests on the isolated FE-4E database only;
- authorization/ownership tests;
- immutable evidence and state-transition tests;
- concurrent resolution tests;
- idempotency/retry tests;
- `git diff --check`;
- PowerShell parser preflight for any generated `.ps1` patch script.

Review all changed files and test output before declaring the milestone complete.

### Phase E — checkpoint
- Update this handoff with actual files changed, tests run and results, unresolved risks, and next steps.
- Do not stage, commit, or push until the user explicitly authorizes it.
- Preserve unrelated working-tree changes.

## 12. Definition of done for FE-4E.1

FE-4E.1 is not complete until all of the following are true:

- Delivery/inspection are no longer active prerequisites in the new product workflow.
- Legacy records remain safely readable.
- Both parties must confirm completion before the transaction becomes payout-eligible.
- Both parties must consent to the same refund outcome before refund becomes ready for later Admin processing.
- Conflicting choices remain pending and each participant can change only their own pending choice.
- A Payment Intent cannot resolve to both completion and refund.
- Refund amount is exactly `transactionAmount`, excluding fee.
- Buyer bank destination is server-derived, room-bound, participant-bound, and cryptographically validated.
- Payment evidence is verified from authoritative persisted records.
- Authorization, idempotency, concurrency, immutable audit, and database integrity are tested.
- UI, API, domain rules, schema, tests, and docs agree.
- All relevant checks pass and the reviewed Git diff contains no unrelated or unsafe changes.

---

**Next action:** inspect the current local branch and complete repository references, then design the shared mutually exclusive resolution model before writing the migration or implementation patch.
