# Product Specification — v1.0

> Project codename: `escrow-platform` (technical working name only; public brand undecided)  
> Product channel: Web-first  
> Status: Historical v1.0 baseline. Room Code rules are superseded by the G0 v1.2 Decision Log amendment dated 2026-12-10.
> Date: 2026-12-07

## 1. Product goal

Build a simple, accessible web platform that coordinates a transaction between exactly two human participants: a Buyer and a Seller. Each transaction has its own room, terms, timeline, payment state, delivery/inspection milestones, chat, and dispute state. A system bot posts automated system events and notifications; it does not converse with users.

The homepage must make the two primary actions obvious immediately: **Create transaction** and **Join transaction**. A user's rooms appear on the homepage as well.

The product is not authorized by this specification to receive, hold, control, or disburse real customer funds. Development and MVP verification use mock payments and/or provider sandbox only until provider contracts, product capabilities, legal responsibilities, and operating arrangements are independently confirmed.

## 2. Actors

- **Anonymous Principal:** pseudonymous identity created by the server; not a verified real-world identity.
- **Browser Session:** one active browser session associated with a principal.
- **Room Creator:** the person who creates a room and chooses their role.
- **Buyer:** the participant who pays the transaction amount and intermediary fee.
- **Seller:** the participant who receives the transaction proceeds, subject to a future approved payout arrangement.
- **System Bot:** a non-human system actor that posts generated events and automated reminders only.
- **Dispute Observer:** privileged read-only observer who may join a disputed room. It cannot change transaction, chat, payment, refund, or room data and cannot view participants' phone numbers.
- **Backend Operator:** a protected operational role/configuration process. Fee and service configuration are handled in the backend, not through the Dispute Observer role.

Each room has exactly two human participants: one Buyer and one Seller. The bot is not a human participant and does not consume a participant slot.

## 3. Identity and recovery

### 3.1 Anonymous use

- No traditional user registration with username/password is required for Buyer or Seller in MVP.
- The server creates one Anonymous Principal for a new browser identity and associates secure browser sessions with it.
- One principal may participate in multiple rooms and may be Buyer in one room and Seller in another.
- IP address, User-Agent, and browser/device signals are risk signals only. They must not be used as proof of identity or as the sole basis for account recovery.

### 3.2 Recovery code

- At principal creation, issue a long, high-entropy recovery secret in an uppercase alphanumeric format resembling the user's example (for example, 26 characters from a 32-character alphabet; example strings in docs are illustrative only).
- Generate it with a cryptographically secure random number generator. A 26-character uniform Base32-style code provides 130 bits of entropy.
- Display the recovery code once and require the user to save it. Do not send it by email or put it in URLs, logs, analytics, or notifications.
- Store only a cryptographic hash/verifier server-side, never the raw code.
- It is a one-time recovery credential, not a time-based OTP/TOTP and not a code to enter on every login.
- On successful recovery, rotate the recovery code and revoke previous browser sessions by default; record an audit event. Rate-limit attempts and use generic error messages.
- If the user loses both the browser session and recovery code, recovery is not guaranteed in MVP.

### 3.3 Contact information and consent

- Buyer and Seller enter their phone numbers as unverified contact information; no phone OTP is required in MVP.
- Phone numbers are not identity proof and cannot be used to recover a principal.
- Each participant controls whether to share their phone number. The other participant sees it only after both participants have consented to sharing.
- A Dispute Observer cannot view phone numbers regardless of consent.
- Email is optional. If provided for email notifications, the address must be verified through a confirmation link before notifications are enabled.
- No SMS notifications are sent.

## 4. Room creation and one-time Room Code claim

### 4.1 Creation flow

1. The creator chooses whether they will act as Buyer or Seller.
2. The creator enters the transaction amount first.
3. The server creates the room and issues its opaque Room ID.
4. The creator completes the transaction terms:
   - Transaction name/title.
   - Product/service description.
   - Transaction amount.
   - Delivery/buy-sell conditions.
   - Delivery deadline/duration.
   - Buyer inspection period.
   - Additional terms.
5. The server issues one Room Code in the format `LP-` plus exactly
   five case-sensitive alphanumeric characters.
6. The creator shares the Room Code or a link containing that code.
7. The other party uses the code to preview the room and submit a claim.
8. The backend assigns the role opposite to the creator and atomically
   creates the second membership.
9. The invitee sees the complete terms before accepting or declining.
10. Both parties must accept the same terms version.

### 4.2 One-time claim security

