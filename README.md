# DriveSphere — Portfolio Edition 2.0

**Car rental marketplace, fleet operations and intelligent mobility platform.**

Independent evolution of a second-year team mini-project. DriveSphere is a separate repository; it does not modify or depend on ReelGenAI. Credit the original team members by name once their attribution and permissions are confirmed. No original academic PDF or personal records are included.

## Public showcase

Run `npm run start:showcase` for an isolated, read-only sample marketplace. It supports vehicle search, date-based quotes and smart matching but blocks login, private reads and all data mutations on the server. The full local demo remains available with `DEMO_MODE=1 npm start` (PowerShell: set `$env:DEMO_MODE = '1'` first). See [deployment instructions](docs/DEPLOYMENT.md). Public showcase: https://drivesphere-4nwf.onrender.com (deployment status must be verified after each release).

## What works

- Responsive customer marketplace with date, city, vehicle-type and EV filters; transparent server-generated rental quotes and refundable deposits.
- Cookie-based authentication, salted scrypt password hashing, customer/owner/admin role checks, isolated booking and fleet records.
- Transactional date-based reservation and maintenance conflict prevention, adjacent bookings, authoritative integer-paise prices and stale-quote protection.
- Partner applications and admin approval of owner accounts and vehicle listings.
- Rental operations: confirmed reservation → simulated payment → pickup with odometer → return with mileage/damage notes → simulated deposit refund and owner credit. Cancellation before pickup refunds all simulated charges.
- Idempotent append-only sandbox ledger, downloadable reservation statements and 85% owner-credit example (15% platform commission assumption). No real transactions.
- Explainable rule-based recommendation ranking by passenger capacity, price, preference and estimated tailpipe emissions; bounded demand-based pricing (1×, 1.15×, 1.30×), using actual reservation windows. Not a trained AI model.
- Fleet dashboard: booked value, simulated collected amounts, owner credits, 30-day booking utilization, maintenance windows, service thresholds and simulated geofence events.
- Admin dashboard: account/listing reviews, audit activity, role counts. OpenAPI contract at `/openapi.json`.
- SQLite migration from v0.1, API integration tests, Dockerfile, Docker Compose and GitHub Actions configuration.

## Run locally (Windows PowerShell)

Requires Node.js 22.13 or newer. Node 22's built-in SQLite emits an experimental warning; no packages or API keys are required.

```powershell
$env:DEMO_MODE = '1'
npm start
```

Open <http://localhost:3000>. Select the role buttons in the sign-in dialog. Demo users:

| Role | Email | Password |
|---|---|---|
| Customer | customer@example.test | DemoPass123! |
| Owner | owner@example.test | DemoPass123! |
| Admin | admin@example.test | DemoPass123! |

On macOS/Linux: `DEMO_MODE=1 npm start`. Optional: `docker compose up --build` (binds to localhost). To use `.env`, copy `.env.example` to `.env` and run `node --env-file=.env src/server.js`. To use a separate fresh demo database set `DATABASE_PATH` before startup. Back up old DB before updating; stop the server first. Existing v0.1 data are preserved by additive migration; old bookings have no simulated payment history and remain unpaid unless paid in the new release.

## Demonstrate a complete rental

1. Customer: select pickup **today**, return tomorrow. Reserve a car and simulate payment. A future booking can instead demonstrate cancellation/refund.
2. Owner: open Reservations, check out the paid reservation during its date window, enter the current odometer, check in with a larger mileage and optional damage note.
3. Owner: open Fleet to review the credit, utilization, service threshold, maintenance windows and GPS simulation. Enter fictional coordinates around Noida/Delhi/Gurugram (or farther away to trigger a geofence alert).
4. Customer: register a new example account with no active rentals, submit a partner application. Admin: approve it. Sign in again as the approved owner; add a listing. Admin: approve listing. It now appears in the marketplace.
5. Customer: expand Smart match and enter sample preferences; compare ranked vehicles and transparent pricing. The system estimates tailpipe emissions, not lifecycle emissions.

## Verification

```powershell
npm run check
npm test
```

The automated Node integration tests exercise real HTTP requests and an isolated in-memory SQLite database. Original and expanded workflow tests cover role restrictions, concurrent reservation conflicts, maintenance, pricing, payment idempotency, refunds, pickup/return, listing approval, audit and telemetry. See [test checklist](docs/TESTING.md) for browser validation. The v1.1 API suite covers public-mode isolation as well. A separate Playwright browser smoke suite now runs in GitHub Actions; see [browser verification](docs/TESTING.md). Its new remote results have not yet been verified. Docker was previously verified by v1.0 GitHub Actions; confirm the new release jobs after pushing.

## Technical choices and limits

Native Node HTTP, modular ES modules, native SQLite and browser JavaScript deliver a reproducible dependency-free portfolio demo. The registry was unreachable during implementation, so the proposed React/TypeScript/Express/PostgreSQL/Prisma rewrite is **not** included. This is a single-instance demo, not a production platform. No live payment gateway, KYC, GPS hardware, trained prediction model, public hosting, customer identity verification, password recovery, real tax invoices or production-grade audit/monitoring infrastructure. A returned reservation retains its original booked time window. An overdue pickup blocks the next handover, but planned availability cannot guarantee an overdue car is physically present. Damage notes do not deduct money. The exclusive owner role cannot also create customer reservations. Demo accounts and simulated data must never be used for a public production service.

See [architecture](docs/ARCHITECTURE.md), [roadmap](docs/ROADMAP.md) and [API contract](public/openapi.json). Keep `.env`, database files, real identity documents, customer records and API keys out of Git.

## v1.3 — TypeScript migration foundation

Marketplace sorting, shortlist selection, currency formatting and comparison rows now live in `frontend/catalogue.ts`. Strict TypeScript 5.8.3 compiles this module to the committed `public/catalogue.js`. The server explicitly serves that asset. To regenerate it without adding runtime dependencies, run `npm exec --yes --package=typescript@5.8.3 -- tsc -p tsconfig.json`. CI checks that the generated file matches the source. The existing deployment command and database remain unchanged. React, Express and PostgreSQL are not part of this incremental release.

## Final portfolio release scope (2.0)

This consolidated edition retains the Node HTTP / SQLite / browser JavaScript architecture with a strict TypeScript catalogue module. It adds an Intelligence Lab: a deterministic linear regression trained on 3,600 synthetic samples and evaluated on 780 chronological holdout samples (MAE 3.18 versus constant-mean baseline 10.50 index points), and an odometer-based service planning calculator. These are illustrative results, not evidence of real-world forecasting accuracy. No AI API, live payment gateway, real GPS device or paid hosting is required. The recommendation engine remains rule-based.

Validation at packaging: 26 Node tests passed, syntax checks passed, and strict TypeScript compilation passed. New browser scenarios are configured for remote CI, not locally verified. React, Express, PostgreSQL, Prisma, Tailwind, a generative assistant, genuine failure prediction and real payment integration are not implemented. Do not advertise them as implemented. This is a portfolio demo, not a production service.
