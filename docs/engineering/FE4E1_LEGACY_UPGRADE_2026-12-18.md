# FE-4E.1 — synthetic legacy upgrade verification (2026-12-18)

Scope: isolated test only. This checkpoint does not change migration SQL, runtime
services, production credentials, or introduce real money operations.

## Verification
- Start a fresh disposable local PostgreSQL database.
- Apply migrations through 0018; keep 0019 deferred temporarily.
- Create one synthetic historical empty PENDING resolution using existing fixture.
- Run the actual migration runner with the explicit 0019 confirmation.
- Compare complete stored JSON values before/after, check zero new proposals,
  check the legacy guard is enabled and a legacy update is rejected.
- Check the read-only legacy review response for both synthetic participants.
- Run the existing integration and read-only ACL checks afterward.

Linux isolated PostgreSQL 18.7: legacy upgrade, resolution HTTP regression and
read-only ACL experiment passed. Windows replay is required for this checkpoint.

## Open boundaries
This covers one empty historical aggregate, not every historical choice/event
chain. Migration 0010 is deferred. Runtime ACL remains OPEN; the successful
read-only ACL experiment is not production authorization verification.
No live payment, refund, settlement, or production database is tested.
