# FE-4C â€” Provider Webhook and Payment Reconciliation

**Status:** provider-neutral webhook inbox and reconciliation foundation implemented locally; no production provider is configured and no live-money operation is enabled.

## Delivered

- Public webhook receiver captures the exact raw request body for signature verification.
- Test-only HMAC adapter uses timestamp + event ID + raw body, timing-safe signature comparison, a five-minute replay window, bounded body size, and strict normalized payload validation.
- The test adapter is available only outside production when `NGUOITRUNGGIAN_ENABLE_TEST_WEBHOOKS=true` and a 32-byte-or-longer test secret is configured. Production adapter registry remains empty and fails closed with HTTP 503.
- Durable webhook inbox persists normalized fields and payload hash, not raw payload or signature.
- Unique provider/event ID constraint provides durable deduplication. Identical deliveries are acknowledged as duplicates; reusing an event ID with a different payload is rejected.
- Reconciliation claims due inbox rows with row locks and `SKIP LOCKED`, uses processing leases, bounded retries, exponential backoff, and a manual-review terminal queue.
- Provider status is queried outside database transactions. Exact provider reference, amount, and currency must reconcile before state transition.
- `PENDING` can progress only to `DETECTED`; a later authoritative provider observation is required before `CONFIRMED`.
- Amount/reference/currency mismatches and invalid transitions are routed to manual review. No administrator decision endpoint is added.
- Provider failures can transition to `FAILED` only through the existing payment-intent transition policy.

## Verification

The retained PostgreSQL integration script is `apps/api/scripts/test-payment-webhook-integration.ts`. It is restricted to the disposable loopback database `escrow_platform_payment_test_20261212`.

It covers invalid signatures, stale timestamps, unconfigured providers, valid receipt, duplicate delivery, event-ID payload conflict, concurrent duplicate delivery, provider-pending retry, callback amount mismatch, provider lookup mismatch, provider failure, DETECTED then CONFIRMED transitions, ordered events, and absence of raw payload/signature storage.

## Security review hardening

- Production binds the payment-provider token to an unconfigured provider that returns HTTP 503. The mock provider requires both a `development`/`test` environment and the explicit `NGUOITRUNGGIAN_ENABLE_MOCK_PAYMENT_PROVIDER=true` opt-in.
- The mock HMAC webhook adapter and test observation mutator are enabled only when `NODE_ENV=test` and the test feature flag is enabled.
- Reconciliation claims carry a per-claim UUID fencing token. Stale workers cannot retry, quarantine, or apply observations after their claim expires or is replaced.
- The final confirmation interval is enforced against the payment intent's `detectedAt` and the timestamp of the second authoritative lookup, so a distinct webhook event cannot bypass the interval.
- Migration `0012_payment_inbox_claim_token.sql` adds the claim token column without rewriting existing inbox rows.

## Explicit boundaries

- The HMAC adapter is a local test protocol, not a payOS or bank webhook implementation.
- Provider-specific signature/canonicalization and authoritative API lookup must be implemented against the selected provider's official specification.
- No bank transfer is observed by the mock provider. The test-only method for setting mock observations is gated by a non-production environment flag.
- Fee policy remains unapproved and the default Fee Quote provider continues to return HTTP 503.
- No real collection, custody, escrow hold, release, refund, payout, or settlement is enabled.