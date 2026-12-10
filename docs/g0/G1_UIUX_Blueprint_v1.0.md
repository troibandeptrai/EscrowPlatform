# G1 UI/UX Blueprint — v1.0

> Depends on: Product Specification v1.0 as amended by Architecture Contract G0 v1.2 and its 2026-12-10 Room Code decision.
> Scope: Product design and frontend interaction specification; no backend or live payment integration.  
> Public brand: undecided. Do not publish `escrow-platform` as customer-facing branding.

## 1. Design principles

1. The homepage is an action hub, not a marketing landing page.
2. Create Transaction and Join Transaction are visible in the first viewport on desktop and mobile.
3. My Transactions is also visible on the homepage, directly below or alongside the primary actions.
4. Avoid a conventional full-width horizontal navbar. Use a compact brand mark, small utility actions, and contextual navigation.
5. Use plain Vietnamese, familiar labels, short instructions, clear states, and strong contrast.
6. Mobile is a first-class layout; do not merely shrink desktop columns.
7. Financial states must distinguish detected, verified, processing, and completed outcomes.

## 2. Visual direction

- Style: Modern Fintech, friendly and restrained.
- Palette direction: deep forest green, soft warm/off-white background, muted green surfaces, dark readable text, amber for waiting, blue for in-progress, red for error/dispute, green for verified success.
- Shape: soft rounded corners, clear cards, subtle borders, restrained shadows.
- Typography: accessible sans-serif; large headings but compact data labels.
- Illustration: abstract protective shield/transaction motif; avoid implying an insurance guarantee or guaranteed safety.
- Avoid excessive marketing copy, large hero imagery that pushes actions below the fold, or unexplained financial jargon.

## 3. Site map

### Public and user areas

- `/` — Homepage / Transaction Hub.
- `/create` — Create room flow.
- `/join` — Join by one Room Code, entered directly or carried in the share link's `code` parameter.
- `/room/[roomRef]` — Transaction workspace.
- `/room/[roomRef]/terms` — Versioned terms review (can be a step/overlay in room).
- `/room/[roomRef]/payment` — Payment instructions/status (mock/sandbox only).
- `/room/[roomRef]/dispute` — Dispute status and evidence instructions (text-only chat remains separate).
- `/recovery` — Recover anonymous principal using recovery code.
- `/settings/notifications` — Browser/email notification preferences.
- `/help` — Help center.
- `/terms` and `/privacy` — Terms and privacy information.

### Restricted observer area

- `/observer/disputes/[disputeRef]` — read-only view of agreed terms, chat, and room events. No phone numbers; no mutation controls. Requires privileged observer authentication.

No public admin page for fee configuration in MVP. Operational configuration is backend-only.

## 4. Homepage layout

### Desktop

- Compact brand identity in a small left/upper corner, not a full nav bar.
- A distinct asymmetrical split composition.
- Large primary action area with two prominent cards/buttons: Create transaction and Join transaction.
- My Transactions panel is in the same first screen when viewport permits; otherwise begins immediately below the action hub without a large intervening hero section.
- Small utility links: Help, fee information, terms/privacy, notification settings.
- Transaction list card shows room code, role, amount, state, last activity, unread count, and action needed.

### Mobile

- Compact brand row with one Help control.
- Short headline and one-line explanation.
- Full-width Create Transaction primary card.
- Join Transaction card with code field and submit action.
- My Transactions appears immediately after both actions.
- Transaction cards are stacked; large touch targets; no horizontal overflow.

### Homepage interactions

- Create opens the role + amount first step.
- Join accepts the same Room Code directly or through a link. The first successful claim consumes the code.
- Search My Transactions by room code.
- Filters: All, Needs action, In progress, Completed; Disputed/Overdue must remain visible and discoverable.
- Unread message count is shown per room.

## 5. Create transaction flow

1. Select own role: Buyer or Seller.
2. Enter transaction amount first.
3. Create a draft room and receive a shareable invite link and manual join code.
4. Complete remaining terms in a guided sequence:
   - Transaction name.
   - Product/service description.
   - Delivery conditions.
   - Delivery deadline/duration.
   - Inspection duration.
   - Additional terms.
5. Review summary and publish terms version.
6. Share invite link or code.
7. Show one-hour pre-transaction countdown and progress: invitee joined, terms acceptance, payment status.

Do not show a financial success state until a mock/sandbox provider event is verified by the frontend mock service/backend contract.

## 6. Join flow

1. Invitee opens the creator's link or enters the same Room Code manually.
2. Validate the code and show the available room preview; reject unknown, expired, closed, or already-claimed codes.
3. On confirmation, the first successful claim receives the vacant slot and the role opposite to the creator. The code is consumed immediately.
4. The invitee reviews the full current terms version and independently accepts or declines it.
5. If the code has already been claimed, show a generic unavailable message and do not expose additional room data.
6. If the invitee is Buyer, continue to the payment sandbox/mock flow after both parties accept the same terms version.
7. When the room is closed, release the code to the pool; the closed room is no longer reachable by Room Code.
## 7. Transaction workspace

