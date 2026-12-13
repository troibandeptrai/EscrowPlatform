# FE-4B - Payment Provider and Payment Intent Design (2026-12-12)

**Status:** This design baseline has been implemented as a local backend foundation. Verification results and remaining gates are tracked in `FE4B_IMPLEMENTATION_SLICE_2026-12-12.md`. This does not authorize production fee calculation or real-money operations.

## 1. Purpose and boundary

FE-4B establishes a backend-owned, provider-neutral payment-intent boundary and a deterministic Mock Payment Provider for local development and tests. It does not authorize live collection, custody, conditional holding, refunds, payouts, or settlement.

The browser calls only the EscrowPlatform API. It must never call a payment provider directly or hold merchant/provider secrets. Provider adapters, callbacks, signature verification, event deduplication, and provider status lookup remain server-side.

The current API is a NestJS modular monolith with Drizzle/PostgreSQL. Its existing modules are Identity and Rooms; the database schema currently contains rooms, participants, bank destinations, sessions, and audit/rate-limit records, but no payment-intent tables or backend payment module. The existing frontend `PaymentGateway` and `MockPaymentProvider` are demo-only client adapters. FE-4B must establish the backend source of truth and must not trust client-side payment status.

The exact frontend files are `apps/web/src/application/ports/PaymentGateway.ts` and `apps/web/src/infrastructure/mock/MockPaymentProvider.ts`. They may inform UI/domain compatibility, but they are not a backend provider adapter and cannot authorize room/payment state transitions.

## 2. Scope

### In scope

- Provider-neutral `PaymentProvider` interface/port.
- Backend-only `MockPaymentProvider` implementation.
- Server-created Payment Intent tied to one room, its Buyer participant, accepted terms version, integer VND amounts, and an expiry.
- Explicit idempotency and duplicate-request behavior.
- Explicit intent/payment status model separating provider detection from backend confirmation.
- Mock-only status progression and deterministic test fixtures.
- Room authorization and Buyer-only payment-intent creation.
- API contract, persistence design, audit/event semantics, and negative tests.

### Out of scope

- Live payOS integration or any bank/provider network request.
- Real collection, escrow custody, conditional hold/release, refund, Seller payout, or settlement.
- Immutable double-entry ledger implementation (separate later scope).
- Final fee formula or configurable fee administration.
- Admin payout console or bank-account ownership verification.

## 3. Domain model proposal

A Payment Intent is a server-owned request to collect one exact payable amount for one room. A client cannot choose the authoritative amount, currency, payer, provider reference, intent state, or room transition.

Proposed fields:

- `id`: opaque server-generated identifier.
- `roomId`: the room being paid for.
- `buyerParticipantId`: derived from authenticated membership and room role.
- `termsVersion`: the exact accepted terms version used when the intent is created.
- `transactionAmount`: integer VND from the authoritative room amount.
- `feeQuoteId` and `feeAmount`: server-issued fee quote snapshot; required before a payable intent may be created.
- `totalAmount`: server-calculated `transactionAmount + feeAmount`, with safe-integer and currency checks.
- `currency`: `VND` for the current product market; no client-selected currency.
- `provider`: provider adapter key, initially `mock` only.
- `providerReference`: generated/returned by the provider adapter; never accepted as client authority.
- `status`: server-controlled state.
- `idempotencyKey`: scoped to the authenticated Buyer and room, stored with a uniqueness constraint.
- `expiresAt`, `createdAt`, `updatedAt`: server timestamps.

The exact database columns, constraints, and migration are to be finalized after review of the existing Drizzle conventions. Do not store card numbers, banking passwords, PINs, OTPs, or unnecessary payment credentials.

## 4. Fee policy dependency - explicit blocker

G0 v1.2 requires the Buyer to pay the transaction amount plus one intermediary fee, but the exact fee formula, tiers, thresholds, caps, rounding, and quote immutability point remain open.

Therefore:

- FE-4B must not invent a fee amount or silently charge zero.
- Payment Intent creation must consume a server-side fee quote snapshot from a dedicated fee-policy port/service.
- Until an approved fee policy exists, the API may expose contract/type and mock-provider unit tests, but it must not return a misleading payable total or activate an operational payment flow.
- The quote must be bound to room, transaction amount, currency, fee-policy version, and expiry. The client may display it but cannot alter it.

## 5. State model proposal

Keep the provider's observation separate from the platform's verified business state.

Proposed Payment Intent states:

`CREATED -> PENDING -> DETECTED -> CONFIRMED`

Terminal alternatives from `CREATED`/`PENDING` may include `FAILED`, `EXPIRED`, or `CANCELLED`, subject to explicit transition rules. `DETECTED` is not proof of payment and must not move the room to its post-payment state. Only a server-side verification step against the provider adapter may transition `DETECTED -> CONFIRMED`.

