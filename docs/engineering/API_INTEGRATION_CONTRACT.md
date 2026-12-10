# Frontend ↔ Backend Integration Contract (Draft)

This contract distinguishes the current local NestJS backend vertical slice from candidate APIs that remain to be implemented. The frontend supports explicit mock and pi modes. API mode uses server-backed HTTP adapters for Identity and Room create/list/detail; mock mode retains the browser-local prototype.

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
| Join preview | `POST /api/v1/rooms/lookup` | Candidate API. Authenticated session required; returns limited preview only; does not create membership or consume the Room Code. |
| Join room | `POST /api/v1/rooms/claim` | Implemented local vertical slice. First successful claim consumes the Room Code and creates the opposite-role membership atomically. |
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

- The Room Code is the only invitation credential; there is no separate Invitation Token. It authorizes exactly one initial claim of the vacant participant slot and is consumed after the first successful claim. It is not a session credential.
- Join redemption must be one atomic database operation/conditional update that validates the Room Code, unclaimed state, room status, expiry, and vacant slot while creating participant membership and recording `joinCodeClaimedAt`. Exactly one concurrent request may succeed; losers receive a generic unavailable/conflict response.
- Maintain a backend Room Code Pool with unique codes and states such as `AVAILABLE`, `RESERVED`, and `CLAIMED`. Allocate on room creation; release to `AVAILABLE` when the room is closed as completed, expired, or cancelled. Disputed/active rooms retain their code.
- When a code is reassigned, it resolves to the new room; the old room remains reachable only through authorized historical membership/admin paths, never through the recycled code.
- The five-character suffix is case-sensitive and has a smaller search space than a long token. Use strict server-side rate limits, abuse detection, generic lookup failures, and do not log raw codes. The share link carries the same code in `?code=...`.
- After the initial claim, authorize every room operation using the authenticated session and active membership, never by reusing the Room Code.
- Room Code is a one-time claim credential only. It does not grant room-read access. A valid authenticated session and successful membership claim are required for ordinary participant access. A separate Invitation Token is not used.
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

## 7. Server-issued Room IDs and mandatory room authorization

The backend vertical slice implements the first server-owned identity and room-read boundary:

- `POST /api/v1/identity` creates an anonymous principal and a browser session. The raw session secret is returned only as an `HttpOnly`, `SameSite=Lax` cookie (`escrow_session` in development; `__Host-escrow_session` in production). Only a SHA-256 verifier is stored in `browser_sessions`.
- Every API route is authenticated by the global `SessionGuard` unless explicitly marked public (`GET /health` and `POST /identity`). Missing, expired, or revoked sessions return `401`.
- PostgreSQL generates the internal Room primary key (`uuid` default). The API exposes it as `room_<uuid>`. Clients must not submit or choose a Room ID when creating a room.
- `POST /api/v1/rooms` creates the room and creator membership in one database transaction, then returns the server-generated `roomId` and Room Code.
- `GET /api/v1/rooms` returns active and closed historical rooms for USER principals with active membership; ADMIN receives the global room list.
- `GET /api/v1/rooms/{roomId}` is protected by `RoomMembershipGuard` at the room-resource controller boundary. It returns the same generic `404` for an unknown room and a room the principal cannot access, avoiding a room-existence oracle.
- Keep future room-scoped REST handlers under `RoomResourceController` or apply the same membership guard at the controller boundary. Do not rely on a page-level check, a client-supplied Room ID, or an opaque ID for authorization.
- The database enforces unique active Room Codes with a partial unique index. Reusable codes are locked and removed from `available_room_codes` within the same transaction that assigns the new room.
- The local API now implements server-issued Room IDs, session/membership authorization, Room Code claim, Join Preview, setup expiry, and code release/reuse. The web UI still uses the localStorage mock adapter; WebSocket authorization and full end-to-end frontend integration remain outstanding.
## 8. Room Code One-Time Claim

`POST /api/v1/rooms/claim` is an authenticated operation. It accepts
`roomCode`, `displayName`, `phoneNumber`, and `phoneShareConsent`.
The client does not submit a participant role or Room ID.

- The Room Code format is exactly `LP-` followed by five case-sensitive
  alphanumeric characters.
- The first successful claim occupies the single vacant participant slot.
  The backend derives the opposite role from the creator's active membership.
- The backend locks the room row with `SELECT ... FOR UPDATE`, checks that
  the room is waiting for a participant, not expired, not released, and not
  previously claimed, then records `join_code_claimed_at` and inserts the
  membership in the same transaction.
- A failed claim does not consume the code or create membership.
- A claimed code cannot authorize another participant. It remains reserved
  for that room until a separate room-closure operation releases it.
- Unavailable, expired, released, already-claimed, full, and unknown codes
  return the same generic not-found response.
- Rate limits are enforced before code lookup: 5 attempts per principal and
  20 attempts per network address in a 15-minute window. The address is
  stored only as a keyed HMAC bucket, not as plaintext.
- `TRUST_PROXY_HOPS` defaults to `0`. Set it only to the exact number of
  trusted reverse-proxy hops in the deployment. Production must configure
  `ROOM_CODE_RATE_LIMIT_SECRET` with at least 32 characters.

