# Architecture Contract — G0 v1.1

> Project codename: `escrow-platform` (technical working name only)  
> Version: 1.1  
> Supersedes: G0 v1.0  
> Date: 2026-12-07  
> Product: Web-only MVP; future Zalo integration may consume the same API but is out of MVP scope.  
> Financial mode: mock/sandbox only.

## 1. Status and authority

This v1.1 contract incorporates the user-approved decisions about two-party rooms, anonymous identity recovery, multi-room membership, phone-consent rules, deadlines, chat/system events, read-only dispute observation, and notification channels. It supersedes conflicting assumptions in v1.0.

It authorizes product design and local/sandbox implementation only. It does not authorize accepting or holding real funds, operating escrow, or issuing real payouts/refunds.

## 2. Product and actors

A room contains exactly two human participants: one Buyer and one Seller. The room creator selects their own role; the invited participant receives the opposite role. The Buyer pays the transaction amount and one combined intermediary fee. Seller is the intended recipient under a future approved settlement arrangement.

Actors:

- `ANONYMOUS_PRINCIPAL`: pseudonymous identity; one principal can join many rooms.
- `BROWSER_SESSION`: secure browser session belonging to a principal.
- `BUYER` / `SELLER`: room-scoped participant roles.
- `SYSTEM_BOT`: backend-controlled event publisher; posts system events and automatic notices only; never replies conversationally.
- `DISPUTE_OBSERVER`: read-only privileged observer, can join disputed rooms and view terms/chat/events but cannot modify anything and cannot view phone numbers.
- `BACKEND_OPERATOR`: protected backend-only operational/configuration authority; separate from Dispute Observer. No public fee/configuration UI is required for MVP.
- `PAYMENT_PROVIDER`: external payment provider; capability-specific adapter.

## 3. Identity architecture

### 3.1 Principal/session model

- No traditional username/password account for Buyer/Seller in MVP.
- Create an anonymous principal on first supported use.
- One principal can own multiple browser sessions and participate in multiple rooms.
- A principal can be Buyer in one room and Seller in another.
- Session cookie is opaque, random, `Secure`, `HttpOnly`, `SameSite=Lax` (or stricter if feasible), `Path=/`, and `__Host-` prefixed in production where possible.
- Store only a hash/HMAC verifier for the session secret.
- Rotate/revoke sessions on recovery and security-sensitive changes.
- IP, User-Agent, and device/browser signals are risk telemetry only; never proof of identity or recovery authority.

### 3.2 Recovery code

- Generate a one-time recovery secret at principal creation using a CSPRNG.
- User-requested format: long uppercase alphanumeric string similar to `MCAWRZVRXVEURGG2GD2XKE2LMM`; illustrative example only.
- Recommended 26 characters from a uniform 32-symbol alphabet (e.g. Base32 alphabet A-Z and 2-7), giving 130 bits of entropy.
- Show once, require user to save; never email it, log it, place it in a URL, or expose it to support/admin.
- Store only a strong hash/verifier server-side.
- One-time recovery credential, not TOTP and not routine login 2FA.
- On successful recovery, invalidate old sessions, rotate the recovery code, and write an audit event. Rate-limit attempts and avoid account-enumeration responses.
- Losing both sessions and recovery code may mean losing access; no insecure phone-number-only recovery.

### 3.3 Phone/email contact data

- Phone number is supplied by each participant without OTP in MVP and is explicitly marked `unverified`.
- Phone number is not an identity proof or recovery factor.
- Phone numbers are mutually disclosed only if both participants consent. Persist each side's consent separately; reveal only when both are true.
- Dispute Observer cannot read either phone number, even when the parties consent to sharing with each other.
- Email is optional; verify via link before enabling email notification.
- SMS is not implemented.

## 4. Room and invitation architecture

- Exactly two participant slots per room: Buyer and Seller.
- Creator chooses their role; the second participant is assigned the other role by the backend.
- Support shareable invitation link and manual join-code entry.
- Join code is a scoped, high-entropy invitation credential for the unfilled participant slot, not a simple sequential/public room ID. It expires with the pre-transaction window, is rate-limited, and is invalidated after successful claim or room expiry.
- A room's internal ID is separate from its human-facing code.
- On join, the invitee sees all terms and can accept or decline. A valid invitation does not mean terms have been accepted.
- Terms are versioned. Any material change after an acceptance creates a new terms version and resets acceptance for both sides.

## 5. Terms and state machine

### 5.1 Term fields

Seven agreed fields:
1. Transaction title/name.
2. Product/service description.
3. Transaction amount (entered first during room creation; retained in the final terms set).
4. Delivery and transaction conditions.
5. Delivery period/deadline.
6. Buyer inspection period.
7. Additional conditions.

The room creator enters amount first, then completes remaining terms. The invited participant must see the complete terms before accepting.

### 5.2 Pre-transaction state

One-hour setup window starts at room creation. Within that window:
- Second party must join.
- Both parties must accept the same terms version.
- Buyer must complete payment in mock/sandbox and payment must be verified by backend.

