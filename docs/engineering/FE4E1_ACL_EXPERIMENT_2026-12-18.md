# FE-4E.1 — isolated ACL experiment (2026-12-18)

This checkpoint follows the successful proposal/response integration run on the
uncommitted patch based on `de84945`. It adds a test-only experiment, not runtime
database provisioning. No production code, ledger posting policies, payment
provider, or migration is changed. No real funds or banking details are used.

## Test coverage

- Fresh disposable PostgreSQL instance, migration 0019 required; migration 0010
  remains deferred.
- Three separate PostgreSQL logins with restricted column-level read access to
  different subsets of the existing schema. No application role or owner role
  is replaced.
- No superuser, create-role, create-database, replication, bypass-RLS or
  table ownership privileges.
- Positive read probes for intended views of room, intent, proposals and inbox
  metadata; negative probes for access to the other profiles' data.
- Negative probes for credential/person/bank payload reads, privilege escalation,
  direct confirmation, evidence deletion, proposal truncation, ledger updates,
  and assuming a peer role. Write probes are rolled back even on failure.
- Temporary role credentials randomly generated, never logged. The role objects
  and grants are removed when the experiment finishes. The integration runner
  destroys only the container it creates.

## Validation in isolated workspace

- API TypeScript typecheck: PASS.
- PostgreSQL 18 migrations 0001–0009 and 0011–0019: PASS.
- Synthetic Nest HTTP proposal/response and mock event integration: PASS.
- Security hardening and SQL construction audit: PASS (78 TypeScript files).
- Three read-only access profiles: PASS.
- FE-4D PostgreSQL, service integration and FE-4E.1 PostgreSQL/Nest HTTP
  regression suites: PASS.

Windows runner not executed in this workspace. The local replay is required
to validate the PowerShell/Docker wrapper. No claim is made that the frontend
production build or migration 0010 was run in this checkpoint.

## Still open

The read-only profiles intentionally cannot run the application. The current
application still uses its existing database configuration. In particular,
runtime separation of API and background workers, their permitted write paths,
actor/session binding, and independently managed production credentials are not
verified. This checkpoint is not evidence of a production-ready escrow system.
Do not deploy against real payment services or customer data.
