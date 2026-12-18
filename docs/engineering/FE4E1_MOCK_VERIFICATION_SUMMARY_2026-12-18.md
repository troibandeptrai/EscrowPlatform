# FE-4E.1 — mock verification summary (2026-12-18)

Branch: `feat/fe4e1-refund-request`.

## Scope and result

**Mock / synthetic checkpoint: PASS. Production authorization: OPEN.**
This summary consolidates the Windows console results reported on 2026-12-18
and the corresponding Linux disposable PostgreSQL tests. It supersedes the
"Windows replay pending" statements in the experiment notes below.

No real funds, bank transfers, production credentials, or production database
were used. This checkpoint adds tests and documentation, not live payment or
refund execution.

## Evidence

| Verification | Outcome |
| --- | --- |
| Earlier FE-4E.1 mock closeout, frontend build and structure | PASS |
| Legacy upgrade from 0018 to 0019 | PASS, Linux and Windows |
| Existing synthetic pending record, no new proposal, legacy read-only views | PASS |
| Regression: synthetic HTTP flow, ledger, immutable evidence, PostgreSQL and Nest resolution tests | PASS on Windows |
| 0010 privacy migration experiment | PASS, Linux and Windows |
| 101 synthetic legacy rows and one pre-encrypted row, exact roundtrip | PASS |
| Premature finalization and wrong-key rejection, repeat execution | PASS |
| Plaintext columns removed and unrelated business data preserved in fresh lab | PASS |
| Independent read-only ACL profiles | PASS |
| Three authenticated Nest DatabaseService pools on unrelated lab tables | PASS, Linux and Windows |
| Restricted synthetic reads/writes, cross-role denials, DDL denial, untouched history | PASS |
| SQL construction audit (80 source and script files, latest Linux audit) | PASS |

## Limitations and open items

- Legacy upgrade coverage includes one historical empty pending resolution,
  not every possible historical event chain.
- Migration 0010 is verified only on fresh synthetic data. No claim of
  production finalization or physical erasure from backups, WAL or disk.
- Actual application/worker runtime ACL is OPEN. The application uses a
  shared DatabaseService pool configuration. The lab uses independent
  contexts and unrelated synthetic notes/jobs/history tables; it is not
  real runtime role provisioning or production financial authorization.
- Production approval and operation with real money are outside this checkpoint.

## Files in this checkpoint

- `apps/api/scripts/test-resolution-postgres.ts`
- `apps/api/scripts/test-fe4e1-privacy-migration.ts`
- `apps/api/scripts/test-fe4e1-runtime-acl-lab.ts`
- `docs/engineering/FE4E1_LEGACY_UPGRADE_2026-12-18.md`
- `docs/engineering/FE4E1_PRIVACY_MIGRATION_TEST_2026-12-18.md`
- `docs/engineering/FE4E1_RUNTIME_ACL_LAB_2026-12-18.md`
- This summary.
