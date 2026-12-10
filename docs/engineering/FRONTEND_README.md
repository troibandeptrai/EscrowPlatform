# EscrowPlatform — Frontend Prototype

> Project brand is intentionally undecided. `EscrowPlatform` is the repository/project codename, not a final customer-facing brand.

A web-first transaction coordination prototype for exactly two human participants per room: Buyer and Seller. The first implementation is frontend-only and uses local mock data. It is designed around explicit domain types, application ports, infrastructure adapters, feature modules, and reusable presentation components so the future NestJS API can replace mock adapters without rewriting the UI.

## Current scope

- Modern, simple Transaction Hub homepage. Create Transaction and Join Transaction are the primary actions; My Transactions stays on the homepage.
- Create a room by choosing Buyer/Seller and entering the amount first, then completing the agreed transaction terms.
- Join with one Room Code, typed directly or carried in a share link's `code` parameter. The first successful participant claim consumes it; no separate Invitation Token exists.
- The prototype keeps an available-code list in localStorage and returns a code when a room is completed, expired, or cancelled. This is a single-browser demonstration, not a cross-device code pool.
- Multi-room anonymous principal model; role is assigned separately in each room.
- Room workspace with transaction overview, chat/system-event timeline, terms, payment state, delivery/inspection timers, delivery extension, two-party completion, dispute state, and read-only observer view.
- Recovery-code demo, notification preferences, help, terms draft, and privacy information pages.
- Responsive desktop and mobile layouts.

## Important prototype boundaries

- **No real payment is performed.** The only payment adapter is `MockPaymentProvider`; it creates fake references and does not contact payOS, MB, or any bank.
- No QR payload, real collection, custody, payout, or refund is implemented.
- No payment-provider credential or bank secret belongs in browser code. A production frontend must call our own backend API; provider credentials and webhooks stay server-side.
- Browser data is stored in `localStorage` for this prototype. It is not shared between devices, users, or browsers and is not a production identity/session store.
- The recovery-code screen is a local demonstration. Cross-device recovery requires a backend-held verifier, atomic single-use redemption, rate limits, code rotation, and old-session revocation.
- Phone numbers entered by participants are unverified contact details. Mutual consent controls display to Buyer/Seller; they are not proof of identity. Observer UI does not render them.
- Email verification and notification behavior are simulated. Browser notifications require explicit browser permission. SMS is not used.
- The fee displayed in the prototype is an explicitly provisional estimate in `apps/web/src/domain/policies/fee-policy.ts`; it is not a final tariff and must be replaced by backend-owned configuration.
- Refund initiation policy is still open. The UI therefore shows a disabled explanatory placeholder rather than inventing who can initiate a request.
- The observer route is a UI demonstration only. Actual observer authorization must be enforced by the backend for every REST and WebSocket request.
- The public repository choice is controlled by the repository owner. Do not commit real personal data, recovery codes, session values, provider secrets, bank data, or real transaction records.

## Stack

- Next.js App Router 16.5.1
- React / React DOM 19.3.1
- TypeScript (strict mode)
- Tailwind CSS 4.3.5 with PostCSS integration; feature styling is organized in the global design-system stylesheet
- pnpm workspace

Next.js 16 requires Node.js 20.9 or newer. Use a supported Node LTS release already installed on your machine; this project has been prepared for Node 22/24-compatible environments. See the official [Next.js installation requirements](https://nextjs.org/docs/app/getting-started/installation).

## Run locally (Windows PowerShell)

From the repository root:

```powershell
# Enable Corepack and activate the package-manager version declared in package.json.
corepack enable
corepack prepare pnpm@10.0.0 --activate

pnpm install
pnpm dev
```

Open `http://127.0.0.1:3000`.

Useful checks:

```powershell
pnpm verify:structure
pnpm typecheck
pnpm lint
pnpm build
```

The project does not currently include a generated `pnpm-lock.yaml` because package installation could not be completed in the authoring environment. Generate it with `pnpm install` on the development machine and commit it before relying on frozen installs or CI.

## Sync into an existing local Git clone

If your local clone already contains `docs/g0`, run the PowerShell sync helper from this extracted project folder:

```powershell
.\scripts\Sync-Frontend-To-Repo.ps1 -RepoPath "C:\path\to\your\EscrowPlatform"
```

The helper copies the frontend, root workspace files, and `docs/engineering` while preserving the approved `docs/g0` files. It does not commit or push. Review `git status`, then commit and push manually. Use `-Overwrite` only after reviewing any existing `apps/web` files.

## Routes

| Route | Purpose |
|---|---|
| `/` | Transaction Hub + My Transactions |
| `/create` | Create room wizard |
| `/join` | Join with one five-character Room Code or a link containing that same code |
| `/room/[roomId]` | Transaction workspace, timeline/chat, terms, payment mock, actions |
| `/observer/disputes/[roomId]` | Read-only dispute observer demonstration |
| `/recovery` | Local recovery-code demonstration |
| `/settings/notifications` | In-app, browser, optional email notification preferences |
| `/help` | User guidance |
| `/terms` | Draft prototype terms |
| `/privacy` | Prototype data/privacy explanation |

## Architecture map

```text
apps/web/src/
├── app/                  # Next.js route composition and metadata
├── components/            # Reusable design-system and layout components
├── domain/                # Domain types, rules, statuses, fee policy
├── application/           # Use cases and provider/repository ports
├── features/              # Homepage, create, join, room, recovery, etc.
├── infrastructure/mock/  # LocalStorage repository, seed data, mock payment adapter
├── lib/                   # IDs, formatting, room-reference parsing
└── providers/             # Browser app state/application facade
```

Read [`docs/engineering/FRONTEND_ARCHITECTURE.md`](docs/engineering/FRONTEND_ARCHITECTURE.md) and [`docs/engineering/API_INTEGRATION_CONTRACT.md`](docs/engineering/API_INTEGRATION_CONTRACT.md) before extending the frontend or connecting the backend.

## Current backend integration status

- The frontend still uses local mock data and localStorage. Local browser
  state is not shared across users, devices, or browsers and is not a
  production identity or authorization boundary.
- A local NestJS/PostgreSQL backend vertical slice now issues Room IDs,
  creates browser sessions, checks room membership, and supports the
  one-time Room Code claim operation.
- The UI has not yet migrated room creation, preview, claim, room detail,
  timeline, or payment operations to the backend.
- The next integration step is a typed HTTP repository/API adapter. Feature
  components should continue consuming application ports rather than calling
  fetch directly.
- Room Code is the only invitation/claim credential. Do not reintroduce an
  Invitation Token in frontend state or routes.
- Payment remains mock/sandbox only; provider credentials and financial
  authority stay server-side.

## G0 baseline

The approved G0 product and architecture documents are maintained in `docs/g0/` in the GitHub repository. The frontend must continue to follow those decisions. If a business rule changes, update the product specification and decision log before changing UI behavior.
