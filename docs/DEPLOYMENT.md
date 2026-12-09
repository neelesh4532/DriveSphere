# Deploy the public portfolio showcase

DriveSphere has two distinct modes. Use the right one for your audience.

| | Public showcase | Local full demo |
|---|---|---|
| Start command | `npm run start:showcase` | `DEMO_MODE=1 npm start` |
| Database | Fresh in-memory sample inventory | Local SQLite workspace |
| Visitor features | Browse, search, quotes, smart match | All customer, owner and admin workflows |
| Authentication or writes | Blocked on the server | Enabled for local testing |

**Never publish the shared demo admin account or a local workspace database.** The public showcase creates a separate database in memory, even if `DATABASE_PATH` points to an existing file; it refuses an injected workspace database. It exposes no login, admin or rental mutation routes. No API keys, real identity data or real money are required. This is a read-only portfolio preview, not a production booking service.

## Check the public preview locally

Stop the local demo, then run:

```powershell
npm run start:showcase
```

Open `http://localhost:3000` and `http://localhost:3000/api/health`. The health response should report `mode: showcase` and `storage: sqlite-memory`. Try filtering cars, comparing a quote and using Smart match. The sign-in button is hidden and reservation buttons are disabled. The full local demo is unchanged: stop this process and set `$env:DEMO_MODE = '1'` before `npm start`.

## Host the public preview

Choose a Node.js 22.13+ web service or container host supporting an always-running HTTP process and HTTPS. Do not use a static-only host for this backend. Confirm the host's pricing, build support and service limits before creating a paid resource. On the service, connect `neelesh4532/DriveSphere`, select `main` after the release is merged, use `npm run start:showcase` as the start command, and let the host supply `PORT`. Build command: `npm run check`. There are no runtime package dependencies; no persistent disk is required for the showcase. Health check path: `/api/health`. Do not upload a `.env` file, SQLite database or private credentials.

For a container host, use the existing Dockerfile and override the start command to `node src/showcase.js` (or set `SHOWCASE_MODE=1` on the existing entrypoint). Example for local Docker testing:

```sh
docker build -t drivesphere:1.1 .
docker run --rm -p 127.0.0.1:3000:3000 -e SHOWCASE_MODE=1 drivesphere:1.1
```

Do not enable real payments, identity verification or external telemetry for the public showcase. A public interactive multi-user workspace requires a separate authentication, tenant isolation, database, abuse prevention and security review. The showcase reduces that exposure but is not a substitute for general hosting security or resource limits.

## Verify before sharing the link

- HTTPS works; health endpoint reports `showcase` and `sqlite-memory`.
- Public catalogue and recommendations load on desktop and mobile.
- Attempts to call `POST /api/login` or `GET /api/admin` receive HTTP 403.
- No real personal records, tokens or persistent database are deployed.
- All GitHub Actions jobs (Node integration, container, browser) pass on the release branch.
- Add the verified service URL to the repository About field and README. Do not claim a live site before deployment succeeds.
