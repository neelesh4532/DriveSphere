# Architecture

## v0.1

```mermaid
flowchart TD
  Browser[Responsive browser UI] --> API[Node HTTP API]
  API --> Auth[Sessions and role checks]
  API --> Catalog[Vehicle catalogue]
  API --> Reservation[Booking and maintenance domain]
  API --> Fleet[Fleet metrics]
  Auth --> DB[(SQLite)]
  Catalog --> DB
  Reservation --> DB
  Fleet --> DB
```

The current stack uses native Node HTTP, native SQLite and browser JavaScript because third-party dependency installation was unavailable in the authoring environment. SQLite is appropriate for this single-instance preview; `node:sqlite` remains experimental in Node 22. For a scalable release, migrate to PostgreSQL with transaction-safe exclusion constraints or equivalent locking, React/TypeScript UI and a maintained server framework. Do not pretend the current version is a distributed production system.

## Data model

- Users: role and salted scrypt password hash.
- Sessions: hashed random token, user reference, expiration; HttpOnly and SameSite cookies.
- Vehicles: owner reference, location, type, fuel/powertrain, seats and daily price (integer paise).
- Bookings: customer and vehicle references, inclusive pickup/exclusive return, price snapshot, status.
- Maintenance: vehicle reference, date window, reason.

Availability invariant: an active booking or maintenance interval overlaps a requested interval if existing start < requested end AND existing end > requested start. Both booking and maintenance writers enforce this inside a BEGIN IMMEDIATE SQLite transaction. The UI provides an estimate; the server computes the price.

## API

| Method | Route | Access |
|---|---|---|
| GET | /api/health, /api/config, /api/me | Public |
| POST | /api/register, /api/login, /api/logout | Public / session |
| GET | /api/vehicles | Public |
| POST | /api/bookings | Customer |
| GET | /api/bookings | Authenticated, scoped |
| POST | /api/bookings/:id/cancel | Customer owner of booking / admin |
| GET | /api/fleet | Owner / admin |
| POST | /api/fleet | Owner |
| GET/POST | /api/fleet/:id/maintenance | Vehicle owner / admin |

## Known limitations
Single-process demo, day-level reservations only, no real payment, no owner/admin provisioning outside seed data, no password reset, no external vehicle telemetry, no AI implementation, no production audit or observability infrastructure. The in-memory rate limiter is local to a single process. Before deployment add persistent rate limiting, account verification, secure HTTPS configuration, CSRF and threat-model review, privacy controls, backups, structured audit logs, full browser accessibility testing and database migration tests.
