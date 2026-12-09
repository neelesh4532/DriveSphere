# DriveSphere

**Car rental, fleet management and intelligent mobility platform.**

Independent evolution of a second-year car rental mini-project. This repository is not part of ReelGenAI. The original college project was a team effort; this repository should credit the original contributors in its project history before publication.

## Status: v0.1 local development preview

This is a working first milestone, not a completed production system. Current features:

- Responsive customer-facing vehicle marketplace, with city, category, EV and date filters.
- Registration, sign-in and sign-out; customer, owner and administrator permissions.
- Server-calculated reservation prices in integer paise, with transactional protection against overlapping reservations and maintenance windows. Return dates are exclusive.
- Customer booking history and cancellation before pickup day.
- Owner vehicle listing, booking ledger, maintenance scheduling and aggregate booked value; admin read access across the fleet.
- Persistent SQLite database, demo data, API integration tests, Docker configuration and GitHub Actions workflow.

No actual payment is collected. Vehicle images are illustrative SVGs, sample prices are fictional, and booked value is not realized revenue. The intelligence engine, identity verification, live GPS, payments, payouts and advanced analytics are roadmap items.

## Run locally (Windows PowerShell)

Requirements: Node.js 22.13+ (the project uses `node:sqlite`), Git for version control. No npm package downloads are needed.

```powershell
$env:DEMO_MODE = '1'
npm start
```

Open http://localhost:3000. Sign in using the local demo buttons, or use `customer@example.test`, `owner@example.test` or `admin@example.test` with password `DemoPass123!`.

For macOS/Linux: `DEMO_MODE=1 npm start`.

For Docker: `docker compose up --build`, then open http://localhost:3000. Docker is optional; Compose binds to localhost. The Docker configuration has not been executed in the authoring environment.

Run tests with `npm test`. The API suite covers authentication, role enforcement, customer isolation, server-side pricing, overlapping and adjacent bookings, maintenance conflicts and invalid dates. Browser smoke testing was blocked by the authoring environment, so verify the UI locally before publishing.

Demo accounts are deliberately insecure for production. Do not publish a running deployment with these accounts or a demo database. Set DEMO_MODE=0 and create a fresh database for non-demo development; owner/admin provisioning, password resets, distributed rate limiting, audit logging and additional security hardening must be implemented before public use. `.env.example` documents variables; Node does not automatically read it. To use a local env file, copy it to `.env` and run `node --env-file=.env src/server.js`.

## Repository structure

```text
drivesphere/
  src/                 HTTP API, database schema, domain logic
  public/              Responsive browser interface
  test/                Automated API integration tests
  docs/                Architecture and product roadmap
  .github/workflows/   CI configuration
  Dockerfile
  compose.yaml
  package.json
```

## Development principles

- Modular monolith first. Separate business domains before adding services.
- The server is authoritative for permissions, availability and pricing.
- Use database constraints and transactions to enforce invariants.
- Keep demonstration behavior separate from production.
- Never add private keys, live credentials, real identity documents or customer data to GitHub.

See [product roadmap](docs/ROADMAP.md) and [architecture](docs/ARCHITECTURE.md).
