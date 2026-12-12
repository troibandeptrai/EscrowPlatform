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
- Updates are permitted only while the room is `WAITING_FOR_PAYMENT`, or while it is `WAITING_FOR_PARTICIPANT` for the room creator.
- Missing destinations return 404. Disallowed room states return 409.
- The destination row is locked before update. The replacement payload is encrypted with AES-256-GCM and the existing room/participant AAD binding.

This uses the existing authenticated session. It does not add step-up authentication or prove that a bank account belongs to the participant. Those capabilities must not be claimed.

## Audit

`bank_destination_audit_logs` records the actor principal, room, participant, action, and timestamp in the same database transaction as the update. It deliberately excludes plaintext account details, ciphertext, IV, authentication tag, and encryption keys. If audit insertion fails, the destination update rolls back.

## Encryption key

Set `BANK_DESTINATION_ENCRYPTION_KEY` in `apps/api/.env` to a Base64-encoded 32-byte random key. Generate a unique value with:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"
```

Keep this key backed up in an approved secret store and retain it for the lifetime of encrypted bank-destination records. Rotating or losing it without a controlled re-encryption process makes existing data unreadable. Never commit `.env` or the real key. The repository `.env.example` contains an empty placeholder only.

## Migration and verification

Apply the new migration with `pnpm api:db:migrate`, then run `pnpm api:typecheck`, `pnpm api:build`, and the root `pnpm check`. API/browser verification must cover owner update, non-member rejection, admin rejection, disallowed lifecycle states, masking, audit insertion, and rollback on audit failure. A successful compile alone is not evidence that those runtime cases passed.
