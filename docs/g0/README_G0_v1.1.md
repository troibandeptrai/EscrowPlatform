# Escrow Platform — G0 v1.1 package

This folder contains the consolidated product and architecture baseline after the latest user decisions.

Files:
- `Product_Specification_v1.0.md` — user-facing product scope and business rules.
- `Architecture_Contract_G0_v1.1.md` — system boundaries, roles, security, modules, data model baseline, and roadmap.
- `G1_UIUX_Blueprint_v1.0.md` — sitemap, page behavior, desktop/mobile UX, chat timeline, and G1 acceptance criteria.
- `G0_v1.1_Decision_Log.md` — approved decisions and explicitly unresolved items.

The previous `G1_Foundation_Runbook.md` and `G1_Preflight.ps1` are not the next execution step. The plan has changed to UX-first. G1 is now design and prototype; foundation/runtime setup moves later, after product and UI decisions are approved.

Important: all financial flows remain mock/sandbox only. The documents do not establish that payOS supports escrow custody or conditional release, and they do not authorize accepting real funds.


## Decision update (2026-12-07)

The delivery-extension scope has been finalized: only the delivery period is extendable in MVP. The inspection period is not extendable. Repeated extensions require approval from both participants, cannot shorten the existing delivery deadline, and do not modify the inspection duration. This decision is reflected in the Product Specification, Architecture Contract, Decision Log, and UI/UX Blueprint.