Room-code release after room closure is a distinct lifecycle operation and
must not be inferred from the claim endpoint.
## 9. Admin global room read access

- A principal has a server-owned `access_level`: `USER` or `ADMIN`.
  Existing and newly created principals default to `USER`.
- The public identity endpoint cannot set or modify `access_level`.
  SessionGuard loads the current access level from PostgreSQL for every
  authenticated request; the frontend cannot elevate itself.
- Promotion and demotion are operator-only database operations through
  `admin:set-access`. The command requires a principal UUID, an explicit
  confirmation flag, and database credentials. The last ADMIN cannot be
  demoted while it is the only administrator.
- An ADMIN may list and read every room, including closed rooms whose
  Room Code has been released. Released Room Codes are returned as null.
- ADMIN access does not create a room participant, does not occupy BUYER
  or SELLER slots, and does not consume Room Codes.
- ADMIN sessions are forbidden from creating rooms and claiming Room Codes.
  A person who also uses the product as a buyer or seller must use a
  separate USER principal/session.
- The membership guard bypass is read-only (`GET` only). Mutating room
  operations require their own explicit authorization policy and may not
  inherit global ADMIN access implicitly.
- Admin room-list and room-detail reads are recorded in `admin_audit_logs`.
  Audit records are append-only through the application API.
- ADMIN status alone grants no payment, refund, payout, or settlement authority.
## 9. Admin global room-read access — approved requirement

- An authenticated Admin can list and read every room independently of
  participant membership, including closed rooms.
- Admin read access must not create a room participant, occupy Buyer/Seller
  slots, or consume a Room Code.
- Admin list/detail reads are audit logged.
- Admin read access is not authority to mutate transaction state or perform
  payment, refund, payout, or settlement actions.
- The Admin UI and its end-to-end authorization tests are deferred until
  the Frontend Admin page is implemented.
- This is an approved product requirement, not a claim that the current
  local backend has already implemented Admin global access.

## 10. Room lifecycle and Join Preview

`POST /api/v1/rooms/lookup` accepts `{ "roomCode": "LP-abc12" }` using an
authenticated USER session. It returns the server-issued Room ID, amount,
transaction terms, creator display name and role, creation time, and setup
expiry. It never returns phone numbers, principal IDs, session fields, or
membership records. Preview does not consume the Room Code.

Room Code lookup and claim share the same rate-limit buckets:
5 attempts per principal and 20 attempts per network address per 15-minute
window. Unknown, claimed, expired, released, and otherwise unavailable
codes use a generic not-found response.

The database releases codes atomically when a room transitions to
`COMPLETED`, `EXPIRED`, or `CANCELLED`. The setup-expiry worker transitions
overdue `WAITING_FOR_PARTICIPANT` rooms to `EXPIRED`. The code returns to
`available_room_codes`; the closed room history is retained and remains
readable by active members through Room ID. No cancellation endpoint or
policy is created by this lifecycle implementation.
## 10. FE-2 Room Creation and Read Integration

- API mode creates rooms through `POST /api/v1/rooms`. The client submits initial terms and participant information but never chooses the Room ID or Room Code.
- The Backend creates the room and creator membership atomically and returns its server-issued identifiers.
- `GET /api/v1/rooms` returns only rooms accessible to the current principal. USER results require active membership and include closed historical rooms; released Room Codes are returned as `null`.
- ADMIN list results remain global and read-only under the existing server-side access policy. Admin list reads remain audit logged.
- List responses include only room summary, terms, status and lifecycle timestamps. Participant phone numbers, session data and principal secrets are not included.
- `GET /api/v1/rooms/{roomId}` remains protected by the room membership guard, with the approved read-only ADMIN bypass.
- The frontend uses typed API DTOs and runtime response validation. It does not coerce incomplete Backend records into the mock `DemoState`.
- API-mode home and room-detail screens read server data. Mock mode remains isolated and retains its existing localStorage behavior.
- Room detail is read-only in FE-2. Terms mutation, participant display, timeline, chat, payment, delivery, dispute and notifications remain outside this milestone until their corresponding backend endpoints are implemented.
## 11. FE-3 Room Code Preview and One-Time Claim

- API mode resolves a Room Code through `POST /api/v1/rooms/lookup`.
- Preview returns only an allowlisted summary: Room ID, active Room Code, status, amount, terms, creator display name and role, and lifecycle timestamps.
- Preview does not create membership, consume the Room Code, or authorize `GET /rooms/{roomId}`.
- `POST /api/v1/rooms/claim` receives only Room Code, display name, phone number and phone-share consent. The client must not submit Room ID or participant role.
- The Backend rechecks eligibility, serializes claims, derives the opposite role from the creator, consumes the Room Code and creates membership atomically.
- The first successful claimant occupies the vacant participant slot. Subsequent claims receive the generic unavailable response.
- Successful claim returns the server-issued Room ID, role and joined timestamp. The frontend navigates to the room using the Room ID; room reads remain protected by authenticated membership.
- Preview and claim share server-side rate limiting. Preview is advisory only; claim is authoritative.
- Mock mode continues to use its existing local preview and join behavior.
- No Invitation Token is introduced. Room Code remains the only invitation/claim credential and is not a session credential.