Rules:

- No client-supplied request may set `DETECTED` or `CONFIRMED`.
- `CONFIRMED` is immutable for the same intent; corrections require an explicit compensating/reconciliation workflow, not rewriting history.
- Duplicate provider events are idempotent and cannot create duplicate confirmation or duplicate room events.
- A stale, mismatched, expired, or unknown provider reference is rejected or quarantined; it must not confirm a room.
- The room remains `WAITING_FOR_PAYMENT` until backend verification confirms the exact amount/currency/reference for the current room and accepted terms version.

This state model is a design proposal and must be reconciled with the existing room enum and event schema before implementation.

## 6. Provider port proposal

The provider port should expose business operations, not leak vendor SDK types into domain services. Candidate methods:

- `createPaymentRequest(input)`: receives a server-computed exact amount, currency, idempotency key, and opaque internal reference; returns provider reference and normalized payment instructions.
- `getPaymentStatus(reference)`: returns a normalized provider status and the amount/currency/reference observed by the provider.
- `verifyNotification(notification)`: validates an inbound notification according to the adapter's supported verification model and returns a normalized event identity/reference/status.

`MockPaymentProvider` must be deterministic, local-only, and clearly marked as mock. It must not use real bank transfer instructions, real QR payloads, or external provider calls. Tests may drive mock outcomes through an internal test harness; a public endpoint must not let arbitrary users mark payments confirmed.

## 7. API proposal

Candidate endpoints, subject to controller conventions and contract review:

- `POST /api/v1/rooms/:roomId/payment-intents` - authenticated Buyer creates or reuses an idempotent intent for the current accepted terms version and active fee quote.
- `GET /api/v1/rooms/:roomId/payment-intents/current` - either room participant reads the safe normalized status and display instructions; no provider secrets.
- A provider notification route is not required for the mock-only first slice. When a real adapter is later approved, its callback route must have provider-specific signature verification, event deduplication, rate controls, and reconciliation.

The server derives principal, Buyer participant, room state, terms version, amount, fee quote, provider selection, and intent state. The client supplies only the explicit idempotency key where required; it does not supply amount, role, or provider reference.

## 8. Idempotency and concurrency

- Scope idempotency to room + Buyer participant + operation; store a canonical request hash.
- Same key and same request returns the original intent/result.
- Same key with a different request hash returns a conflict and does not mutate the original intent.
- A database unique constraint is the final concurrency control; an in-memory map is not sufficient.
- Lock or conditionally update the room/payment-intent rows when creating and confirming an intent.
- Do not create multiple concurrently payable active intents for the same room/terms version unless an explicit replacement/cancellation policy is defined.
- Provider event identity must be unique per provider to prevent replay.

## 9. Security and privacy

- Enforce room membership and Buyer role server-side on every mutation.
- Avoid exposing participant bank-destination details in payment instructions. The participant destination is not the collection account and is not used to construct payment QR data.
- Validate amount, VND currency, room state, accepted terms version, fee-quote version/expiry, provider reference, and event identity server-side.
- Never log session secrets, provider secrets, raw notification signatures, or full financial credentials.
- Rate-limit intent creation and status polling; avoid revealing room/payment existence to non-members.
- The browser may show mock/sandbox labels but cannot author trusted system events.

## 10. Required tests

- Buyer creates an intent only for a room in the eligible payment state.
- Seller cannot create a Buyer payment intent.
- Non-member and Admin session cannot use participant mutation routes.
- Client-supplied amount, currency, room role, provider, provider reference, or status cannot override server data.
- Missing/expired fee quote prevents creation of a payable intent.
- Same idempotency key/request returns the same intent; same key/different request conflicts.
- Concurrent duplicate requests produce one logical intent.
- Mock `PENDING`, `DETECTED`, `CONFIRMED`, `FAILED`, and `EXPIRED` behavior follows allowed transitions.
- `DETECTED` alone never changes the room to a paid state.
- Wrong amount/currency/reference/room/terms version never confirms payment.
- Replayed provider event cannot duplicate confirmation or room event.
- Expired intent cannot later be confirmed without an explicitly designed late-payment reconciliation path.

## 11. Entry gates and unresolved decisions

Before a customer-visible payable intent can be enabled:

1. User approves the exact intermediary-fee formula and rounding/cap/threshold rules.
2. A versioned fee quote contract and immutability point are agreed.
3. payOS sandbox access and merchant/account eligibility are verified before any payOS adapter work.
4. Provider collection capability is confirmed independently from conditional hold/release, refund, and payout capability.
5. Legal/operator authority and operational responsibility for customer funds are independently reviewed before live money is considered.

FE-4B first implementation remains Mock Provider only. No live-money capability is implied by a passing test or by the existence of a provider API.