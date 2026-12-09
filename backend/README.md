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
```

`Date.now()` and `new Date()` are lint errors outside `src/core/clock`. Inject `Clock` instead.
