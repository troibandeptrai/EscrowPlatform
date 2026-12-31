# FE-4B — Payment Intent backend foundation

**Status:** backend foundation implemented and locally verified on 2026-12-12. Migrations 0008 and 0009 were applied to the disposable PostgreSQL test database; migration 0010 remains deferred. Changes are not committed or pushed. This is not production payment readiness.

## Implemented in this slice

- Adds `fee_quotes`, `payment_intents`, and `payment_intent_events` with foreign keys, amount constraints, idempotency uniqueness, provider-reference uniqueness, and one-active-intent-per-room enforcement.
- Adds a backend-only `PaymentProvider` port and a deterministic `MockPaymentProvider` adapter. The mock always reports `PENDING`; it cannot observe or confirm a real bank transfer.
- Adds buyer-only `POST /api/v1/rooms/:roomId/payment-intents` with a required `Idempotency-Key`, room row-lock serialization, server-derived amount/terms, safe integer validation, and audit events.
- Adds member-only `GET /api/v1/rooms/:roomId/payment-intents/current` for the current intent status.
- Requires both active room participants to have accepted the room terms before intent creation.
- Uses a canonical SHA-256 fingerprint over room terms and transaction amount because the current room model has no independent `termsVersion` field.
- Expires overdue `CREATED` / `PENDING` intents lazily on create/read. Room lifecycle expiry also expires these intents and inserts audit events in the same PostgreSQL transaction as room expiry. A `DETECTED` intent prevents automatic room expiry pending reconciliation.
- Adds policy-level tests for stable fingerprints, fee-quote validation, idempotency hashes, state-transition rules, and mock-provider safety.

## Deliberately disabled

The default `UnconfiguredFeeQuoteProvider` returns HTTP 503. This is intentional: nguoitrunggian's fee formula, rounding rules, caps, thresholds, and policy version have not been approved. The API must not silently assume a zero fee or create a payable amount from the transaction amount alone.

Consequently, the customer-facing POST route is structurally present but cannot create a Payment Intent until a reviewed Fee Quote provider is configured. The mock provider is not a substitute for payOS, a bank confirmation, custody, or escrow settlement.

## Security boundaries

- The client cannot submit or override transaction amount, fee, total, currency, provider, buyer identity, or terms fingerprint.
- Only an authenticated `USER` who is the room's Buyer can create an intent. An Admin session is rejected by the end-user guard.
- Seller and Buyer may read the safe current status; room membership is checked at the controller boundary and again in the service.
- Raw Idempotency-Key values are not persisted; only SHA-256 hashes are stored.
- `PENDING` cannot transition directly to `CONFIRMED` under the state policy. There is no public mark-as-paid route and no webhook route in this slice.
- FE-4C provider-neutral webhook inbox, test-only HMAC verification, replay protection, deduplication, reconciliation, retry, and manual-review foundation are implemented and covered by PostgreSQL integration tests. Production provider-specific verification remains gated until a provider is selected.

## Verification performed (2026-12-12)

- Migrations 0001-0009 applied successfully to escrow_platform_payment_test_20261212.
- Migration 0010 was deliberately deferred. The test database retains the legacy plaintext columns; no finalization was performed.
- Payment Intent policy tests: PASS (user-reported).
- PostgreSQL integration: 6/6 PASS, covering fail-closed fee provider behavior, Buyer/Seller authorization in the service, idempotency replay, changed-request conflict, and concurrent creation.
- Room lifecycle integration: 3/3 PASS, covering PENDING expiry, DETECTED reconciliation hold, and transaction rollback when event insertion fails.
- HTTP/session authorization integration: PASS, covering missing/expired/revoked sessions, Buyer/Seller reads, non-member denial, Admin denial, Seller create denial, Idempotency-Key validation, and fail-closed HTTP 503.
- Temporary test fixtures, trigger, and test harness files were removed after their runs.
- API typecheck, API build, and the repository pnpm check passed after the lifecycle patch.
- The HTTP integration test used the compiled NestJS application. It did not test a successful HTTP Payment Intent creation because the production Fee Quote Provider remains intentionally unconfigured.

The PostgreSQL, lifecycle, and HTTP integration harnesses were temporary local test files and were removed after execution. These results are verified local runs, not a committed or CI-managed integration suite.

## Known limitations / next gates

1. Approve and version the actual nguoitrunggian fee formula, rounding rules, caps, thresholds, and policy version before enabling Fee Quote generation.
2. Implement a reviewed Fee Quote Provider. The test-only fee fixture is not a production fee policy.
3. Add retained PostgreSQL and HTTP integration tests to the repository or CI so these checks can be repeated automatically.
4. Exercise successful Payment Intent creation through HTTP only after a reviewed Fee Quote Provider is configured.
5. Implement provider callback authentication, replay protection, event deduplication, and authoritative amount reconciliation in FE-4C.
6. Review lifecycle handling for provider-detected payments and define the reconciliation/manual-review policy.
7. Keep frontend payment integration disabled until the immutable Fee Quote contract and payment display semantics are approved.
8. Do not enable live collection, custody, conditional hold/release, refunds, payouts, or settlement in this implementation phase.
## Local verification commands

```powershell
pnpm --filter @escrow/api exec tsx scripts/test-payment-intent-policy.ts
pnpm api:typecheck
pnpm api:build
pnpm check
```

Apply the new SQL migration only to a disposable/development database after reviewing it:

```powershell
pnpm api:db:migrate
```

Do not run the migration against production as part of this implementation slice.
