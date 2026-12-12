# Backend handoff: state as of Task 9

All backend sources are listed in [README.md](README.md). Read this file, then [implementation-plan.md](implementation-plan.md), then the brief for your task in [tasks/](tasks/). Also read `AGENTS.md` at the repository root in full. It is binding.

## Roles

- **Planner and reviewer:** writes one detailed brief per task in `backend/docs/tasks/`, then reviews the finished branch against that brief.
- **Implementation agent:** implements exactly one brief at a time. Don't start a task that has no brief. If a brief is unclear or conflicts with the code, stop and ask instead of guessing.

## What exists

Tasks 1–6a landed in `develop` through PR #5. Task 8 is on its own branch from that merge.

| Task                                            | Branch                      | Commits (oldest first)                                                                                                             |
| ----------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1. Scaffold                                     | `chore/backend-01-scaffold` | `63e9b1c` tooling, `70bae2a` tests (red), `0f9a8ba` implementation                                                                 |
| 2. Config, errors, logging, HTTP hardening      | `chore/backend-02-config`   | `12140a9` deps, `be49143` tests (red), `9dbfa94` implementation                                                                    |
| 3. Clock and IST calendar                       | `chore/backend-03-clock`    | `a0997c0` tests (red), `7819195` implementation                                                                                    |
| 4. MongoDB, transactions, migrations, readiness | `chore/backend-04-mongo`    | `5da4bd6` deps, `dde9bef` tests (red), `24af8a7` implementation                                                                    |
| 5. Job queue, runner, IST scheduler             | `chore/backend-05-jobs`     | `de99464` tests (red), `50971a0` implementation, `ae7f22c` follow-up tests (red), `e1c0909` follow-up fixes                        |
| 6. OpenAPI, Docker and CI                       | `chore/backend-06-ci`       | `144aaf1` tests (red), `999a9ee` OpenAPI export, `3496d89` Docker, `8b31256` coverage, `0c44d98` test dependency fix, `d4b93c7` CI |

Checks on `chore/backend-06-ci` pass with 118 unit tests and 21 API tests. Combined coverage is 95.03% statements, 80.48% branches, 96.06% functions and 97.6% lines. Lint, typecheck, format and the high-severity dependency audit pass locally.

### Stack (exact pinned versions in `package.json`)

- Node 22.13, npm, TypeScript 5.9.3 (strict, `noUncheckedIndexedAccess`), CommonJS output.
- NestJS 11.2 on Express. Don't move to Nest 12: `nestjs-zod` 5.6 supports Nest 10–11 only.
- zod 4.6, `nestjs-zod` 5.6 and `@nestjs/swagger` 11.4 for validation and OpenAPI export.
- `mongodb` 7.10, the official driver. There is no Mongoose and there must not be.
- `nestjs-pino` 4.6 with pino 10, plus helmet 8 and cookie-parser.
- Jest 30 with ts-jest, Supertest, and `mongodb-memory-server` 12, which runs MongoDB 8.0.40 as a single-node replica set to match the Atlas `yoga-local` cluster.
- `firebase-admin` 14.6.0 (pinned exactly), loaded lazily for Firebase ID-token verification and Firebase-user deletion in Task 16.
- ESLint 9 with typescript-eslint (type-checked rules) and Prettier 3.
- GitHub Actions and Docker with the `node:22.13.0-bookworm-slim` base image.

### Processes

