# Architecture Contract — G0 v1.2

> Project codename: `escrow-platform` (technical working name only)
> Version: 1.2
> Supersedes: G0 v1.1 and G0 v1.0
> Date: 2026-12-08
> Latest approved amendment: 2026-12-11 (room-scoped participant bank destinations)
> Product: Web-only MVP; future Zalo integration may consume the same API but is out of MVP scope.
> Financial mode: mock/sandbox only.

## 1. Status and authority

This v1.2 contract carries forward all approved G0 v1.1 decisions and adds the unified staff Admin Console, room-scoped participant bank destinations, controlled manual payout operations, reconciliation, Admin MFA/audit, and expanded security requirements. The 2026-12-11 amendment supersedes the earlier profile-based multi-account bank destination design. The Admin and finance capabilities described here are architecture/product requirements; they do not enable live-money operations in the current prototype.

It authorizes product design and local/sandbox implementation only. It does not authorize accepting or holding real funds, operating escrow, or issuing real payouts/refunds.

## 2. Product and actors

A room contains exactly two human participants: one Buyer and one Seller. The room creator selects their own role; the invited participant receives the opposite role. The Buyer pays the transaction amount and one combined intermediary fee. Seller is the intended recipient under a future approved settlement arrangement.

Actors:

- `ANONYMOUS_PRINCIPAL`: pseudonymous identity; one principal can join many rooms.
- `BROWSER_SESSION`: secure browser session belonging to a principal.
- `BUYER` / `SELLER`: room-scoped participant roles.
- `SYSTEM_BOT`: backend-controlled event publisher; posts system events and automatic notices only; never replies conversationally.
- `ADMIN`: the single internal staff role for the unified Admin Console at `/admin`. The same Admin role covers room/group administration, transaction lookup, finance dashboard, payout preparation, payout approval, reconciliation, authorized dispute access, and audit/security review. Do not split staff into separate group-management, finance-operator, finance-approver, payout-admin, or super-admin role types in the MVP.
- `DISPUTE_OBSERVER`: a temporary, scoped, read-only access mode that an authorized `ADMIN` may enter after submitting a Dispute ID. It is not a separate Admin staff type. It can view the allowed dispute record, agreed terms, chat, and room events, but cannot adjudicate, mutate the room, edit messages/terms, approve refunds, trigger payouts, or view phone numbers.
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

## 4. Room identity, Room Code, and invitation architecture

### 4.1 Room identity

- PostgreSQL generates the internal Room primary key. The public Room ID
  is an opaque server-issued identifier in the form `room_<uuid>`.
- The frontend must never choose or submit a new Room ID when creating a room.
- Every room contains exactly two human participant slots: one `BUYER`
  and one `SELLER`. The System Bot does not occupy a participant slot.
- The creator chooses their own role. The backend assigns the opposite
  role to the first successful claimant.

### 4.2 One credential: Room Code

- There is exactly one invitation/claim credential. No separate Invitation
  Token is issued or required.
- Format: uppercase prefix `LP-` followed by exactly five characters from
  `[A-Za-z0-9]`. The suffix is case-sensitive.
- A Room Code authorizes only an attempt to claim the single vacant
  participant slot. It is not a browser session and does not grant room
  read access by itself.
- The claimant must have a valid authenticated session. After a successful
  claim, the backend creates membership; subsequent room reads require
  that membership.
- The first successful claimant consumes the Room Code. It cannot authorize
  another claimant. Concurrent claims must be serialized and exactly one
  request may create the second membership.
- The backend, not the frontend, derives the vacant role from the creator's
  active membership. A client cannot choose or override the joining role.
- Preview/lookup, when available, does not consume the code or create
  membership. It must disclose only the limited fields approved for preview.
- Existing legacy Invitation Token data may be read only for local migration
  and cleanup. It is not an active authorization mechanism.

### 4.3 Room Code pool and lifecycle

- A Room Code remains reserved while its room is active or disputed.
- When a room is closed with status `COMPLETED`, `EXPIRED`, or `CANCELLED`,
  the Room Code is released to the reusable pool and the closed room is
  removed from active Room Code lookup.
- Room closure, code release, and pool return must be performed atomically
  in one database transaction.
- A released Room Code may later be assigned to a new room. It is accepted
  that an old invitation link containing a reused code may resolve to the
  newer room.
