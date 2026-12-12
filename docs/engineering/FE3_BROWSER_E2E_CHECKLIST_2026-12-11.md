# FE-3 Browser E2E Checklist — 2026-12-11

**Overall result: PASS (user-confirmed, 2026-12-12).** The user confirmed that all numbered scenarios in this checklist passed with independent browser profiles. See FE3_VERIFICATION_2026-12-11.md for the recorded evidence scope.

**Overall result: PASS (user-confirmed, 2026-12-12).** The user confirmed that all numbered scenarios in this checklist passed with independent browser profiles. See FE3_VERIFICATION_2026-12-11.md for the recorded evidence scope.

**Overall result: PASS (user-confirmed, 2026-12-12).** The user confirmed that all numbered scenarios in this checklist passed with independent browser profiles. See FE3_VERIFICATION_2026-12-11.md for the recorded evidence scope.

**Overall result: PASS (user-confirmed, 2026-12-12).** The user confirmed that all numbered scenarios in this checklist passed with independent browser profiles. See FE3_VERIFICATION_2026-12-11.md for the recorded evidence scope.

## Purpose

Verify the API-mode FE-3 path in two independent browser profiles after the API integration tests pass. This is a manual browser acceptance test; do not mark it PASS until the actions below have been performed and observed.

## Preconditions

1. Use the local EscrowPlatform repository and the same local database used for the API integration tests.
2. Confirm `apps/web/.env.local` contains the API-mode settings expected by this project:

   ```dotenv
   NEXT_PUBLIC_APP_MODE=api
   NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:4000/api/v1
   ```

3. Start the backend in PowerShell window A:

   ```powershell
   pnpm api:dev
   ```

4. Start the frontend in PowerShell window B:

   ```powershell
   pnpm dev
   ```

5. Confirm API health at `http://127.0.0.1:4000/api/v1/health` and open the web app at `http://127.0.0.1:3000` (or the host printed by Next.js).
6. Use two separate Chrome profiles, or one normal and one separate browser profile. Do not use two tabs in the same profile because they share cookies/session state.

## Test procedure

### Profile A — creator

1. Open the app and confirm the API-mode home page loads without a mock-mode fallback.
2. Create a room with role SELLER and a distinct test title/amount.
3. Record the Room Code and Room ID for test reference. Do not publish actual personal data.
4. Confirm the new room appears in the creator's room list.

### Profile B — claimant

5. Open the app in Profile B and confirm it receives an independent anonymous session.
6. Enter the Room Code from Profile A and request preview.
7. Confirm the preview shows the expected title, amount, terms, creator display name, and creator role.
8. Confirm the joining role shown is BUYER (opposite the SELLER creator).
9. Before claiming, open `/room/<roomId>` in a separate tab using the known Room ID; the non-member must not see room details. Return to the preview tab.
10. Confirm preview alone has not created membership or granted room access.
11. Accept the displayed terms and submit claim.
12. Confirm claim succeeds and the browser navigates to the server-issued Room ID route.

### Both profiles

13. Return to Profile A and refresh the home page; confirm the same room appears and reflects `WAITING_FOR_PAYMENT`.
14. Refresh Profile B; confirm the same room appears and reflects `WAITING_FOR_PAYMENT`.
15. Confirm the creator/claimant roles remain SELLER/BUYER respectively wherever role is displayed.
16. Open the room from both profiles and confirm both can read the same server-backed room/terms.
17. Refresh both room pages and confirm the state persists; no action should be simulated as a successful payment.

### Negative authorization check

18. Use a third isolated browser profile/session (Profile C). Attempt a direct GET/navigation to the known Room ID. It must not expose room details to the non-member.
19. Attempt to preview the already-consumed Room Code. It must return the generic unavailable result and must not reveal the room.

## Evidence to record

- Browser/profile labels used (A, B, optional C), not personal identity.
- PASS/FAIL for each numbered item.
- Any console error, failed network request, hydration error, or unexpected mock data.
- Do not paste cookies, session tokens, phone numbers, principal IDs, or other secrets into the handoff.

## Acceptance rule

Browser E2E is PASS only when both A and B complete the flow, both observe `WAITING_FOR_PAYMENT` after refresh, and the isolated non-member cannot read the room or reuse the Room Code. If any step fails, record the exact step and error and leave FE-3 open.