| Entry point                     | Purpose                                                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.api.ts`               | REST API. `ApiModule` = Config, Clock, Logging, Mongo (`appName` `yoga-api`), HttpCore and Health.                                                                              |
| `src/main.jobs.ts`              | Job process with no HTTP listener. `JobsModule` = Config, Clock, Logging, Mongo (`yoga-jobs`), JobsCore and JobRunner. The runner starts on boot unless `JOBS_AUTOSTART=false`. |
| `src/cli/migrate.ts`            | `npm run migrate:up`, `migrate:down [steps]`, `migrate:status`. Built version: `node dist/cli/migrate.js`.                                                                      |
| `src/cli/enqueue-diagnostic.ts` | `npm run jobs:enqueue-diagnostic -- [key]`. Dev and test only.                                                                                                                  |

Both entry points call `loadLocalEnvFile()`, which reads `backend/.env` only if the file exists. Copy `.env.example` to create it.

### Modules and files

| Area           | Files                                               | What it gives you                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP setup     | `src/app/configure-api-app.ts`                      | Shared by `main.api.ts` and the e2e harness. Applies helmet, the admin-origin CORS allowlist (credentials on), a 256 KB JSON/urlencoded body limit, a body-parser error mapper, cookie-parser, URI versioning (default `v1`, so every controller route is `/v1/...`), `trust proxy` hops and shutdown hooks.                                                                                                                                                                                   |
| Config         | `src/core/config/*`                                 | `configSchema` (zod) and `loadConfig(env)`. Inject the result with `@Inject(APP_CONFIG)`; its type is `AppConfig`. A bad environment throws `ConfigValidationError`, which lists keys only and never values. Staging and prod require https `ADMIN_ORIGINS`, Firebase credentials and no emulator host. Keys include `FIREBASE_PROJECT_ID`, optional dev/test `FIREBASE_CREDENTIALS_JSON`, optional dev/test `FIREBASE_AUTH_EMULATOR_HOST` and `AUTH_FRESHNESS_SECONDS` (60–600, default 300). |
| Errors         | `src/core/errors/*`                                 | Throw `new AppError(code, message, status, details?)`. `GlobalExceptionFilter` and `toErrorResponse()` give every failure the shape `{ error: { code, message, details? } }`. zod failures become `VALIDATION_FAILED` with `details: [{path, code, message}]` and never include the input. Malformed JSON becomes `MALFORMED_REQUEST`, an oversized body `PAYLOAD_TOO_LARGE`, an unknown route `NOT_FOUND`. Any 5xx becomes `INTERNAL_ERROR` with internals hidden.                            |
| Validation     | `src/core/http/http-core.module.ts`                 | Global `ZodValidationPipe`, `ZodSerializerInterceptor` and the exception filter. DTOs use `class X extends createZodDto(schema)`. Responses use `@ZodResponse({ type: Dto })`.                                                                                                                                                                                                                                                                                                                 |
| Logging        | `src/core/logging/*`                                | pino JSON logs. `REDACT_PATHS` covers phone, email, OTP, tokens, cookies, chat `text`/`body`, Paytm checksum fields and signed cookies, up to three levels deep. The request serializer keeps only id, method, path (no query string) and the redacted auth/cookie headers. Request ids come from a safe inbound `X-Request-Id` or a new UUID, echoed in the response. Tests swap the output stream through the `LOG_DESTINATION` token.                                                       |
| Clock          | `src/core/clock/*`                                  | `Clock` is an abstract class and also the DI token. `SystemClock` is used in production. `FixedClock` (`set`, `advance`) is for tests. `IstCalendar` provides `parseIstDay`, `istDayOf`, `startOfIstDay`, `nextIstMidnight`, `atIstTime(day, h, m)` and `addIstDays`, using a fixed +05:30 offset. `IstDay` is a branded `YYYY-MM-DD` string.                                                                                                                                                  |
| Database       | `src/core/database/*`                               | `createMongoClient(config, appName)` uses majority read and write concern and connects lazily. `MONGO_CLIENT` and `MONGO_DB` are the tokens. `TransactionRunner.run(fn(session))` uses snapshot reads and majority writes, and the driver retries the callback. `BaseRepository<T>` has a protected `collection` and `opts(session)`. `parseObjectId()` accepts strict 24-hex strings only.                                                                                                    |
| Migrations     | `src/core/database/migrations/*`                    | `Migration {version '0001', name, up(db), down(db)}`. `MigrationRunner` keeps applied versions in `_migrations` and holds a 10-minute lock in `_migrations_lock`. `MIGRATIONS` in `index.ts` is the ordered registry; it holds `0001-jobs` and `0002-token-exchanges`. A registry test runs every registered migration up and then fully down.                                                                                                                                                 |
| Identity       | `src/modules/identity/*`, `src/platform/firebase/*` | `IdentityVerifier` maps verified Firebase claims to `VerifiedIdentity`; `IdentityService.verifyForExchange()` verifies with revocation, enforces five-minute freshness and atomically consumes the raw-token hash. `token_exchanges` has a TTL index. Ordinary protected requests verify but never consume; only session exchanges and sensitive actions consume.                                                                                                                              |
| Jobs           | `src/jobs/*`                                        | Durable job queue (`JobQueue.enqueue` with dedupe keys and optional session, lease-based `claim`, owner-guarded `heartbeat`/`complete`/`fail`, lease reaping, backoff), `JobRunner`, `RecurringScheduler` (daily IST and interval), `defineJob`, `JobRegistry`. `ApiModule` gets only `JobsCoreModule` (enqueue). Full details: [tasks/task-05-job-queue.md](tasks/task-05-job-queue.md).                                                                                                      |
| Health         | `src/modules/health/*`                              | `GET /v1/health/live` returns `{status:'ok', serverTime}` from `Clock`. `GET /v1/health/ready` pings Mongo with a 3-second cap and returns 503 `NOT_READY` with `details:{mongo:'down'}` when it can't reach it.                                                                                                                                                                                                                                                                               |
| Local services | `docs/local-development.md`                         | Local API, jobs and migrations use the shared Atlas `yoga-local` project. Automated tests use the in-memory replica set.                                                                                                                                                                                                                                                                                                                                                                       |

### Test support (`test/support/`)

- `createTestApp({ config?, controllers?, override? })` boots `ApiModule` exactly as production does. It returns `{ app, logs }`, where `logs` is a `MemoryLogStream` with `.text()` and `.entries()`. Config comes from `testConfig()`, with your overrides on top.
- `openTestDatabase(prefix)` connects to the shared in-memory replica set with a unique database. Call `t.drop()` in `afterAll` or `afterEach`. `mongoTestUri()` and `uniqueDbName()` are available too.
- Both Jest configs use `globalSetup`/`globalTeardown` to start and stop one replica set and expose it as `MONGO_TEST_URI`. The default test timeout is 20 seconds.
- Naming: unit tests are `*.spec.ts`, run by `npm test` from `src/` and `test/`. API tests are `*.e2e-spec.ts`, run by `npm run test:e2e` from `test/` with `--runInBand`.

### CI

- Backend CI runs format, lint, typecheck, both test suites with the 80% global coverage gate, `npm audit --audit-level=high`, and the OpenAPI drift check. It uploads the API contract and coverage report.
- The Docker job builds the shared image, checks the runtime user, and calls `/v1/health/live` with the image's default command.
- The secret-scan workflow runs on every PR. It checksum-verifies the pinned Gitleaks binary and scans Git history with redaction.

## Rules already in force

- **Wall clock:** `Date.now()` and argument-less `new Date()` are lint errors outside `src/core/clock/`. Inject `Clock`. `new Date(value)` is allowed.
- **Logging:** `no-console` is an error. Use the Nest/pino logger, or `process.stdout.write` in CLIs.
- **Test-first:** follow the task brief's commit sequence. Run and report the red tests before implementation. Foundation work uses the `backend` scope. From Phase 1 on, use FR ids, e.g. `feat(FR-003): ...`.
- **One task per branch,** named `chore/backend-NN-topic` and branched from `develop`.
- **Before every backend commit:** format changed files, then run lint, typecheck, unit tests, API tests and `npm run test:cov`.
- **OpenAPI:** use `@ZodResponse` on every new route. Run `npm run openapi:export` whenever a route or DTO changes and commit the resulting contract.
- **Error responses:** every new route uses `@ZodResponse` for its success response and `@ApiErrorResponses(...)` for every error status it can return. The shared `ErrorResponse` contract is documented in OpenAPI.
- **Backend CI:** the `backend-ci` aggregate check always reports. It passes when backend jobs succeed or are skipped and fails on failure or cancellation.
- **Coverage:** when a Phase 1+ task creates an identity, access, billing or attendance folder, add its 90% threshold to the combined Jest config. Jest rejects threshold patterns that match no files.

## Known gotchas

1. **The MongoDB driver handshake fails under Jest.** Driver 7.10 loads `os` with a dynamic `import()`, which Jest's CommonJS sandbox rejects. The driver hides the error and sends an empty handshake, the server rejects it ("Missing required sub-document 'driver'"), and tests time out in `beforeAll`. Every `new MongoClient(...)` must spread `RUNTIME_ADAPTERS` from `src/core/database/mongo-client.ts`. `createMongoClient()` and `openTestDatabase()` already do.
2. **Index builds can't run inside multi-document transactions.** Migrations run without a transaction and must be safe to re-run after a partial failure.
3. **`TransactionRunner.run` callbacks can run more than once.** Do database work only, through the given session. External effects (Paytm, FCM, S3, EC2) go into jobs enqueued inside the transaction.
4. **Windows PowerShell 5.1** wraps and garbles npm/Jest output. Redirect to a file and search it, e.g. `cmd /c "npm test > %TEMP%\out.txt 2>&1"`. `Set-Content -Encoding utf8NoBOM` doesn't exist in PS 5.1. Edit `package.json` with Node or the editor so you don't write a BOM.
5. **Line endings:** `.gitattributes` enforces LF and Prettier enforces `endOfLine: lf`.
6. **`npm audit`** reports 19 moderate issues, all in Jest and Nest CLI dev tooling. None are high or critical. Don't run `npm audit fix --force`: it installs Nest CLI 12, which conflicts with Nest 11.
7. **No Docker locally.** CI builds and smoke-tests the image. Follow [local-development.md](local-development.md) for Atlas-backed local services.
8. **MongoDB version:** use MongoDB 8.0.x for tests and Atlas. The `mongodb-memory-server` pin follows the Atlas `yoga-local` cluster version. The current pin is 8.0.40.
9. **The first test run downloads a mongod binary** (about a minute). Later runs use the versioned cache.

## Gates (from the approved plan)

- **Foundation tasks (1–7)** can proceed now.
- **Task 7** deploys to dev and staging. It needs the user's go-ahead, AWS access and the Lightsail details first.
- **Phase 1 (Tasks 8–16)** may start. The owner approved SRS v1.3 and the Phase 1 decisions in chat on 9 December 2026: [phase-0-client-decisions.md](../../docs/decisions/phase-0-client-decisions.md) and [CR-001](../../docs/decisions/cr-001-admin-email-password-login.md). Later phases still need their own Phase 0 decisions.
- **Task 6a:** shared error response contract, MongoDB 8.0.40 pin, always-reporting `backend-ci`, branch coverage headroom and Atlas local-development guide are implemented.
- **Task 8:** Firebase identity verification, fresh-auth policy, token replay guard, config validation and 90% identity/Firebase coverage thresholds are implemented. Firebase emulator use is permitted only in dev/test; staging and prod require matching service-account credentials.
- **Task 9:** staff accounts use `POST /v1/admin/auth/sessions`, `GET /v1/admin/me` and `DELETE /v1/admin/auth/sessions/current`. Sessions store only SHA-256 token hashes, use a secure `__Host-staff_sid` cookie, slide for seven idle days up to a 30-day absolute expiry, and allow simultaneous devices. CSRF is a session-bound HMAC (`STAFF_CSRF_SECRET`) returned by sign-in and `/me`; state-changing admin requests also enforce the configured Origin. This intentionally differs from the original synchronizer-token plan because a stored hash cannot be reproduced after reload.
- **Task 9 rate limiting:** the Mongo fixed-window limiter stores `name:sha256(ip)` keys with a TTL and limits staff sign-in to 10 requests per 15 minutes. Password guessing remains Firebase's responsibility; this API limiter is reusable for later OTP and chat endpoints.
- **Task 9 bootstrap/dev helper:** `npm run staff:bootstrap` creates only the first owner and `npm run dev:staff-token` uses Firebase Identity Toolkit only in dev/test. Neither prints secrets or tokens except the explicitly requested dev-only ID token.
- **Required-config rule:** every required configuration key must be included in `testConfig()`, OpenAPI export defaults, the Docker smoke test and `.env.example`; `STAFF_CSRF_SECRET` follows this rule and is redacted from logs.
- **Task 26 onward (payments):** the provider is final: Paytm Payment Gateway with the client's Paytm Business account (`docs/decisions/payments-paytm.md`). `AGENTS.md` and `docs/spec.md` are aligned.
- **Undecided business rules** are never guessed. Put them behind an interface with `// TODO(Phase0): <decision>`, stop that part, and report it.

## Not in this repo's backend yet

- Deploy pipeline (Task 7).
- Every FR feature.

`src/platform/` holds only a `.gitkeep` file.

The user's uncommitted edits under `docs/` (the SRS, `phase-0.md` and `srs-signoff-plan.md`) belong to the user. Don't commit, revert or reformat them. The backend architecture document now lives in `backend/docs/backend-architecture.md`.
