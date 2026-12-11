# Yoga With Renu Tayal backend

NestJS + TypeScript backend shared by the Flutter student app and the admin web panel. All backend documentation is indexed in [docs/README.md](docs/README.md). Architecture: [docs/backend-architecture.md](docs/backend-architecture.md). Engineering rules: [AGENTS.md](../AGENTS.md).

## Processes

| Entry point        | Purpose                                 | Start (dev)          |
| ------------------ | --------------------------------------- | -------------------- |
| `src/main.api.ts`  | REST API under `/v1`                    | `npm run start:api`  |
| `src/main.jobs.ts` | Background job runner and IST scheduler | `npm run start:jobs` |

## Layout

```
src/core      config, clock, database, logging, errors
src/platform  adapters for Firebase, S3, CloudFront, EC2, Paytm (faked in tests)
src/jobs      durable job queue, runner and scheduler
src/modules   feature modules
test/         API (e2e) tests and shared test support
```

## Checks

```
npm run lint
npm run typecheck
npm test          # unit tests (*.spec.ts)
npm run test:e2e  # API tests (*.e2e-spec.ts)
npm run test:cov  # combined unit and API coverage with the 80% gate
```

`Date.now()` and `new Date()` are lint errors outside `src/core/clock`. Inject `Clock` instead.

## Local development

Local API, jobs and migration commands use MongoDB Atlas. Automated tests use the in-memory replica set and need no Atlas setup. See [docs/local-development.md](docs/local-development.md) for setup and commands.

## OpenAPI

Run `npm run openapi:export` from `backend/` after changing a route or DTO. It writes the [OpenAPI contract](../docs/api/openapi.json) without a MongoDB connection. CI regenerates the file and checks for drift.

## Docker

Build the image from `backend/` with `docker build -t yoga-backend .`. Supply the required [environment variables](.env.example) at runtime using `--env-file` or `-e`. Add `-p 3000:3000` to publish the API port.

| Process       | Command                                          |
| ------------- | ------------------------------------------------ |
| API (default) | `docker run yoga-backend`                        |
| Jobs          | `docker run yoga-backend dist/main.jobs.js`      |
| Migrations    | `docker run yoga-backend dist/cli/migrate.js up` |
