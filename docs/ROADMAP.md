# Roadmap

## Portfolio release 1.0

- [x] Independent project foundation, reservation transactions, maintenance blocks
- [x] Full sandbox rental workflow, partner and listing approval, owner/admin workspaces
- [x] Simulated payments, deposits, refunds, earnings and statements
- [x] Explainable recommendation ranking, bounded price adjustments and fleet metrics
- [x] Service threshold and geofence simulation, illustrative EV/tailpipe estimates
- [x] OpenAPI specification, tests, container and CI configuration
- [ ] Verify all browser workflows and Docker locally; verify CI after Git push

## Future production milestones (not included)

1. React and TypeScript frontend, Express/TypeScript API, PostgreSQL and Prisma or equivalent maintained migrations, PostgreSQL concurrency tests.
2. Account verification, multi-role accounts, vehicle verification and real business identity onboarding.
3. Test-mode third-party payments, signed idempotent webhooks, refund policies, reconciled accounts and payout controls.
4. Demand forecast and maintenance model using sufficiently representative authorized data and held-out evaluation; optional LLM assistant with authorization boundaries.
5. GPS devices with consent, retention and operational alert policies; damage/insurance workflow.
6. Cloud deployment, load testing, accessibility testing, alerting, recovery and security review.

This repository is independent from ReelGenAI. Preserve meaningful commit history; use PRs and review gates. Do not imply the simulated or rule-based modules are real integrations or learned models.

## v1.1 — public showcase and browser verification

Implemented read-only, in-memory public showcase, dedicated isolation API tests and Playwright CI smoke suite. The public website is not deployed yet. Browser execution must be confirmed remotely; full interactive workflows remain local. Future scalable architecture and genuine learned AI remain separate milestones.

## Consolidated portfolio scope

Version 2.0 closes the currently deliverable zero-cost portfolio scope. Deferred work: React/Express/PostgreSQL/Prisma migration, real-market data, generative AI and external payment/telemetry integration. These require dependency access, appropriate datasets, credentials and separate validation.
