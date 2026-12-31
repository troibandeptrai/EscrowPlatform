# nguoitrunggian Security Audit Hardening – 2026-12-12

## Scope and findings

The local source bundle was audited on branch `fix/fe4a-bank-destination-hardening-2026-12-12` at HEAD `f015dc9ecfca4bc2aeb9b19c0190fc4f41619fa7`.

This hardening scope is intentionally limited to personal data and user financial-account details:

- `room_participants.display_name` and `room_participants.phone_number` are application-level encrypted using AES-256-GCM.
- `participant_bank_destinations` already stores bank account number and account-holder name as AES-256-GCM ciphertext using its separate `BANK_DESTINATION_ENCRYPTION_KEY`.
- Public bank catalogue identifiers (`bankCode`, `bankName`) remain queryable; they identify institutions, not a participant's account credentials.
- `rooms.terms` remains ordinary JSONB. Transaction terms, descriptions, delivery conditions, amount, fee, currency, status, timestamps, Room Code and operational identifiers are not application-encrypted by this slice.
- Payment-intent event metadata is constrained by a strict allowlist to prevent accidental PII or secret additions.
- Application raw PostgreSQL query calls use bound parameters or trusted migration SQL. A TypeScript AST regression test scans API source and database scripts, rejecting dynamic query strings, `sql.raw()` and unsafe query APIs.
- Production API bootstrap failures emit a generic message instead of an exception stack.

## Encryption design

- Participant PII uses AES-256-GCM with a 32-byte canonical Base64 key named `PERSONAL_DATA_ENCRYPTION_KEY`.
- Each encryption uses a fresh 96-bit random IV and a 128-bit authentication tag.
- AAD binds participant ciphertext to its purpose, room UUID and participant UUID.
- The encrypted participant payload contains only `displayName` and `phoneNumber`.
- Bank account number and account-holder name remain under the separate `BANK_DESTINATION_ENCRYPTION_KEY` mechanism. The two encryption domains are not coupled.
- Loss of either key makes its corresponding protected data unrecoverable. Back up both keys securely before relying on the encrypted records; never commit `.env` or print keys. Key rotation requires a separate versioned re-encryption operation.
- Application-level encryption does not replace database access control, storage encryption, TLS, backup protection or authorization checks.

## Safe rollout order (development database only)

1. Stop the API and background workers. Create and verify a restorable backup of the development database. Confirm `DATABASE_URL` targets development, not production.
2. Ensure the personal-data key exists in `apps/api/.env`, is ignored and untracked by Git, and is backed up securely. The key setup script creates a key only when absent and never prints or replaces it.
3. Set `$env:NGUOITRUNGGIAN_EXPECTED_DATABASE_NAME = 'escrow_platform'` and `$env:NGUOITRUNGGIAN_CONFIRM_SENSITIVE_DATA_MIGRATION = 'true'`. For a remote development database only, set `$env:NGUOITRUNGGIAN_ALLOW_REMOTE_DEV_DATABASE = 'true'` after independently confirming the target. Run `pnpm api:db:migrate`; migration 0009 adds only participant PII ciphertext columns. Migration 0010 remains deferred.
4. Set `$env:NGUOITRUNGGIAN_ALLOW_SENSITIVE_DATA_BACKFILL = 'true'` and run `pnpm --filter @escrow/api db:backfill-sensitive-data`. The script migrates participant display names and phone numbers in 100-row transactions and clears those plaintext columns atomically per row. It does not read or transform `rooms.terms`.
5. Set `$env:NGUOITRUNGGIAN_CONFIRM_SENSITIVE_DATA_FINALIZATION = 'true'` and run `pnpm --filter @escrow/api db:finalize-sensitive-data`. The finalizer verifies participant PII backfill, applies migration 0010 and records it. It does not alter `rooms.terms`.
6. Start the API only after finalization. The new application code expects encrypted participant PII columns and fails closed when `PERSONAL_DATA_ENCRYPTION_KEY` is absent or malformed. All API replicas must use the same key.
7. Run the verification checks below, including read/write API tests for participant PII and bank destinations.

Do not use these local scripts for production. A production rollout needs a separately reviewed backup, key custody, maintenance-window, restore and multi-instance deployment plan.

## Verification

```powershell
pnpm --filter @escrow/api exec tsx scripts/test-security-hardening.ts
pnpm --filter @escrow/api test:sql-injection-db
pnpm --filter @escrow/api exec tsx scripts/test-bank-destination-hardening.ts
pnpm --filter @escrow/api exec tsx scripts/test-payment-intent-policy.ts
pnpm api:typecheck
pnpm api:build
pnpm check
```

The SQL database smoke test is read-only. It demonstrates that a hostile-looking string passed as `$1` remains a text value, verifies that room terms remain JSONB, and verifies participant PII ciphertext storage after finalization. It does not replace source review or endpoint authorization tests.

## Audit boundaries

This slice does not encrypt transaction terms, numeric transaction fields, operational identifiers, status or timestamps at application layer. It does not enable a live payment provider, set a fee policy, implement a webhook, or certify production readiness. It does not verify bank-account ownership. SQL Injection defenses rely on bound parameters / Drizzle query builders; input validation is complementary, not a substitute.