- Do not invent cancellation rights or cancellation conditions. Code release
  occurs only after a valid room lifecycle operation has actually closed
  the room.
- A closed room's historical record remains available through its Room ID
  to authorized parties and Admin; releasing the code must not erase history.

### 4.4 Join and terms

- A successful Room Code claim establishes membership only. It does not
  mean the invitee has accepted the transaction terms.
- The invitee must see the full terms and independently accept or decline.
- Both participants must accept the same terms version. A material terms
  change creates a new version and invalidates prior acceptances.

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
- Fee config changes are restricted to a protected deployment/secret-management change-control process, audited and outside the Admin Console. This is not a second in-app staff role.
- Exact calculation method/thresholds/caps remain open; temporary values can be introduced only after user approves a formula.

## 8.1 Room-scoped participant bank destinations

- Each participant supplies exactly one bank destination for each room. The destination belongs to that participant's membership in that room; it is not a reusable user-profile bank account.
- Do not implement a profile-level list of saved bank accounts, a default account, or selection/reuse of a destination saved for another room.
- The room creator enters their own destination during room creation. The invited participant enters their own destination after the backend derives the opposite Buyer/Seller role and before the claim/join flow completes.
- Required fields are the bank identifier, account number, and account-holder name. The exact bank catalogue source and account-ownership verification capability remain open decisions. Never claim ownership is verified unless a supported bank/provider capability actually confirms it.
- The Seller's destination is reserved as the intended destination for a future Seller payout. The Buyer's destination is retained only as a potential destination for a future refund workflow if that workflow is separately approved and mutually authorized.
- Participant bank destinations are not the provider collection account and are not a source for constructing the Buyer payment QR. A Payment Intent/QR is a separate backend/provider-issued object.
- Preserve the exact room-scoped destination snapshot for that room. It must not be changed by edits to another room or any user profile.
- A destination change after transaction activation, if permitted by a separately approved workflow, requires step-up authentication, an audit event, notice to the other participant, destination review/re-verification, and a payout/refund hold until review is complete.
- Encrypt account numbers at rest using keys managed outside the application database. Mask account numbers in normal UI, logs, notifications, exports, and audit records.
- Full account-number reveal is restricted to an authorized action, requires recent re-authentication and a recorded reason, and generates an audit event. Never request a bank password, PIN, card security code, or banking OTP.
- Account ownership remains unverified unless a supported bank/provider capability actually confirms it. Otherwise mark the destination unverified or manually reviewed.

## 8.2 Unified Admin Console

- Provide one staff-only Admin Console at `/admin`; it is not a public/customer page.
- Use one staff role: `ADMIN`. All Admin capabilities live in the same console and navigation. Do not create separate Admin types for room/group management and money transfer, or separate `FINANCE_OPERATOR` and `FINANCE_APPROVER` role types.
- The Admin Console sections may include Overview, Rooms/Transactions, Finance, Payouts, Reconciliation, Disputes, and Audit/Security. These are functional sections, not separate staff roles or separate Admin products.
- Admin identity and authentication are separate from anonymous Buyer/Seller principals and their browser sessions.
- An authenticated Admin must be able to list and read every room independently of participant membership, including closed rooms. Admin access does not create membership, occupy a Buyer/Seller slot, or consume a Room Code. Read access is audited; mutation and financial permissions remain separately controlled.
- Admin may search transactions and rooms, review permitted transaction metadata, inspect finance status, prepare/approve payout requests subject to maker-checker, record manual transfer references, reconcile outcomes, and view audit/security events.
- Admin must not bypass the transaction state machine, alter the parties' agreed terms, impersonate Buyer/Seller, forge participant confirmations, force completion, or arbitrarily change payment/refund/payout outcomes.
- Entering a room code, transaction reference, or Dispute ID is lookup only; an identifier is never an authorization credential.
- To open a dispute, Admin submits the Dispute ID and a reason. The backend verifies that the dispute exists and is active, verifies the Admin session and allowed scope, creates a time-limited access grant, and audits the access. The resulting dispute view is read-only. No phone number or full payout account number is exposed in this view.
- Fee formula editing, provider secrets, and service-wide operational configuration remain protected deployment/secret-management change-control tasks outside the Admin Console; they are not a second Admin staff role.

## 8.3 Finance dashboard and payout queue

The dashboard must distinguish business value, verified cash movement, accounting fees, and payout obligations. Do not present these as interchangeable totals.

