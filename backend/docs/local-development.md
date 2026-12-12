# Local development with MongoDB Atlas

## Windows PowerShell

When an npm script takes `--flags`, quote the npm separator as `'--'` so PowerShell
passes it through: `npm run <script> '--' --flag value`. Alternatively, run the
command through `cmd /c "npm run <script> -- --flag value"`.

## What runs where

Local `start:api`, `start:jobs`, `migrate:*` and the diagnostic demo use MongoDB Atlas. `npm test`, `npm run test:e2e`, `npm run test:cov` and CI use the in-memory replica set and need no Atlas connection.

## One-time Atlas setup

Each developer or the project administrator completes this setup.

- Create an Atlas project named `yoga-local`, separate from the dev, staging and production projects.
- Create one free M0 cluster on AWS in Mumbai (`ap-south-1`).
- Use one database per developer, named `yoga_local_<name>`.
- Create one database user per developer with the built-in `readWrite` role on that developer's database only. Do not use `atlasAdmin` or an any-database role.
- Add only the developer's own IP address to Network Access. Never add `0.0.0.0/0`.
- M0 is a replica set, so transactions work. It is shared, small and has no backups. Use it for local development only.

## Configure

Copy `.env.example` to `.env`. Set `MONGODB_URI` to the developer's `mongodb+srv://` URI and `MONGODB_DB` to the developer's database. `.env` is git-ignored. Never commit it or paste the URI anywhere.

## Run

From `backend/`, run:

```text
npm ci
npm run migrate:up
npm run migrate:status
npm run start:api
curl.exe -s http://localhost:3000/v1/health/ready
npm run start:jobs
npm run jobs:enqueue-diagnostic
npm run jobs:enqueue-diagnostic
```

The jobs process logs `diagnostic job ran` once after the two diagnostic enqueue commands.

## Data rules

Use disposable test data only. Never copy production or staging data, and never use real student phone numbers, emails or names.

## Not covered yet

Object storage for local runs is needed from Task 19. It remains an open decision before Phase 2.

## Troubleshooting

- If the IP is not on the access list, the connection times out.
- If the database user has the wrong role, the operation is not authorized.
- If the network changes, update the IP access entry.

## Staff sign-in (Task 9)

Use a Firebase dev project and keep `FIREBASE_WEB_API_KEY` and `DEV_STAFF_PASSWORD` in the shell only. The bootstrap email must be a real inbox the owner controls because password-reset and verification links are sent there. The API port is the value of `PORT`.

```powershell
npm run migrate:up
npm run staff:bootstrap '--' --phone +91XXXXXXXXXX --email owner@example.test --name "Owner"
npm run dev:staff-token '--' --email owner@example.test --send-reset
$env:DEV_STAFF_PASSWORD = 'a-local-password-that-is-never-committed'
$token = npm run dev:staff-token '--' --email owner@example.test
$jar = Join-Path $env:TEMP 'yoga-staff-cookies.txt'
Invoke-WebRequest -Method Post -Uri "http://localhost:$env:PORT/v1/admin/auth/sessions" -ContentType 'application/json' -Body (@{ idToken = $token } | ConvertTo-Json) -SessionVariable session
Invoke-WebRequest -Uri "http://localhost:$env:PORT/v1/admin/me" -WebSession $session
Invoke-WebRequest -Method Delete -Uri "http://localhost:$env:PORT/v1/admin/auth/sessions/current" -WebSession $session
$env:DEV_STAFF_PASSWORD = 'a-local-password-that-is-never-committed'
Remove-Item Env:DEV_STAFF_PASSWORD
```

The delete request must include the `X-CSRF-Token` returned by sign-in or `/v1/admin/me`; without it the API returns `CSRF_INVALID`. Sign in from two terminals, sign out one session, and confirm the other remains valid (FR-111). Password guessing is handled and rate-limited by Firebase; this API only applies its fixed-window request limiter.