### Desktop composition

- Main content: transaction summary, milestone/timer panel, and action controls.
- Adjacent or lower panel: unified chat/system-event timeline.
- Keep the timeline prominent; it is a core feature, not a hidden support widget.
- Use a compact collapsible details area for full terms and participants.

### Mobile composition

- Transaction status and amount at top.
- Compact collapsible participant/terms summary.
- Primary next action clearly visible.
- Chat/timeline occupies the main body with a sticky text composer at the bottom.
- Do not hide overdue/dispute/payment status behind menus.

### Room sections

- Overview: amount, roles, current state, next action, active timer.
- Terms: current terms version and acceptance state for both sides.
- Timeline: text messages plus immutable system events.
- Payment: mock/sandbox payment status and reference.
- Delivery/Inspection: separate timers and participant actions.
- Delivery extension: available only for the delivery deadline; either party can request, both must approve, repeated extensions are allowed, and the deadline cannot be shortened.
- Inspection period: fixed by the accepted terms in MVP and cannot be extended.
- Resolution: delivery extension, completion, refund request, dispute.

## 8. Timeline and chat UI

- User messages are visually distinct left/right according to sender.
- System events use centered, low-noise event cards with icon, event label, details, and timestamp.
- Display `sent` and `read` states for user messages.
- Text-only composer; no image/file picker, edit, delete, or typing indicator.
- System Bot is visually labelled as the platform, not as a human participant.
- Admin observer presence generates a visible event; observer is clearly labelled and has no composer or action controls.
- Use optimistic UI only for ordinary user messages with clear pending/failed states; system events must appear only after server acknowledgment.

## 9. Transaction states and UI labels

Use user-facing Vietnamese labels rather than raw enum values. Suggested mapping:

| Internal state | User-facing label |
|---|---|
| `WAITING_FOR_PARTICIPANT` | Đang chờ người còn lại |
| `TERMS_PENDING` | Chờ thống nhất điều kiện |
| `WAITING_FOR_PAYMENT` | Chờ thanh toán |
| `PAYMENT_DETECTED` | Đã phát hiện giao dịch, đang xác minh |
| `PAYMENT_CONFIRMED` | Đã xác nhận thanh toán |
| `WAITING_FOR_DELIVERY` | Chờ bàn giao |
| `INSPECTION` | Đang kiểm tra hàng |
| `OVERDUE` | Đã quá thời hạn |
| `DISPUTED` | Đang có tranh chấp |
| `REFUND_PENDING` | Chờ hai bên xác nhận hoàn tiền |
| `PAYOUT_PROCESSING` | Đang xử lý thanh toán ra |
| `COMPLETED` | Giao dịch hoàn tất |
| `EXPIRED` | Phòng đã hết hạn |

## 10. Interaction and validation states

Every page/flow must specify:

- Initial/loading state.
- Empty state.
- Success state.
- Validation error.
- Network failure/retry state.
- Expired invitation/session state.
- Unauthorized access state without leaking room details.
- Duplicate submission state.
- Pending payment verification state.
- Disputed/overdue state.

## 11. Accessibility and responsive requirements

- Full keyboard navigation for forms and controls.
- Visible focus indicators.
- Labels associated with inputs; error messages announced accessibly.
- Minimum comfortable touch target sizing.
- Do not rely on color alone to express status; pair status color with text and icon.
- Support narrow mobile screens, tablet, laptop, and wide desktop.
- Respect reduced-motion preferences.

## 12. G1 deliverables

1. Approved sitemap and screen inventory.
2. User flows for create, join, payment, delivery, inspection, extension, completion, refund, dispute, recovery, and notifications.
3. Low-fidelity wireframes for desktop and mobile.
4. Design tokens and reusable component inventory.
5. High-fidelity homepage design matching the approved Transaction Hub direction.
6. High-fidelity create/join and transaction workspace designs.
7. Interaction/state specifications and responsive behavior.
8. Clickable frontend prototype or static responsive mock before production frontend implementation.

## 13. G1 acceptance criteria

- A first-time visitor can identify Create and Join immediately without searching a navigation menu.
- My Transactions appears on the homepage.
- Desktop and mobile layouts are intentionally designed, not merely scaled.
- Create flow starts with role and amount, then gathers the remaining terms.
- Invitee can review all terms before accepting.
- Every major transaction state has a clear human-readable label and next action.
- Chat and system events are distinguishable in a single timeline.
- No live bank transfer, collection, payout, or refund is possible from the prototype.
- All mock data is clearly identified as sample data.