If any prerequisite is not met by the one-hour expiry, the room expires. No automatic refund/payout follows expiry.

### 5.3 Active transaction time

- Delivery timer begins only after mutual terms acceptance and verified payment.
- Inspection timer begins when Seller submits the delivery/hand-over event.
- When an applicable deadline passes, state becomes `OVERDUE`; no automatic money action occurs.
- **Only the delivery deadline is extendable** in the MVP. The inspection period/deadline is not extendable.
- Either participant can request a delivery extension; the other participant must approve independently. Repeated extensions are allowed.
- The new delivery deadline must be greater than or equal to the existing delivery deadline; an extension cannot shorten the agreed delivery time.
- Applying a delivery extension must not alter the inspection duration or inspection timer rules.
- Extension requests, decisions, and applied deadlines are persisted and emitted as ordered room system events.

### 5.4 Completion/refund/dispute

- Completion UI is visible throughout the room but enabled only in an eligible state.
- Buyer and Seller each record an independent completion confirmation.
- One confirmation is insufficient. Settlement/payout outcome is tracked separately.
- Refund request requires both participants' independent consent before any provider request. Whether only Buyer or either party may initiate remains open.
- Either party may open a dispute. Dispute pauses automatic completion/settlement.
- Dispute Observer can only read terms, chat, and room events; cannot send messages, mutate state, change payment/refund data, or view phone numbers.
- Observer access produces visible room event and audit log.
- Observer does not decide the dispute. If parties do not reach agreement, room remains disputed and financial actions remain paused.

## 6. Chat, events, realtime

### 6.1 Data separation

- `chat_messages`: user-authored text messages, immutable in MVP.
- `room_events`: backend-authored events only.
- UI combines both sources into one chronological Timeline.
- No images/files, message edits, or deletions in MVP.
- Show sent and read status.
- System Bot only publishes events and automated reminders; no conversational replies.

### 6.2 Event catalogue

Minimum event types:

- `ROOM_CREATED`
- `BUYER_JOINED`, `SELLER_JOINED`
- `TERMS_VERSION_PUBLISHED`, `TERMS_ACCEPTED`, `TERMS_DECLINED`
- `PAYMENT_INTENT_CREATED`, `PAYMENT_DETECTED`, `PAYMENT_CONFIRMED`
- `DELIVERY_SUBMITTED`, `INSPECTION_STARTED`
- `EXTENSION_REQUESTED`, `EXTENSION_APPROVED`, `EXTENSION_DECLINED`, `EXTENSION_APPLIED`
- `OVERDUE`
- `DISPUTE_OPENED`, `DISPUTE_OBSERVER_JOINED`, `DISPUTE_OBSERVER_LEFT`
- `REFUND_REQUESTED`, `REFUND_CONSENTED`, `REFUND_PROCESSING`, `REFUND_SUCCEEDED`, `REFUND_FAILED`
- `BUYER_COMPLETION_CONFIRMED`, `SELLER_COMPLETION_CONFIRMED`
- `PAYOUT_PROCESSING`, `SETTLED`
- `PHONE_SHARE_CONSENT_CHANGED`

`PAYMENT_DETECTED` must not be treated as `PAYMENT_CONFIRMED`. `SETTLED` requires verified payout result; in MVP it is a mock/sandbox result only.

### 6.3 Ordering and delivery

- Each room has an increasing sequence number to order user messages and system events.
- Persist before broadcasting.
- REST for history/pagination and send; WebSocket for live new message/event, read state, and unread counters.
- WebSocket handshake authenticates session and every room subscription validates active room membership/observer scope.
- Reconnect uses last seen sequence/cursor to catch up; do not rely on WebSocket delivery alone for durability.
- Use an outbox pattern for reliable event publication when implemented.

## 7. Payment boundary

- Define a provider-neutral `PaymentProvider` interface.
- Start with `MockPaymentProvider`; implement payOS sandbox only when account and sandbox access are verified.
- User has linked a bank account to payOS; exact bank name and account type are unspecified and must not be assumed.
- Treat collection, refund, payout, and conditional holding as separate capabilities.
- Do not assume a collection webhook enables payout or conditional escrow.
- Verify webhook signature, merchant identity, amount, currency, reference, event identity, idempotency, and provider-side status where supported.
- Ledger is internal accounting/audit data, not evidence the platform has custody of customer money.
- Live money flows stay feature-disabled pending confirmed provider capability, contract, legal review, and operational controls.

## 8. Fee configuration

- One intermediary fee, paid by Buyer.
- Any one-day room maintenance charge is included in the single intermediary fee; no separate maintenance line item.
- Fee formula and amounts are configurable in backend, not hard-coded in frontend or domain services.
- Fee config changes are restricted to backend operational configuration/change control and must be audited. Dispute Observer has no configuration permissions.
- Exact calculation method/thresholds/caps remain open; temporary values can be introduced only after user approves a formula.

