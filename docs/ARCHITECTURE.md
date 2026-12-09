# Architecture — portfolio edition 1.0

```mermaid
flowchart TD
  UI[Browser workspaces] --> HTTP[Native Node HTTP API]
  HTTP --> AUTH[Session and role enforcement]
  HTTP --> CAT[Catalogue and recommendation ranking]
  HTTP --> OPS[Reservation and rental state machine]
  HTTP --> ADM[Partner and listing approvals]
  HTTP --> FLEET[Service, analytics, telemetry simulation]
  OPS --> FIN[Simulated financial ledger]
  AUTH --> DB[(SQLite with WAL)]
  CAT --> DB
  OPS --> DB
  ADM --> DB
  FLEET --> DB
  FIN --> DB
```

The server is authoritative. The UI sends dates, IDs, preferences and odometer readings; the API revalidates roles and all monetary amounts. SQLite writes involving bookings, maintenance, finance and review transitions use `BEGIN IMMEDIATE` transactions. Intervals are inclusive at pickup and exclusive at return. An overlap exists when existing start < requested end AND existing end > requested start. All active bookings and maintenance are checked in a single transaction. Money is integer paise. The database has foreign keys, indexes and unique per-booking ledger event kinds to avoid duplicate simulated payments.

## Domain schema

```mermaid
erDiagram
 USERS ||--o{ SESSIONS : authenticates
 USERS ||--o{ VEHICLES : owns
 USERS ||--o{ BOOKINGS : reserves
 USERS ||--o| OWNER_REQUESTS : applies
 VEHICLES ||--o{ BOOKINGS : receives
 VEHICLES ||--|| VEHICLE_PROFILES : has
 VEHICLES ||--o{ MAINTENANCE : blocks
 VEHICLES ||--o{ TELEMETRY : records
 BOOKINGS ||--|| RENTAL_STATE : progresses
 BOOKINGS ||--o{ PAYMENT_LEDGER : accounts
 USERS ||--o{ AUDIT_LOG : acts
```

Rental state is stored separately from the original booking status to migrate without deleting data. State changes are reserved → picked_up → returned or reserved → cancelled. Payment is simulated, with one rental/deposit charge and corresponding refunds plus a single owner credit. Payment state is derived from ledger entries. A 20% deposit and 85% owner credit are configurable business assumptions in code, not industry standards. Cancelled reservations release the booking window; returned bookings retain the original window to reflect reserved utilization. Pickup requires payment and an in-window date, and refuses a car still checked out. Only fleet staff may record handover.

Recommendation ranking is a deterministic preference-scoring heuristic, not machine learning. Dynamic pricing uses the proportion of the next 30-day window already reserved: below 40% 1x, 40–69% 1.15x, 70%+ 1.30x. The quote is recalculated inside the reservation transaction. Tailpipe CO2 uses illustrative powertrain factors (EV zero at tailpipe, hybrid .12, petrol .17, diesel .16 kg/km); actual vehicles vary. Geofence events are fictional coordinates evaluated with Haversine distance from a demo city center (20 km radius). Maintenance reminders use mileage thresholds, not predictive failure models.

## Operational limitations

Native SQLite suits the local single-process demo, not a horizontally scaled production deployment. Before any real customer use, migrate to PostgreSQL with transactional exclusion constraints, add a maintained web framework, secure account recovery, multi-role authorization, explicit CSRF protection, KYC with legal/privacy review, signed payment webhooks and reconciliation, telemetry consent and retention, backup/restore drills, structured monitoring, stronger auditing, distributed rate limits, accessibility and load testing. Do not enable demo users in a public deployment. API specification: `/openapi.json`.

## v1.1 public showcase isolation

`src/showcase.js` starts the same HTTP server with explicit showcase mode. Its database is always newly seeded in memory and cannot be injected from the workspace. Static assets are served normally; only public GET metadata, catalogue, recommendations and vehicle quote routes are allowed. Authentication, private reads and all state mutations fail closed with HTTP 403. The frontend indicates read-only mode and removes the sign-in control. This preview needs neither secrets nor a persistent disk. It is intentionally not a public multi-user booking environment.

## Intelligence Lab (2.0)

`src/intelligence.js` trains a small linear regression using gradient descent on fictional demand indexes. Features: intercept, weekend, seasonal sine, city and category indicators. The first 300 days of the synthetic year form the training split, and the last 65 the holdout. A constant training-mean baseline provides a comparison. Both endpoints are read-only and may be exposed in showcase mode; inputs are validated and outputs contain no account or rental records. Service planning divides distance to next service threshold by assumed daily mileage; it does not predict breakdowns.
