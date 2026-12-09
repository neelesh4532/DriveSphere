# Product roadmap

## Vision
A two-sided rental marketplace and fleet operating system, with measurable business analytics. Target demo market: India; sample cities in Delhi NCR. This is a proposed scope, not a claim of market validation or production readiness.

| Milestone | Scope | Exit criteria |
|---|---|---|
| v0.1 | Marketplace, account roles, reservations, maintenance, booked-value dashboard | Integration tests green; local UI walkthrough |
| v0.2 | TypeScript, React, PostgreSQL, migration and seed tooling, OpenAPI | Clean reproducible build and migration; booking concurrency tests on PostgreSQL; UI regression tests |
| v0.3 | Owner onboarding, vehicle verification, listing approval, pickup/return workflow, damage reports | Complete test-mode rental from request through return; audit history |
| v0.4 | Payment gateway sandbox, signed/idempotent webhooks, deposits, refunds, owner ledger | Replay and duplicate webhook tests; reconciliation; no production funds |
| v0.5 | Recommendations, dynamic pricing and explainable fleet analytics | Compare rule-based baseline vs learned model on synthetic data; pricing caps; model evaluation |
| v0.6 | Maintenance forecasting, simulated GPS events and geofence alerts, EV emissions estimates | Label simulation; measure error rates; consent and retention controls before real telemetry |
| v1.0 | Deployment, observability, backup and restore, accessibility, security and load testing | CI gates; recovery drill; monitored demo; production readiness review |

## Design requirements

- Customer: browse, compare, quote, reserve, manage trip, report damage, view invoices.
- Owner: onboarding and approval, list vehicles, availability calendar, maintenance, payouts and utilization.
- Operator: manage inventory, pickup/return, damage records, service scheduling and disputes.
- Administrator: approval queues, permissions, transactions, audit and platform analytics.
- AI: explainable ranking (budget, group size, distance, preferences and availability), bounded pricing, assistant restricted to public vehicle data or authorized account data. Use real evaluation before claiming AI performance.

## Proposed portfolio differentiators
- Conflict-safe reservation engine with auditable state transitions.
- Financial analytics: booked vs collected value, vehicle utilization, revenue per available day and contribution margin.
- Explainable recommendations with baseline comparison; bounded pricing with transparent user-facing quotes.
- Fleet health and geofence demonstration using simulated data until authorized telemetry is available.

## GitHub workflow
Create a new empty repository `DriveSphere` under `neelesh4532`, not in ReelGenAI. Use feature branches and PRs. Open issues for roadmap milestones, add screenshots once verified locally, and document each release. Do not publish the original academic PDF with student IDs or copy teammate code without permission. Confirm license and attribution before public release.
