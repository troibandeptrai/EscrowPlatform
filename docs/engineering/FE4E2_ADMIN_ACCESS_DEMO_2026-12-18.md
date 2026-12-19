# FE-4E.2 — admin access UI exercise (2026-12-18)

This updates the already-isolated static demo page at /admin-demo/index.html.
It introduces an entry screen for sample role, registered-device and network
checks followed by a simulated 2FA decision, before revealing the demo dashboard.

It deliberately does not use any actual browser fingerprint, IP address,
authentication factor, account, session, cookies, local storage or backend.
There is no ADMIN privilege grant, secret, real authentication or access-control
boundary. All scenarios and dashboard data are public, synthetic fixtures.
The demonstration is not a replacement for server-side authorization.
No production identity/finance runtime and no database changes.

## Test evidence

Browser at 1280px and 390px: PASS on Linux. The existing dashboard tests were
extended to cover denied role/device/network scenarios, challenge invalidation,
three wrong simulated confirmations, allowed demo entry, exit and reload.
It tests dashboard visibility only, not security against someone changing the
public client code. Requests outside static fixture assets are blocked in the
browser test; no local/session storage entries are written.

Run the built web application locally and open /admin-demo/index.html directly;
the independent Python preview server on 8787 is not needed. The route remains
a public noindex simulation and never grants real administrative access.
Windows replay pending. Actual Admin identification and authorization, including
true second-factor validation, remain outside this mock implementation.
