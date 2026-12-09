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

## v1.1 browser regression suite

`browser-tests/smoke.py` launches fresh in-memory app instances; it does not modify your local workspace database. The browser CI job exercises desktop customer/owner/admin transitions, the simulated rental payment and pickup/return, statement download, audit visibility, and a mobile public showcase. The script requires Python 3.10+ and Playwright; installation is optional for normal Node application startup.

```powershell
python -m pip install playwright==1.51.0
python -m playwright install chromium
python browser-tests/smoke.py
```

The authoring environment has managed Chromium restrictions and cannot validate this browser run. Syntax checks and API tests pass; the browser CI job must pass on GitHub before claiming browser verification. The suite uses fictional seeded accounts only, not real records.

## 2.0 validation

26 Node tests pass, including fitted synthetic-model holdout improvement, deterministic bounded forecasts, service estimates and read-only API restrictions. Browser CI adds seven-day forecast and service-plan checks; confirm these remotely before merging.