## 9. Notification architecture

- In-app notifications and unread counts.
- Browser notifications after permission grant.
- Optional email notifications after email verification and explicit preference.
- No SMS.
- Avoid sensitive details in notification previews; deep links require normal authorization.

## 10. Application architecture and technology

- Modular Monolith, one NestJS backend.
- Next.js App Router / React / TypeScript frontend.
- NestJS REST API with WebSocket gateway.
- PostgreSQL 18 as authoritative store.
- Drizzle ORM with explicit SQL migrations.
- Redis/BullMQ for jobs, rate limits, and pub/sub where useful; never the financial source of truth.
- pnpm monorepo; Docker Compose for local PostgreSQL/Redis.
- Mock data first in the frontend, API contracts before integration.
- OWASP ASVS 5.0.0 baseline and threat modeling.

### 10.1 Module ownership

| Module | Owns |
|---|---|
| Identity | Anonymous principals and recovery credentials |
| Sessions | Browser sessions, rotation, revocation |
| Rooms | Room metadata, pre-transaction expiry, invitation |
| Participants | Buyer/Seller membership, contact consent |
| Terms | Versioned terms and acceptance |
| Transactions | State machine, deadlines, completion |
| Chat | Text messages and read cursors |
| Room Events | Backend event creation, sequence, timeline |
| Payments | Provider adapter, payment intents, webhook verification |
| Ledger | Immutable internal entries and reconciliation metadata |
| Refunds | Mutual consent and provider workflow placeholder |
| Settlement | Disabled live payout workflow and sandbox status |
| Disputes | Dispute state and observer access |
| Notifications | In-app, browser, optional verified email |
| Audit | Privileged access and sensitive changes |
| Backend Configuration | Fee/provider/service configuration; no Dispute Observer access |

## 11. Data model baseline (logical)

- `anonymous_principals`
- `browser_sessions`
- `recovery_credentials`
- `rooms`
- `room_invitation_credentials`
- `room_participants`
- `room_terms_versions`
- `participant_term_acceptances`
- `participant_contact_details`
- `contact_sharing_consents`
- `transactions`
- `transaction_deadlines`
- `extension_requests`
- `completion_confirmations`
- `refund_requests`
- `refund_consents`
- `disputes`
- `dispute_observer_access`
- `chat_messages`
- `chat_read_cursors`
- `room_events`
- `payment_orders`
- `payment_events`
- `ledger_accounts`
- `ledger_entries`
- `notifications`
- `email_contacts`
- `email_verification_tokens`
- `audit_logs`
- `system_config_versions`

Exact columns, constraints, and indexes are specified in G3 API/Database Contract, after user journeys and wireframes are approved.

## 12. Security requirements

- Enforce participant authorization server-side for every room API and WebSocket subscription.
- Join code is high entropy, scoped, rate-limited, and invalidated after use/expiry.
- Recovery code is high entropy, one-time, hashed at rest, rate-limited, and rotated after use.
- Phone numbers are unverified and hidden until mutual consent; observer cannot access them.
- Admin observer is deny-by-default, read-only, time-scoped to a dispute, and audited.
- System events cannot be created by clients.
- Text chat is rendered as text; sanitize/escape to prevent XSS.
- State transitions are explicit, versioned, idempotent where retried, and audited.
- Payment webhooks use signature verification, deduplication, and provider reconciliation.
- No credentials, recovery codes, session secrets, or raw payment secrets in logs.
- Rate limits apply to recovery, invitation lookup, message sending, and webhook endpoints.

## 13. Delivery roadmap (supersedes old foundation-first sequence)

- **G0.1:** Product Specification and Architecture Contract approval.
- **G1:** Sitemap, user flows, wireframes, design system, responsive UX specification.
- **G2:** Next.js frontend using mock data and mock services.
- **G3:** API contracts and database schema.
- **G4:** Backend foundation, identity, sessions, recovery.
- **G5:** Rooms, terms, transaction state machine, chat, events, realtime.
- **G6:** Payment sandbox, ledger, refund and settlement simulation.
- **G7:** Notifications, dispute observer, backend configuration and admin audit.
- **G8:** Security testing, end-to-end integration, operational readiness.

Do not start the prior G1 Foundation Runbook as the next step. It is superseded by G1 UI/UX Blueprint. The runtime/infra work moves to G4 when the frontend product design is approved.

## 14. Open decisions and gates

1. Exact fee formula/tiers/caps and when a fee quote becomes immutable.
2. Whether either party or only Buyer may initiate a refund request.
3. Exact bank/account linked to payOS (not yet stated).
4. payOS capability for the required conditional hold/release model; not confirmed.
5. Legal/operator structure for live funds; must be reviewed before production money flows.
6. Data retention periods for phone, email, chat, events, disputes, and audit evidence.
7. Whether a room invitation link/code permits only a single invitee claim and how the creator revokes/reissues it (default technical proposal: one invitee claim, revocable/reissuable).
