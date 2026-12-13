# FE-4A Bank Destination — Gap Analysis and Next Work

- **Assessment date:** 2026-12-12
- **Repository:** `troibandeptrai/EscrowPlatform`
- **Assessed baseline:** `main` at `100e1ea762f12c65f14413c3c2c4b7b34cd49a58`
- **Feature commit:** `bc3abe5ef6244962da0544b485eb7c07926a2a30`
**Pull request:** [#9 — feat(fe4a): add room-scoped bank destinations](https://github.com/troibandeptrai/EscrowPlatform/pull/9)

> This document supplements the existing G0, API contract, FE-3, and FE-4A documents. It does not replace or edit those source documents.

## 1. Current implementation status

PR #9 was merged into `main` on 2026-12-11. The repository contains the FE-4A frontend, API, crypto service, database migration, and PowerShell test scripts.

The existence of implementation code and test scripts must not be reported as proof that the migration or tests passed. The original `FE4A_BANK_DESTINATION_IMPLEMENTATION.md` states that local migration and API/browser verification were pending. No FE-4A passing CI status was found for the feature commit during this assessment.

### 1.1 Implemented in source

- A room-scoped bank destination is collected from the room creator during room creation.
- The claimant supplies their own destination during the one-time Room Code claim.
- The server derives the claimant role; the client does not choose the joining role.
- Each participant's destination is associated with that participant and room.
- Account number and account-holder name are encrypted together using AES-256-GCM.
- AES-GCM AAD binds the encrypted payload to the room ID and participant ID.
- Ordinary reads return masked account number and masked account-holder name for the authenticated participant only.
- Room membership and end-user guards protect the bank-destination read/write routes. An admin does not receive participant destination access through these routes.
- A one-time backfill route exists for eligible existing rooms where no destination has yet been saved.
- Database constraints enforce unique destination rows for a participant/room.
- The current write flow rejects a second save with HTTP 409; the destination is immutable in the current FE-4A implementation.

### 1.2 Main source paths

| Area | Path |
|---|---|
| Creation form | `apps/web/src/features/create/CreateRoomWizard.tsx` |
| Claim form | `apps/web/src/features/join/ApiJoinRoomPanel.tsx` |
| Saved destination panel | `apps/web/src/features/room/BankDestinationPanel.tsx` |
| Frontend API adapter | `apps/web/src/infrastructure/http/bank-destination-api.ts` |
| Request validation | `apps/api/src/rooms/bank-destination.dto.ts` |
| Destination service | `apps/api/src/rooms/bank-destination.service.ts` |
| Encryption and masking | `apps/api/src/rooms/bank-destination.crypto.ts` |
| Room API routes | `apps/api/src/rooms/rooms.controller.ts` |
| Room creation persistence | `apps/api/src/rooms/rooms.service.ts` |
| Database migration | `apps/api/db/migrations/0006_room_scoped_bank_destinations.sql` |
| Integration test | `Test-FE4A-Bank-Destination.ps1` |
| Concurrent claim test | `Test-FE4A-Concurrent-Claim.ps1` |

## 2. Gaps against the requested bank form

The requested user-facing form is:

- **Ngân hàng nhận tiền** — searchable bank selection, not a free-text bank-code field.
- **Số tài khoản** — account number input.
- **Tên chủ tài khoản** — account holder input.

The current implementation is not yet equivalent to that form.

### 2.1 Searchable bank catalogue — not implemented

The creation, claim, and saved-destination backfill forms currently collect `bankCode` and `bankName` as separate free-text fields. There is no shared bank-catalogue module, searchable selector, or authoritative catalogue validation in FE-4A.

Required work:

1. Select and document a maintained Vietnam bank-catalogue source before coding the catalogue. The source and update policy must be explicit; do not label a three-bank sample as a complete list.
2. Add one shared catalogue representation used by room creation, Room Code claim, and the bank-destination panel.
3. Add a searchable and keyboard-accessible selector. Search should match the bank's display name and approved aliases.
4. Persist the selected bank as a catalogue-backed choice, not as an arbitrary bank name typed by the user.
5. Validate the selected catalogue entry on the backend; reject unknown or stale entries.
6. Keep the displayed bank name consistent across create, claim, read, and edit flows.

**Unresolved decision:** the authoritative catalogue provider/source and its canonical bank identifier have not yet been approved. This must be decided before the catalogue implementation is treated as production-grade.

### 2.2 Remove manual Bank ID/BIN entry — not implemented

Current UI labels the mandatory `bankCode` input as **Mã ngân hàng / BIN**. The API DTO also currently requires `bankCode` and `bankName` from the client.

Required behavior:

- The user must not be asked to know or type a Bank ID/BIN/code.
- The user selects a bank by its name in the catalogue.
- Any canonical identifier needed internally must be resolved by the application from the selected catalogue entry and validated by the backend.
- Do not accept a client-supplied arbitrary code as proof that a bank is valid.

Removing the manual field from the UI alone is insufficient: the frontend payload, DTO, service, database mapping, API response, and test fixtures must be updated consistently.

This requirement concerns removing the user-entered Bank ID/BIN field. Whether an internal canonical bank identifier remains in storage is a separate data-model decision and must be documented rather than silently conflated with the form field.

### 2.3 Edit an already-saved destination — not implemented

The current `BankDestinationPanel` switches to a read-only summary when a destination exists. The frontend adapter exposes `GET` and `POST` only. The service explicitly rejects a second save with HTTP 409.

Required work:

1. Add an explicit edit state and form in `BankDestinationPanel`.
2. Add a dedicated update endpoint (prefer `PATCH /api/v1/rooms/{roomId}/bank-destination`) instead of weakening the existing one-time-create route.
3. Authorize the update from the authenticated session and active room membership. Never accept the owner identity from the request body as the authorization source.
4. Lock/check the room and destination row transactionally to prevent concurrent updates and lifecycle races.
5. Validate the selected bank against the approved catalogue on the server.
6. Re-encrypt the replacement account number and account-holder name with AES-256-GCM and the same room/participant AAD binding.
7. Return only the masked destination summary after update.
8. Add an audit record for actor, room, participant, timestamp, and action. Audit logs must not contain plaintext account number, account-holder name, encryption key, ciphertext, IV, or authentication tag.
9. Define an explicit edit cutoff. At minimum, do not allow a silent destination change after a payment has been confirmed or a refund/payout operation has begun. The exact allowed room states must be agreed and encoded in one server-side policy.

The current application does not demonstrate a step-up authentication flow for changing a destination. Do not claim step-up verification exists unless a separate authenticated mechanism is implemented and tested.

### 2.4 Bank ownership verification — not part of current FE-4A

FE-4A accepts user-entered account details and does not verify that the account belongs to the named participant or can receive funds. The UI and documentation must continue to say this clearly until a bank/provider verification integration exists.

## 3. Proposed implementation slices

| Slice | Scope | Completion evidence |
|---|---|---|
| FE-4A.1 | Approve catalogue source and add shared catalogue data/service | Source documented; data shape and update policy reviewed; backend rejects unknown entries |
| FE-4A.2 | Replace manual bank code/name fields with searchable selection in create, claim, and backfill/edit forms | Browser tests cover search, selection, aliases, empty result, keyboard use, and invalid values |
| FE-4A.3 | Remove client-entered Bank ID/BIN contract | DTO, frontend payload, API, fixtures, and docs agree; no user-facing Bank ID/BIN input remains |
| FE-4A.4 | Add controlled destination update | Authorization, room-state policy, transaction/concurrency handling, encryption, masking, and audit tests pass |
| FE-4A.5 | Verification and closeout | Migration, API, browser, regression, and `pnpm check` results recorded with command output and exit codes |

## 4. Required verification matrix

### Catalogue and selection

- Creator can search and select a bank when creating a room.
- Claimant can search and select a bank when claiming a Room Code.
- The existing-room backfill/edit form uses the same selector.
- Search supports approved display names and aliases.
- Unknown or manipulated catalogue values are rejected by the backend.
- The UI does not ask users to enter Bank ID/BIN manually.

### Destination update

- Owner can update their own destination in an allowed room state.
- Non-member cannot read or update the destination.
- The other participant cannot update the owner's destination.
- Admin cannot use participant endpoints to read or update it.
- Disallowed room states reject changes.
- Two concurrent updates cannot produce inconsistent state.
- Updated values are encrypted at rest with valid authentication tag and room/participant AAD.
- Read responses contain masked data only.
- Audit records contain no plaintext or cryptographic secrets.

### Existing FE-4A regression

- Creator and claimant still save separate destinations atomically with create/claim.
- Room Code concurrency remains one-winner-only.
- The one-time POST behavior for a missing destination remains well-defined.
- Existing room membership and room lifecycle tests continue to pass.

## 5. Verification status as of this assessment

| Item | Status |
|---|---|
| FE-4A source merged into `main` | Confirmed — PR #9 |
| FE-4A test scripts committed | Confirmed |
| Local migration execution | No PASS evidence in repository handoff |
| FE-4A API test execution | No PASS evidence in repository handoff |
| FE-4A browser E2E | No PASS evidence in repository handoff |
| Catalogue/search | Not implemented |
| Remove manual Bank ID/BIN | Not implemented |
| Edit saved destination | Not implemented |
| Bank account ownership verification | Not integrated |
| Live payment/refund/payout | Not implemented by FE-4A |

Do not change any item to PASS based only on a committed test script. Record the actual command, exit code, environment scope, and synthetic-data usage when the tests are run.

## 6. Safety and scope boundary

FE-4A is a destination-data feature. It does not implement collection of transaction funds, payment QR generation, provider settlement, automatic refunds, or live seller payouts. Buyer and seller bank destinations are stored separately for possible future workflows; the current feature does not move money.

---

## Superseding implementation update - 2026-12-12

This section supersedes the pre-implementation status in Sections 3 and 5 above. The original gap assessment remains as a historical record of the `100e1ea` baseline; it is not the current implementation status.

### Completed in FE-4A / FE-4A.1

- PR #9 introduced room-scoped participant bank destinations; PR #11 merged the searchable bank catalogue and destination update UI/API into `main`.
- The bank selector is used in room creation, Room Code claim, and the saved-destination panel. Users select by bank name and do not manually enter a Bank ID/BIN.
- The frontend bank catalogue is sourced through the VietQR `/v3/banks` endpoint via the Next.js route. The FE-4A.1 backend service independently validates the provider response and canonicalizes the submitted bank code/name pair before persistence.
- Backend catalogue data is cached in memory for 24 hours. Provider failure or malformed catalogue data fails closed; unknown codes and code/name mismatches are rejected.
- Destination updates use PATCH with transactional room/destination locking and an audit row. The approved local FE-4A.1 policy permits only the room creator to update their own existing destination while the room is `WAITING_FOR_PARTICIPANT`. Once the second participant joins and the room enters `WAITING_FOR_PAYMENT`, PATCH is rejected. The UI hides the edit action after the cutoff.
- The original POST path for a participant who has no saved destination remains a one-time backfill path; it is not an update of an existing destination.

### User-reported verification on 2026-12-12

- `pnpm --filter @escrow/api exec tsx scripts/test-bank-destination-hardening.ts`: PASS.
- `pnpm api:typecheck`: PASS.
- `pnpm api:build`: PASS.
- `pnpm check`: PASS, including frontend structure, web typecheck/lint/build, API typecheck/build.
- `git -c core.safecrlf=false diff --check`: PASS (exit 0).
- User confirmed the FE-4A.1 browser scenarios passed, including creator-only pre-join update, PATCH rejection after the second participant joins, and rejection of invalid bank catalogue values.

These are user-run results, not an independently executed CI run. The FE-4A.1 hardening changes are currently local on `fix/fe4a-bank-destination-hardening-2026-12-12`; they have not been committed or pushed as of this update.

### Remaining explicit limitation

Neither catalogue validation nor the saved-destination workflow verifies that a bank account belongs to the named participant or is eligible to receive funds. No bank ownership-verification integration is present. FE-4A does not collect, hold, refund, or pay out money.