Required metrics:
- Total transaction value: sum of agreed room amounts; not proof of funds received.
- Verified incoming funds: amount confirmed through an authoritative provider/bank signal.
- Fees assessed: fees calculated under the approved fee-policy version.
- Fees collected: fees actually received and reconciled; never label assessed fees as collected.
- Pending Seller payout: eligible or reserved obligations not yet independently settled.
- Settled payout: transfers independently verified as successful.
- Dispute/exception hold: funds or payout obligations currently blocked from processing.
- Reconciliation variance: difference between the internal ledger and the external provider/bank record.

The finance table should include room code, transaction amount, Seller display name, bank name, masked account number, payout amount/quote version when available, current financial state, last update, and an exception indicator. Full bank-account details remain masked by default.

The UI may group items into three human-readable categories: Not processed, Completed, and Needs attention. These are filters only; they must not replace the underlying explicit state machine.

Suggested internal payout states:
- `AWAITING_PARTY_CONFIRMATION`
- `AWAITING_RECONCILIATION`
- `PAYOUT_ELIGIBLE`
- `PAYOUT_REVIEW`
- `PAYOUT_APPROVED`
- `PAYOUT_SUBMITTED`
- `PAYOUT_RECONCILIATION`
- `SETTLED`
- `ON_HOLD_DISPUTE`
- `EXCEPTION`

Do not mark a payout as complete merely because an Admin clicked a button or entered a transfer reference.

## 8.4 Controlled manual payout lifecycle

- A payout becomes eligible only when the backend verifies all required business conditions: both independent completion confirmations, verified incoming payment, no active dispute/hold, no unresolved payment/refund exception, and an approved/versioned payout destination and payout calculation.
- The exact fee formula and Seller net-payout calculation remain open. Do not hard-code a formula or derive a payout from transaction amount alone. A payout request must reference the applicable immutable fee-policy/quote version once that policy is approved.
- One Admin prepares the payout request, supplies a reason, reviews the masked destination, and re-authenticates before a full account number can be revealed.
- A second, different Admin account must approve the request. Both accounts have the same `ADMIN` role; maker-checker is an action-level control, not a role split. A creator cannot approve their own request. If a second Admin is unavailable, the payout remains pending.
- The actual bank transfer is performed in an authorized external banking channel, not directly by frontend JavaScript or by an unverified browser integration. The platform records the request and evidence; it does not claim custody or conditional escrow capability from this workflow.
- Record the payout order ID, room/destination version, amount/currency, external transfer reference, execution timestamp, acting Admin, approving Admin, and status transitions. Avoid storing unnecessary bank statement data.
- Reconcile against an authoritative bank/provider record or independently reviewed statement data. A screenshot supplied only by the person who initiated the transfer is not sufficient proof by itself.
- Only after reconciliation confirms the expected amount, destination, and unique transfer reference may the backend emit `SETTLED`.
- Failed, uncertain, duplicated, or mismatched transfers move to `EXCEPTION` or remain on hold. Do not blindly retry an uncertain transfer.
- Use idempotency keys, unique external references, atomic database transactions, row locking/reservations, and immutable ledger entries to prevent double payout.
- Disputes pause payout. Overdue deadlines do not automatically pay, refund, or close a transaction.

This workflow is a future controlled operating design. The prototype remains mock/sandbox-only. Live collection, holding, refund, and payout remain disabled until provider capability, contract, legal/operator authority, bank processes, security controls, and operational readiness are independently approved.

## 8.5 Admin authentication, MFA, and audit

- Require a dedicated staff authentication boundary for Admin; anonymous Buyer/Seller identity is not an Admin identity.
- Require MFA for every Admin account. Prefer Passkeys/WebAuthn; permit TOTP as a controlled fallback. Do not use SMS as the preferred Admin second factor.
- Require recent step-up authentication for payout preparation/approval, full bank-account reveal, destination change, dispute access, security-sensitive account changes, and sensitive exports.
- Revoke/rotate sessions on credential recovery, MFA reset, suspected compromise, and role/account status changes.
- Record Admin ID, action, target resource, reason, timestamp, request/correlation ID, session identifier hash, IP, User-Agent, pseudonymous device/browser risk signal, MFA method/freshness, and redacted before/after values where applicable.
- Audit login failures/successes, MFA events, authorization denials, dispute access, bank-account reveals/changes, payout preparation/approval/submission/reconciliation, exports, and security-setting changes.
- Audit logs must be append-only from the application perspective, access-controlled separately from routine business actions, and protected against modification/deletion by the actor being audited.
- Never log raw passwords, MFA codes, recovery secrets, session cookies/tokens, API secrets, or full bank-account numbers.
- IP address, User-Agent, and browser/device fingerprint are risk signals only. They can change, be shared, or be spoofed; never use them as identity proof or as a replacement for MFA.
- Minimize collected fingerprint data, define access and retention, document its purpose to users/staff, and apply the applicable privacy/legal review before production.

