# FE-4E.1 runtime ACL lab (2026-12-18)

This is a standalone educational access-control experiment using the existing
Nest DatabaseModule and DatabaseService provider with three independent
application contexts. It uses an entirely empty disposable database, creates
only unrelated synthetic notes/jobs/history tables, and runs no application
migrations or financial endpoints.

Linux PostgreSQL 18.7: PASS.
- Three authenticated connection pools retain separate identities even after
  restoring the original process environment.
- All three have no superuser, create role, create database, replication or
  bypass-RLS flags.
- Allowed synthetic column reads and updates succeed.
- Forbidden cross-role writes, private-column access, history removal,
  truncation and schema DDL fail with SQLSTATE 42501.
- Owner checks confirm exactly the intended changes and untouched history.
- Contexts are closed and lab schema/roles are removed.

Windows replay pending. No changes to application runtime providers or real
database privileges. The experiment demonstrates connection-level isolation
in an educational lab: it does not establish real application/worker write
roles, deployment authorization, or production financial safety.
Runtime ACL for actual operation remains OPEN.
