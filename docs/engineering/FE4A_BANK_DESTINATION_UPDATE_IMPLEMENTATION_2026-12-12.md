# FE-4A Bank Destination Update — Implementation Note

- Date: 2026-12-12
- Scope: controlled update endpoint, transactional audit record, and encryption-key setup guidance.

## API

`PATCH /api/v1/rooms/:roomId/bank-destination`

The request body uses the existing strict bank-destination DTO (`bankCode`, `bankName`, `accountNumber`, `accountHolderName`). The endpoint returns the same safe response shape as GET: masked account number and masked account-holder name only.

## Authorization and lifecycle policy

- The room membership guard protects the room-scoped controller.
- The end-user-only guard rejects administrator sessions.
- The authenticated principal is taken from the session, never from the request body.
- The principal must be an active participant and can update only their own participant destination.
- The room row is locked inside the transaction before checking lifecycle state.
- Updates are permitted only while the room is `WAITING_FOR_PARTICIPANT` and only for the room creator. Once the second participant joins and the room moves to `WAITING_FOR_PAYMENT`, PATCH is rejected.
- Missing destinations return 404. Disallowed room states return 409.
- The destination row is locked before update. The replacement payload is encrypted with AES-256-GCM and the existing room/participant AAD binding.

This uses the existing authenticated session only before the second participant joins. It does not add step-up authentication or prove that a bank account belongs to the participant. Those capabilities must not be claimed.

## Server-side bank catalogue validation

- The API validates `bankCode` and the matching canonical `shortName` against the VietQR bank catalogue for room creation, Room Code claim, existing-room backfill, and PATCH.
- The API caches a successfully loaded catalogue for 24 hours and refreshes it on expiry. Concurrent refresh requests share one in-flight fetch.
- If the catalogue cannot be fetched or is malformed, writes fail closed with HTTP 503. Unknown codes or mismatched names return HTTP 400.
- Client-provided bank names are never persisted as canonical values; the backend persists the provider catalogue values.

## Audit

`bank_destination_audit_logs` records the actor principal, room, participant, action, and timestamp in the same database transaction as the update. It deliberately excludes plaintext account details, ciphertext, IV, authentication tag, and encryption keys. If audit insertion fails, the destination update rolls back.

## Encryption key

Set `BANK_DESTINATION_ENCRYPTION_KEY` in `apps/api/.env` to a Base64-encoded 32-byte random key. Generate a unique value with:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"
```

Keep this key backed up in an approved secret store and retain it for the lifetime of encrypted bank-destination records. Rotating or losing it without a controlled re-encryption process makes existing data unreadable. Never commit `.env` or the real key. The repository `.env.example` contains an empty placeholder only.

## Migration and verification

No database migration is required for this hardening patch. Run `pnpm --filter @escrow/api exec tsx scripts/test-bank-destination-hardening.ts`, `pnpm api:typecheck`, `pnpm api:build`, and the root `pnpm check`. API/browser verification must cover creator-only update before claim, PATCH rejection after the second participant joins, non-member rejection, admin rejection, invalid bank-code/name rejection, catalogue-provider outage (503), masking, audit insertion, and rollback on audit failure. A successful compile alone is not evidence that those runtime cases passed.