## 8.6 Rate limiting and abuse controls

Use independent, layered limits rather than relying on IP alone. Apply suitable buckets to IP/network, session, principal, Admin account, endpoint, room code, invitation credential, recovery credential, device-risk signal, and global service capacity. Include room lookup/join, invitation redemption, recovery, MFA, Admin login, chat, dispute access, payout actions, exports, and webhooks.

Use token-bucket or sliding-window policies, generic responses where enumeration is possible, progressive friction, monitoring, and `429` responses with retry guidance. Avoid permanent account lockouts that let attackers deny service to a victim. Trust forwarded client-IP headers only from explicitly configured reverse proxies.

## 8.7 Production source-inspection deterrence

- Production builds must not publish browser source maps; explicitly disable browser source maps and verify that deploy artifacts contain no `.map` files or source-map references.
- Ship optimized/minified production assets.
- As a best-effort deterrent only, production UI may suppress common browser inspection shortcuts: F12, Ctrl/Cmd+Shift+I/J/C, and Ctrl/Cmd+U. Do not apply this in development or tests.
- Do not block F5/reload, ordinary mouse clicks, normal navigation, keyboard accessibility, text selection, or ordinary copy/paste.
- This is not a security boundary. Browser-delivered JavaScript can still be downloaded and inspected using network tools, alternate shortcuts, browser automation, or other means. The repository is currently Public, so these browser measures do not restrict cloning or reading the GitHub source. Do not place secrets, authorization decisions, payout logic, or other security-critical controls in frontend code; enforce them on the server.
- Source-inspection deterrence must never be used as a substitute for authorization, secure coding, secret management, or server-side validation.

## 8.8 URL, navigation, and SQL injection

- Keep the app on one trusted origin and use normal client-side route navigation for a cohesive app-shell experience. Route paths may change as users navigate; forcing every screen to share one static URL provides no SQL-injection protection.
- Treat room codes, Dispute IDs, query strings, and route parameters as untrusted identifiers. They are lookup inputs, not authorization.
- Use parameterized queries/prepared statements for values. Allowlist any dynamic SQL identifiers such as sort columns; never concatenate untrusted values into SQL.
- Validate inputs server-side and encode output for the rendering context. Enforce authorization for every request, not only when the page first loads.
- Invitation/recovery secrets in URLs can leak through history, logs, analytics, and referrers. Redeem one-time credentials through a controlled POST exchange and remove sensitive values from the visible URL after redemption where practical.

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
| Disputes | Dispute state and time-limited, read-only Admin case access |
| Admin Console | One staff-only `/admin` surface and one `ADMIN` staff role across all Admin functions |
| Finance Operations | Payout eligibility, maker-checker approval, manual payout records, payout state machine |
| Participant Bank Destinations | Encrypted room-scoped bank destinations for each participant; one destination per participant per room, no reusable profile/default |
| Reconciliation | Provider/bank reconciliation, exceptions, duplicate prevention, settlement verification |
| Notifications | In-app, browser, optional verified email |
| Audit | Admin access, MFA/security events, sensitive-data access, payout and reconciliation actions |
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
- `admin_users` (single `ADMIN` staff role; no finance/group subroles in MVP)
- `admin_mfa_credentials`
- `admin_sessions`
- `admin_audit_logs`
- `security_events`
- `seller_payout_profiles`
- `seller_payout_profile_versions`
- `room_payout_destinations` (immutable versioned room snapshot)
- `payout_orders`
- `payout_approval_records` (maker-checker; distinct Admin accounts)
- `payout_events`
- `bank_reconciliation_records`

Exact columns, constraints, and indexes are specified in G3 API/Database Contract, after user journeys and wireframes are approved.

## 12. Security requirements

