# FE-4E.1 privacy migration experiment (2026-12-18)

Test-only evidence from a fresh isolated PostgreSQL database. No production
migration, credentials, runtime role provisioning, or real financial data.

- 101 synthetic plaintext records, one pre-encrypted record.
- Premature finalization refused.
- Batched backfill processed 101 records; repeat processed zero.
- Wrong-key finalization refused, schema and migration history retained.
- Correct-key finalization verified all 102 records; repeated finalization skipped.
- Exact decrypt roundtrip, unchanged already-encrypted record, unchanged business
  fields and terms, plaintext columns absent and ciphertext columns NOT NULL.

Linux PostgreSQL 18.7: PASS. Windows replay pending.
This proves logical removal of columns for the synthetic case, not physical
erasure from backups, WAL or old disk pages. Real-data finalization is not tested.

Runtime ACL: OPEN. DatabaseService currently initializes one pool from
DATABASE_URL. Prior three-profile read-only experiment does not establish
runtime identity separation. Do not treat it as production approval.
