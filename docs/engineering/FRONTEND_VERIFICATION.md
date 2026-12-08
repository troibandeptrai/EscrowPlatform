# Frontend Verification and Known Limitations

## Checks completed in the authoring environment

- `node scripts/Verify-Frontend-Structure.mjs` passed: required routes present, local imports resolved, and every referenced icon name exists in the shared icon catalog.
- Targeted domain smoke tests passed for room aggregate creation, creator role/terms acceptance, the one-hour setup TTL, provisional fee calculation, delivery-extension eligibility, and room event sequencing.
- All `.ts` and `.tsx` files were transpiled with the available TypeScript compiler to catch syntax errors.
- A strict project-wide TypeScript check was run using temporary ambient stubs for React/Next types because dependencies were not installed in the container. This catches many internal type errors but is **not equivalent** to compiling against the real installed framework type packages.
- Relative import paths and local `@/` module targets were inspected.
- Domain and state transitions were reviewed against the G0 rules, including setup expiry, delivery/inspection timers, delivery-only extensions, two-party completion, disputes, room-scoped chat, and mock payment boundaries.

## Checks not completed

- `pnpm install` could not run because the authoring environment had no working package-manager executable and registry access timed out.
- A real `next build`, framework TypeScript check, ESLint run, and browser E2E test have **not** been completed.
- Do not treat this archive as production-ready until those checks run on the developer's machine and any issues are fixed.

## Run the full checks on Windows

```powershell
corepack enable
corepack prepare pnpm@10.0.0 --activate
pnpm install
pnpm verify:structure
pnpm typecheck
pnpm lint
pnpm build
pnpm dev
```

After `pnpm install`, commit the generated `pnpm-lock.yaml` so future installs are reproducible.

## Known prototype limitations

- `localStorage` means one browser profile only; no shared sessions across people/devices and no backend authentication/authorization.
- Seed data includes demo rooms to exercise the homepage and room states. Use “Làm mới dữ liệu mẫu” to reset local demo data.
- The recovery page can only compare the code against the current browser's stored digest. It cannot recover an identity on a second device without the backend.
- Mock payment references and the “simulate” controls never call a bank or payment provider.
- Email verification is simulated; no email is sent.
- Browser notifications depend on browser permission and secure-context support.
- The dispute observer screen is a UI demo; the backend must enforce observer permissions.
- Refund initiator policy is unresolved, so no active refund request action is exposed.
- Final fee formula, exact linked bank account, provider custody/conditional settlement capability, record-retention schedule, and live-money legal model remain open.
