# Frontend Architecture and Contribution Rules

## 1. Architectural intent

The frontend is organized as a layered application, not a collection of pages with embedded data logic. A page composes a feature; features consume an application-facing context; application ports describe persistence/payment capabilities; mock infrastructure implements those ports. Domain types and rules do not depend on React or Next.js.

```text
Next.js routes (app/)
        ↓
Feature modules (features/)
        ↓
AppProvider / application facade
        ↓
Application ports (AppRepository, PaymentGateway)
        ↓
Infrastructure adapters (LocalStorageAppRepository, MockPaymentProvider)

Domain models + rules + policies are imported inward by the layers above.
```

## 2. Layer responsibilities

### `app/`

- File-system routing, page metadata, root layout, and global stylesheet import.
- Route files should remain thin; they render one feature root and should not implement transaction rules.

### `features/`

- User-facing workflows and screen composition.
- Holds local UI state (form draft, selected tab, open modal, filter) only.
- May call application commands through `useApp()`.
- Must not call localStorage directly, generate authoritative financial status, or call bank/payOS endpoints.

### `components/`

- `components/ui/`: reusable Button, Card, Field, Badge, Modal, Icon, SectionHeading.
- `components/layout/`: shell, brand, recovery-code notice.
- Components should be presentation-focused and receive values/handlers through props.

### `domain/`

- `models.ts`: canonical frontend domain types and state DTOs.
- `rules.ts`: state metadata, role labels, transition predicates, sequence helper.
- `policies/fee-policy.ts`: provisional display-only fee estimate. The final fee must be authoritative in backend configuration.
- Do not import React, Next.js, browser APIs, or infrastructure into this layer.

### `application/`

- `use-cases/create-room.ts`: creates and validates a room aggregate independently of React components.
- `ports/AppRepository.ts`: persistence boundary.
- `ports/PaymentGateway.ts`: payment intent boundary. Production implementation must call our backend only.
- New use cases and ports belong here when a feature needs a reusable application operation or external capability.

### `infrastructure/mock/`

- `LocalStorageAppRepository`: browser-local prototype persistence.
- `MockPaymentProvider`: fake payment intent and fake confirmation; no network requests.
- `seed.ts`: explicit demo fixtures.
- Production adapters belong in a separate infrastructure folder and must be injected through the same ports.

### `providers/`

- `AppProvider` is the browser application facade/composition root for prototype state: hydration, repository persistence, command exposure, and demo orchestration.
- Do not let feature components mutate `DemoState` directly.
- If the provider grows substantially, split its commands into cohesive application services/use cases without moving business rules into React components.

## 3. Naming and data conventions

- TypeScript types/interfaces: `PascalCase` (`TransactionRoom`, `RoomEvent`).
- Variables/functions: `camelCase` (`createRoom`, `termsAcceptedBy`).
- Constants: `UPPER_SNAKE_CASE` (`ROOM_STATUS_META`).
- Database names (future): `snake_case` plural table names (`room_participants`); API JSON stays `camelCase`.
- IDs are opaque strings. UI must not parse database identifiers.
- Money is integer VND (`number` safe integer for this prototype); never use floating-point decimal money arithmetic. Backend must use a safe integer/minor-unit or decimal strategy and validate bounds.
- Timestamps are ISO 8601 UTC strings (`toISOString()`); render using `Asia/Ho_Chi_Minh` display timezone.
- State enums use uppercase string literals. Keep translation labels in presentation metadata, not in persisted values.

## 4. State and persistence

- `DemoState` is a versioned prototype snapshot.
- The current repository adapter persists only in the current browser's localStorage; it is not a multi-user data store.
- Components read state via selectors exposed by `useApp()` and issue commands through explicit methods.
- Do not store plaintext recovery secrets after the one-time reveal. The demo currently keeps only a digest in local data.
- Do not add real PII, real bank data, or real transaction data to seed fixtures.

## 5. Transaction state rules

- Room setup window: one hour from room creation. It covers invitee join, mutual acceptance of the same terms version, and mock payment verification.
- Delivery timer starts after both terms accept and payment is confirmed.
- Inspection timer starts when Seller records handover.
- Only delivery time can be extended. Repeated extensions need both parties' approval and cannot shorten the deadline. Inspection duration does not change.
- Overdue never triggers automatic payout, refund, or closure.
- Buyer receipt confirmation and each participant's completion consent are separate actions.
- Dispute pauses completion/settlement. The observer is read-only and cannot see phone numbers.

## 6. How to add a feature

1. Confirm the product rule in `docs/g0` first. If unknown, mark it open rather than guessing.
2. Add/update domain types and pure rules.
3. Add an application port/use case if a reusable operation or external capability is involved.
4. Implement mock adapter behavior under `infrastructure/mock`.
5. Expose the operation through `AppProvider`.
6. Build UI under the relevant feature folder using shared components.
7. Add tests for domain rules and interaction states.
8. Update the engineering documentation and G0 decision log when the behavior changes.

## 7. Do not do these things

- Do not call payOS or bank APIs from browser code.
- Do not trust client-side state for authorization, timeouts, payment verification, fee calculation, refunds, or payout.
- Do not use IP/browser fingerprint as identity proof.
- Do not turn a room code into an authorization credential.
- Do not allow users to create System Events through the chat composer.
- Do not let the dispute observer mutate room data or access phone numbers.
- Do not silently edit/delete historical messages or financial events.