- Room Code is the only invitation/claim credential. There is no separate
  Invitation Token.
- The first successful claimant consumes the code and claims the single
  vacant participant slot. All later claims using that code fail.
- The Room Code does not grant room read access without an authenticated
  session and a successful membership claim.
- Two concurrent claim requests must result in exactly one successful
  membership creation. The backend enforces this through a database
  transaction, row locking, and uniqueness constraints.
- Rate limits apply before Room Code lookup to reduce enumeration risk.
- Preview does not consume the Room Code or create membership.
- The code remains reserved while the room is active or disputed.
- On valid room closure (`COMPLETED`, `EXPIRED`, or `CANCELLED`), release
  the code to the reusable pool and remove the closed room from active code
  lookup. Releasing the code must not delete historical room data.
- Reuse of a released code may cause an old link to resolve to a newer room;
  this is an accepted product behavior.
- Legacy Invitation Token data may only be handled by localStorage migration
  and cleanup, not as a live credential.

## 5. Pre-transaction window and room expiry

- A single one-hour pre-transaction window begins when the room is created.
- Within this window, the second participant must join, both parties must agree to the same terms version, and the Buyer must complete payment through the configured mock/sandbox flow.
- If the second party does not join, terms are not mutually accepted, or payment is not confirmed before the one-hour window ends, the room expires.
- When terms are accepted by both parties and payment is confirmed, the pre-transaction timer ends and the active transaction timeline begins.
- Expiry must never trigger automatic release, payout, or refund.

## 6. Transaction timing and milestones

The active transaction has two distinct time periods:

1. **Delivery period:** starts after both parties accept the same terms version and payment is confirmed. Seller must submit the delivery milestone before the agreed delivery deadline.
2. **Inspection period:** starts when Seller records that delivery/hand-over has occurred. Buyer has the agreed inspection period to inspect and respond.

If the active deadline passes without completion, the transaction moves to `OVERDUE`. It does not automatically pay, refund, or close. The parties may request an extension or open a dispute.

### 6.1 Extension

- Either party may request an extension.
- The other party must independently approve it.
- Extensions may be requested repeatedly; no fixed maximum count is imposed in MVP.
- **Only the delivery period can be extended.** The inspection period cannot be extended in the MVP.
- Either party may request a delivery-period extension; the other party must independently approve it.
- Repeated delivery-period extensions are allowed; no fixed maximum count is imposed in MVP.
- The new delivery deadline must not be earlier than the existing delivery deadline. An extension must never shorten the agreed delivery time.
- Extending the delivery period does not change the inspection duration or inspection deadline rules. The inspection period still starts when Seller records delivery/hand-over.
- Every request, approval, decline, and applied delivery deadline is recorded in the room timeline as a backend-generated system event.

## 7. Completion, refund, and dispute

### 7.1 Completion

- The room always displays a completion action, but the action is enabled only when the transaction is in an eligible state.
- Buyer and Seller must each confirm completion independently.
- A single party's confirmation never completes the transaction.
- The platform records `BUYER_COMPLETION_CONFIRMED` and `SELLER_COMPLETION_CONFIRMED` separately.
- Completion of the commercial workflow does not itself prove a payout has occurred. `COMPLETED`/`SETTLED` must be based on the approved provider workflow and verified outcome; in MVP this remains simulated/sandbox-only.

### 7.2 Refund request

- Either party may initiate a refund request (subject to the final UI decision); both parties must independently consent before the request is sent to the provider workflow.
- A single party cannot force a refund.
- Refund processing/result is tracked separately from the two consent records.
- No real refund is executed in MVP.

### 7.3 Dispute

- Either party may open a dispute.
- On dispute, automatic completion and settlement actions pause.
- A Dispute Observer may join to view the room's agreed terms, chat, and system-event history.
- Dispute Observer cannot post messages, edit/delete messages, change room state, approve refund, trigger payout, or view phone numbers.
- Dispute Observer access is audited and produces a visible system event.
- The observer does not adjudicate the dispute. The parties must reach mutual agreement; if they do not, the room remains disputed and financial actions stay paused.

## 8. Chat and system timeline

### 8.1 User messages

- Text-only chat within each room.
- No image/file attachments in MVP.
- No editing or deleting messages in MVP.
- Show message sent and read state.
- Chat history is retained according to a future approved retention policy; no silent alteration is allowed.
- Each chat request is scoped to a room membership and authenticated principal/session.

### 8.2 System events

