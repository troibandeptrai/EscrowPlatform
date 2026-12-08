# Frontend ↔ Backend Integration Contract (Draft)

This document is a stable integration direction, not a claim that the backend API already exists. Endpoint names can be finalized with the NestJS API specification before integration.

## 1. Boundary rule

The browser talks only to our own backend (`/api/v1`). The browser must not hold payOS merchant secrets, bank credentials, webhook secrets, or payout credentials. Provider callbacks/webhooks terminate at the backend. The backend verifies signatures, deduplicates events, reconciles provider records, and returns normalized domain state to the frontend.

`PaymentGateway` in the current frontend is a mock application port. The future `HttpPaymentGateway` should call our backend's payment-intent endpoints; it should not call payOS directly.

## 2. Transport conventions

- Base URL: configured through `NEXT_PUBLIC_API_BASE_URL` for the browser-facing backend only.
- JSON property names: `camelCase`.
- IDs: opaque strings.
- Timestamps: ISO 8601 UTC strings.
- Amount: integer VND; validate as safe integer in the frontend, enforce authoritative limits on the backend.
- Enums: uppercase stable literals.
- Mutating requests: support idempotency keys where duplicate submissions matter.
- Responses: typed DTOs; do not expose database ORM entities directly.
- Errors: normalized `{ code, message, fieldErrors? }`; the UI translates known codes into Vietnamese copy.

## 3. Candidate REST resources

| Operation | Candidate endpoint | Notes |
|---|---|---|
| Current anonymous principal | `GET /api/v1/identity` | Returns opaque principal summary; never returns recovery secret/hash |
| Create principal | `POST /api/v1/identity` | Backend creates one-time recovery secret for one-time reveal |
| Recover principal | `POST /api/v1/identity/recover` | One-time secret redemption; rate limited; rotate secret and revoke old sessions |
| List my rooms | `GET /api/v1/rooms` | Server filters by authenticated principal memberships |
| Create room | `POST /api/v1/rooms` | Server validates initial terms and creates room + creator membership atomically |
| Room detail | `GET /api/v1/rooms/{roomId}` | Server checks active membership |
| Join preview | `POST /api/v1/rooms/lookup` | Lookup by room code/invite reference without granting membership |
| Join room | `POST /api/v1/rooms/{roomId}/participants` | Server enforces exactly two human members and role vacancy |
| Update terms | `PUT /api/v1/rooms/{roomId}/terms` | Creator only, pre-payment; increments version and invalidates prior acceptances |
| Accept terms | `POST /api/v1/rooms/{roomId}/terms/accept` | Accepts exact terms version supplied/returned by server |
| Decline terms | `POST /api/v1/rooms/{roomId}/terms/decline` | Records response; does not silently mutate terms |
| Create payment intent | `POST /api/v1/rooms/{roomId}/payment-intents` | Buyer only; server owns fee and provider details |
| Read timeline | `GET /api/v1/rooms/{roomId}/timeline?cursor=...` | Merges messages and system events in sequence order |
| Send chat message | `POST /api/v1/rooms/{roomId}/messages` | Plain text only, size/rate limits, membership check |
| Mark read | `POST /api/v1/rooms/{roomId}/read-cursor` | Persist read cursor per participant |
| Submit delivery | `POST /api/v1/rooms/{roomId}/delivery` | Seller only; server starts inspection timer |
| Confirm receipt | `POST /api/v1/rooms/{roomId}/receipt-confirmation` | Buyer only |
| Request delivery extension | `POST /api/v1/rooms/{roomId}/extensions` | Either participant; only delivery deadline may extend |
| Respond to extension | `POST /api/v1/rooms/{roomId}/extensions/{extensionId}/decision` | Other participant only; deadline cannot shorten |
| Completion consent | `POST /api/v1/rooms/{roomId}/completion-consents` | Independent Buyer/Seller consent |
| Open dispute | `POST /api/v1/rooms/{roomId}/disputes` | Either participant; pause automatic financial actions |
| Observer access | `POST /api/v1/rooms/{roomId}/observer-access` | Backend role-gated, time-scoped, read-only, no phone fields |
| Notifications | `GET /api/v1/notifications` | Principal-scoped notifications and unread count |

Refund initiation remains a product decision. Do not expose a live refund endpoint until the initiator policy, provider capability, and approval conditions are agreed.

## 4. WebSocket event contract

Candidate room channel: `room:{roomId}`. Every connection and subscription must be authenticated and authorized server-side.

The backend may publish normalized envelopes such as:

```json
{
  "eventId": "evt_opaque",
  "roomId": "room_opaque",
  "sequence": 42,
  "type": "PAYMENT_CONFIRMED",
  "occurredAt": "2026-12-08T02:00:00.000Z",
  "actor": { "kind": "SYSTEM", "label": "Bot hệ thống" },
  "payload": { "paymentOrderId": "pay_opaque" }
}
```

- `sequence` is monotonic within a room and shared by messages and system events.
- The client must deduplicate by `eventId` and reconcile gaps by fetching timeline history.
- The client does not originate trusted system events.
- Payment events are published only after backend verification and provider reconciliation rules pass.

## 5. Authorization and financial integrity

- Every room operation checks participant membership and role on the backend. A room code or invite token is not a session credential.
- Observer permissions are deny-by-default, read-only, and scoped only to a disputed room's terms/chat/events. Phone numbers are excluded from observer DTOs.
- Recovery secrets are one-time, high-entropy, stored only as a verifier/hash, rate limited, and rotated after successful use.
- Payment intent, collection confirmation, ledger postings, refund, payout, and settlement are distinct concepts and state transitions.
- Webhook processing must verify provider signatures, deduplicate provider event IDs, validate merchant/amount/currency/reference, and reconcile ambiguous outcomes.
- Server time is authoritative for setup expiry, delivery deadline, inspection deadline, and extensions.
- Completion/settlement never results from a frontend button alone.

## 6. Adapter migration

1. Keep feature components consuming `useApp()` commands and selectors.
2. Add `HttpAppRepository`/query services for backend data.
3. Replace local mock mutation methods with typed use cases calling REST APIs.
4. Add `RoomRealtimeClient` for WebSocket updates.
5. Replace `MockPaymentProvider` with a backend HTTP adapter; browser receives only normalized payment intent/status data.
6. Retain the mock adapter for development and story/demo mode behind an explicit environment flag.
