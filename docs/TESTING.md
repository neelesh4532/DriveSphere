# Verification checklist

Automated: `npm run check` and `npm test`. The test runner uses real HTTP requests and isolated in-memory databases. Test Node 22 and 24 as available. API tests cover the original v0.1 flows and added finance, approvals, pricing and telemetry. The authoring environment blocked Chromium's local navigation (`ERR_BLOCKED_BY_ADMINISTRATOR`); Docker was unavailable. Neither result is a passing browser/container test. Run these checks on the local machine before presenting:

- [ ] Open catalogue on a desktop and narrow mobile viewport; confirm all six demo vehicles appear and no console error is shown.
- [ ] Filter by dates/city, smart match by budget and seats; verify quotes and deposit displayed; test empty results.
- [ ] Customer sign-in, sign-out, register, reserve today-to-tomorrow, simulate payment, download statement.
- [ ] Owner sign-in, open reservation, check out and return with increasing odometer, inspect ledger/credit.
- [ ] Future reservation cancellation/refund and adjacent-day booking; try conflicting booking/maintenance.
- [ ] Submit new partner application; approve in admin; re-login new owner, list vehicle; approve in admin; check marketplace visibility.
- [ ] Schedule maintenance, record service, simulate GPS near/far from supported city; inspect audit log.
- [ ] Try owner-only routes as customer and verify forbidden responses; verify local DB and `.env` are ignored.
- [ ] `docker compose up --build` (optional, Docker Desktop running), open localhost; `docker compose down` (keeps data).
- [ ] Push the feature branch and check CI in GitHub Actions; review before merging.

No live payments, GPS, external model or production infrastructure are exercised.