- Enforce participant authorization server-side for every room API and WebSocket subscription.
- Room code is lookup-only and is never authorization. Invitation tokens are high entropy, scoped, rate-limited, single-claim, and invalidated after use/expiry.
- Recovery code is high entropy, one-time, hashed at rest, rate-limited, and rotated after use.
- Phone numbers are unverified and hidden until mutual consent; observer cannot access them.
- Admin observer is deny-by-default, read-only, time-scoped to a dispute, and audited.
- System events cannot be created by clients.
- Text chat is rendered as text; sanitize/escape to prevent XSS.
- State transitions are explicit, versioned, idempotent where retried, and audited.
- Payment webhooks use signature verification, deduplication, and provider reconciliation.
- No credentials, recovery codes, session secrets, or raw payment secrets in logs.
- Rate limits apply to recovery, invitation lookup, message sending, and webhook endpoints.
- Admin uses a dedicated staff identity/session boundary, mandatory MFA, recent step-up authentication for sensitive actions, and deny-by-default server-side authorization on every request.
- The Admin Console has one ADMIN role. High-risk payout approval uses two distinct Admin accounts; no actor can approve their own payout request.
- Dispute ID is never authorization. Each Admin case access is validated server-side, time-scoped, reasoned, read-only, and audited.
- Participant bank-destination data is room-scoped (one destination per participant per room), encrypted at rest, masked by default, versioned, excluded from ordinary logs, and revealed only for an authorized, recently authenticated action.
- Payout and settlement transitions are idempotent and transactionally protected against replay, race conditions, and double payout. SETTLED requires independent reconciliation evidence.
- IP, User-Agent, and browser fingerprint are non-authoritative risk signals, not identity factors. Apply minimization and retention controls.
- Production browser source maps are disabled and optimized assets are shipped as a casual-inspection deterrent only; all meaningful security controls remain server-side.
- SQL values use parameterized queries; dynamic identifiers are allowlisted; route/query identifiers are untrusted input.
- Admin audit/security events are protected from alteration by the actor whose actions they record.

## 13. Delivery roadmap (supersedes old foundation-first sequence)

- **G0 v1.2:** Product/architecture baseline including unified Admin Console, room-scoped participant bank destinations, manual payout controls, reconciliation, and security requirements.
- **G1:** Complete the public/user sitemap, journeys, wireframes, design system, and responsive UX specification.
- **G1.1:** Design the unified staff Admin Console UX, including finance dashboard, payout queue, reconciliation, dispute-ID access, and audit/security views.
- **G2:** Update the Next.js user frontend using mock data and mock services.
- **G2.1:** Update the Admin Console frontend prototype using mock finance/payout data; no live bank transfer.
- **G3:** API contracts, database schema, payout/ledger state machines, and a threat model covering Admin and financial operations.
- **G4:** Backend foundation, staff identity/MFA, anonymous identity, sessions, and recovery.
- **G5:** Rooms, terms, transaction state machine, chat, events, realtime, and room-scoped participant bank-destination persistence.
- **G6:** Payment sandbox, immutable ledger, payout simulation, manual payout records, reconciliation, and refund simulation.
- **G7:** Notifications, scoped dispute access, unified Admin Console APIs, and protected backend configuration.
- **G8:** Security testing, end-to-end integration, reconciliation testing, and operational readiness.

Do not start the prior G1 Foundation Runbook as the next step. It is superseded by G1 UI/UX Blueprint. The runtime/infra work moves to G4 when the frontend product design is approved.

## 14. Open decisions and gates

1. Exact fee formula/tiers/caps and when a fee quote becomes immutable.
2. Whether either party or only Buyer may initiate a refund request.
3. Exact bank/account linked to payOS (not yet stated).
4. payOS capability for the required conditional hold/release model; not confirmed.
5. Legal/operator structure for live funds; must be reviewed before production money flows.
6. Data retention periods for phone, email, chat, events, disputes, and audit evidence.
7. How a user who begins with manual room-code lookup obtains and redeems the separate invitation credential, and how the creator revokes/reissues invitation tokens. The room code itself never authorizes joining.
8. Exact bank catalogue source, update responsibility, and supported account-ownership verification capability.
9. Admin staff provisioning, recovery, offboarding, and minimum staffing/availability policy for maker-checker operations.
10. Retention periods and privacy notice for Admin IP/device/browser-risk telemetry and financial audit evidence.
11. The legal and operational basis for any external manual transfer process, including authorized bank account ownership and reconciliation source.
