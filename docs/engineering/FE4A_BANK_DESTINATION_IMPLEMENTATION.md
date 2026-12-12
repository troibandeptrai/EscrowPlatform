# FE-4A — Room-scoped Bank Destination

**Status:** Implementation patch prepared; local migration and API/browser tests pending.

## Approved behavior

- Each participant may save exactly one bank destination per room.
- The creator submits the destination with room creation.
- The claimant submits the destination with the one-time Room Code claim; server-derived role remains authoritative.
- Destinations are not profile defaults and are never reused across rooms.
- Buyer destination is reserved for a possible future refund; Seller destination is reserved for a possible future payout.
- A participant destination is not the provider collection account and is never used to generate a payment QR.

## Data protection

- Bank account number and account-holder name are encrypted together with AES-256-GCM before database insertion.
- The encryption key is `BANK_DESTINATION_ENCRYPTION_KEY`, a canonical base64-encoded 32-byte key stored only in the ignored local API `.env` file or deployment secret manager.
- The AES-GCM additional authenticated data binds ciphertext to the room ID and participant ID.
- Ordinary API reads return only the current participant's masked destination. They do not return plaintext, ciphertext, IV, or authentication tag.
- API writes are one-time and immutable in the current workflow. A separate audited, step-up-authenticated destination-change workflow is not part of FE-4A.
- The bank catalogue and ownership-verification provider remain unresolved; user-entered bank identifiers are not represented as verified bank data.

## API

- `POST /api/v1/rooms` requires `bankDestination` and stores it in the same database transaction as room and creator membership creation.
- `POST /api/v1/rooms/claim` requires `bankDestination` and stores it in the same transaction as Room Code consumption and claimant membership creation.
- `GET /api/v1/rooms/{roomId}/bank-destination` returns the authenticated participant's own masked destination only.
- `POST /api/v1/rooms/{roomId}/bank-destination` is a one-time backfill route for existing rooms in `WAITING_FOR_PARTICIPANT` (creator only) or `WAITING_FOR_PAYMENT` (active participant only), when no destination exists.
- Room resource membership and USER-only guards protect the room-scoped routes; ADMIN does not receive participant bank-destination access through this API.

## Verification

Run the migration, `pnpm check`, the FE-4A test script, the read-only local DB ciphertext inspection, and the existing FE-3 API tests after the patch is applied. The tests use synthetic bank records only. Passing local tests is not proof of bank account ownership, provider connectivity, or live-money capability.

---

## Superseding implementation status - 2026-12-12

The original status above describes the initial FE-4A implementation before PR #11. It is retained as historical context. PR #11 subsequently delivered the searchable catalogue and destination update UI/API. FE-4A.1 on the local branch adds independent backend bank-catalogue validation and restricts PATCH to the room creator while the room is `WAITING_FOR_PARTICIPANT`; PATCH is rejected once the second participant joins. The original POST backfill remains limited to a missing destination.

The user reported PASS for the FE-4A.1 hardening test, API typecheck/build, full `pnpm check`, `git diff --check`, and the corresponding browser scenarios on 2026-12-12. The FE-4A.1 branch is local and has not been committed or pushed. Bank account ownership is not verified, and all financial operations remain mock/sandbox only.

See `FE4A_BANK_DESTINATION_UPDATE_IMPLEMENTATION_2026-12-12.md` and `SESSION_HANDOFF_2026-12-12_FE3_FE4A_CLOSEOUT.md` for the current policy and handoff.