- System events are generated by the backend only. The browser cannot create or impersonate them.
- System Bot posts events and automated reminders only; it does not answer user messages.
- User messages and system events are stored separately but rendered in one chronological timeline.
- Required events include room creation, Buyer/Seller join, terms version issued/accepted/declined, payment intent created, payment detected, payment confirmed, delivery submitted, inspection started, extension requested/approved/declined/applied, overdue, dispute opened, observer joined/left, refund requested/consented/processing/result, completion confirmations, payout processing, and verified settlement.
- `PAYMENT_DETECTED` and `PAYMENT_CONFIRMED` must remain distinct.
- `SETTLED` may only be posted after a verified payout outcome; MVP uses mock/sandbox evidence only.

### 8.3 Realtime

- REST API for sending messages and loading paginated history.
- WebSocket for new messages, system events, unread counters, and read-state changes.
- Persist the event/message before broadcasting it.
- Use monotonically increasing per-room sequence numbers to order messages/events reliably.

## 9. Homepage and interface

- No conventional full-width top navigation bar.
- Distinctive Modern Fintech “Transaction Hub” layout, asymmetric but easy to understand.
- First viewport must emphasize two actions: Create transaction and Join transaction.
- “My transactions” list is displayed on the homepage.
- Filters: All, Needs action, In progress, Completed (and disputed/overdue state visibility).
- Search by room code.
- Show the user's role, amount, current state, last activity, and unread count for each room.
- Mobile UI uses stacked action cards and room cards; desktop uses an asymmetric split layout.
- Use plain Vietnamese labels for end users; avoid technical terms such as ledger, settlement, principal, and webhook in normal UI.

## 10. Notifications

- In-app notifications and unread counts.
- Browser notifications, only after permission is granted.
- Optional email notifications, only after email verification and user consent.
- No SMS notifications.
- Email/browser notification content should avoid exposing sensitive financial or personal details unnecessarily.

## 11. Payment and fee model

- payOS is the first provider candidate because the user already has a payOS-linked bank account; the exact linked bank/account type has not been recorded and must not be assumed.
- Use Mock Payment Provider first, then payOS sandbox if account access and sandbox capability permit.
- Collection, refund, and payout are separate provider capabilities. Do not assume a collection webhook implies escrow custody or an available payout source.
- Real-money collection, holding, payout, and refund remain disabled pending provider confirmation, contractual approval, and legal review.
- One intermediary fee is charged to Buyer. Room-maintenance duration is included in this single fee; do not create a second fee line.
- Exact fee formula and values remain configurable in backend settings and are not hard-coded in frontend or transaction logic.

## 12. MVP non-goals

- Real-money escrow/custody or live payout/refund.
- SMS notifications.
- Voice/video, image, or file chat.
- Public user account/password login.
- Zalo bot/client implementation (future API compatibility only).
- Admin authority to adjudicate disputes or change user transaction states.
- Admin web UI for fee/configuration changes in MVP; operational configuration is controlled in backend.

## 13. Acceptance criteria

1. One principal can create and join multiple rooms with different roles.
2. Every room has exactly one Buyer and one Seller human participant.
3. The server issues an opaque Room ID and one Room Code; the first successful authenticated claim consumes the code and creates the only vacant membership.
4. Both parties must accept the same terms version.
5. One-hour pre-transaction expiry is enforced server-side.
6. Delivery and inspection timers are distinct and server-controlled.
7. Only the delivery period can be extended; every extension requires mutual approval, may be repeated, and cannot shorten the existing delivery deadline. The inspection period is not extendable in the MVP.
8. Both parties independently confirm completion; neither party can force completion.
9. Refund requires mutual consent; dispute pauses automatic financial actions.
10. Dispute Observer is read-only and cannot view phone numbers.
11. Chat is text-only, immutable in MVP, and has sent/read state.
12. System events are backend-generated, persisted before broadcast, and ordered per room.
13. Homepage immediately exposes Create, Join, and My Transactions.
14. Email is optional and must be verified; no SMS is sent.
15. All payment flows are mock/sandbox only until a separate live-money approval gate passes.

## 14. Open decisions (must not be guessed)

1. Exact fee formula, thresholds, caps, and whether a displayed fee estimate is fixed at room creation or recalculated before payment. Fee values remain backend-configurable.
2. Whether either party or only Buyer may initiate a refund request; mutual consent is required either way.
3. Exact provider-supported source of funds and conditional hold/release model for any future live flow.
4. Exact identity of the bank account already linked with payOS and the merchant/account eligibility.
5. Retention duration for chat, phone, email, and dispute records; must be set after privacy/legal review.
