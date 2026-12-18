# FE-4E.1 integration checkpoint

Base is the uncommitted FE-4E.1 proposal patch on de84945. This checkpoint adds tests only. Application runtime and migration 0019 are unchanged.

## Observed results

PostgreSQL 18.7, isolated local Linux cluster, 127.0.0.1:55433, disposable escrow_platform_test_fe4e. Fresh migration 0001–0009 and 0011–0019 passed. Migration 0010 remains deferred. No existing DB was touched.

- Full Nest AppModule HTTP flow: PASS. Synthetic identity cookies, Seller creates, Buyer claims, outsider rejected, proposal before payment rejected, mock payment request, invalid webhook HMAC rejected, duplicate signed webhook deduplicated, two-step reconciliation, pre-confirmation proposal denied, completion declined, refund proposed and accepted, stale/self response rejected, replay stable, audit history verified, ledger journal count unchanged.
- Security static audit, ledger SQL invariants, ledger service test, resolution HTTP/PostgreSQL regression: PASS.
- Effective DB permission audit: OPEN. The disposable test account owns the tables and has superuser permissions. This is evidence of the broad test credential, not a production audit result or a grant policy.

The full flow uses generated synthetic keys and a process-only test fee provider and bank catalogue. External fetches other than the local HTTP server are blocked in that test. The default application fee provider remains unconfigured and no real payment or transfer is exercised.

## Reproduce on Windows

Run the standalone Run-FE4E1-Integration.ps1 on the already patched working tree. It adds the two new test scripts and this document, runs API/web typecheck, creates a fresh uniquely named disposable Docker postgres:18 container on 127.0.0.1:55433, uses random synthetic credentials, verifies DB name and container IP/port, applies migrations, runs the full flow and regression tests, reports DB privileges, and stops only the container created by this run. Requires locally installed Docker and the postgres:18 image. If port 55433 is already occupied, the runner stops without modifying the existing container. No existing Docker volumes are mounted or removed. Test fixture records are discarded with this new container.

The runner does not update .env, commit, push, or migrate an existing database. Web production build is separate due to the previous telemetry approval rejection. Windows execution is still to be verified from the user's output.

## Remaining boundary

The ACL audit is a diagnostic. A shared application credential still has no process-specific privilege separation. An arbitrary SQL writer with a valid participant identifier may impersonate the actor despite row integrity triggers. Worker/API permission separation and trusted evidence provenance need a dedicated design and tests before production. This checkpoint does not enable an actual refund, payout, ledger posting in the application, or admin execution. FE-4E.2 is unchanged.
