# Local development with MongoDB Atlas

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
