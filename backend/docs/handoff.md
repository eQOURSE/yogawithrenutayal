# Backend handoff: Task 25 complete

All backend sources are listed in [README.md](README.md). Read this file, then [implementation-plan.md](implementation-plan.md), then the brief for your task in [tasks/](tasks/). Also read `AGENTS.md` at the repository root in full. It is binding.

## Roles

- **Planner and reviewer:** writes one detailed brief per task in `backend/docs/tasks/`, then reviews the finished branch against that brief.
- **Implementation agent:** implements exactly one brief at a time. Don't start a task that has no brief. If a brief is unclear or conflicts with the code, stop and ask instead of guessing.

## What exists

Task 16 landed in `develop` through PR #15, Task 18 through PR #16, and Task 22 through PR #17. The premiere coverage gate landed through PR #18. Task 25 is implemented on `feature/FR-026-free-videos` for review against `develop`.

| Task                                            | Branch / PR                                | Squash or head commit                               |
| ----------------------------------------------- | ------------------------------------------ | --------------------------------------------------- |
| 1. Scaffold                                     | `chore/backend-01-scaffold`                | `0f9a8ba`                                           |
| 2. Config, errors, logging, HTTP hardening      | `chore/backend-02-config`                  | `9dbfa94`                                           |
| 3. Clock and IST calendar                       | `chore/backend-03-clock`                   | `7819195`                                           |
| 4. MongoDB, transactions, migrations, readiness | `chore/backend-04-mongo`                   | `24af8a7`                                           |
| 5. Job queue, runner, IST scheduler             | `chore/backend-05-jobs`                    | `e1c0909`                                           |
| 6. OpenAPI, Docker and CI                       | `chore/backend-06-ci` / PR #5              | `d4b93c7`                                           |
| 6a. Foundation follow-ups                       | `chore/backend-06a-followups`              | `1ff8b66`                                           |
| 8. Firebase identity verifier                   | `feature/FR-001-identity-verifier` / PR #6 | `1ff8b66`                                           |
| 9. Staff sessions                               | `feature/FR-110-staff-sessions`            | implementation `f408560`; docs head `95b4153`       |
| 10. Roles and permissions                       | `feature/FR-109-roles-permissions`         | `737a2d9`                                           |
| 11. Immutable audit log                         | `feature/FR-115-audit-log`                 | `7d09a75` + Step 5 docs commit                      |
| 12. FAQs and versioned policies                 | `feature/FR-128-faqs-policies`             | `b060322`                                           |
| 13. Student registration and sessions           | `feature/FR-001-student-registration`      | pending PR                                          |
| 16. Account deletion, recovery and purge        | PR #15                                     | `f213b0e`                                           |
| 18. Media library metadata                      | PR #16                                     | `d85d512`                                           |
| 19. Storage adapter and resumable uploads       | `feature/FR-100-storage-and-upload`        | `3f81dea`                                           |
| 22. Premiere scheduling and guarded deletion    | `feature/FR-096-premiere-scheduling`       | See [Task 22](tasks/task-22-premiere-scheduling.md) |
| 25. Free YouTube catalogue                      | `feature/FR-026-free-videos`               | See [Task 25](tasks/task-25-free-videos.md)         |

Task 11 completed with 257 unit tests and 38 API tests (295 combined coverage tests). Combined coverage is 96.51% statements, 88.95% branches, 95.41% functions and 98.08% lines; audit coverage is 97.48% statements, 91.18% branches, 92.00% functions and 97.48% lines. Lint, typecheck, OpenAPI drift, full-history Gitleaks scanning and all test gates pass locally.

Task 12 adds the content module for FR-128–FR-131 and FR-006. Public FAQ and policy reads are cached for five minutes and rate-limited; admin mutations require `content.manage`, CSRF, fresh re-authentication, and transactional audit records whose metadata contains no policy or FAQ text. Migration 0006 creates the category, FAQ, and policy-document collections with unique draft/current constraints. Published policy versions are immutable; new drafts are required for changes. The development seed creates two categories, four FAQs, and five placeholder policy documents and is safe to rerun only in dev/test.

The Task 12 check run is 60 suites and 320 tests. Global coverage is 96.62% statements, 89.51% branches, 96.16% functions and 98.41% lines; the content-folder threshold is at least 90% for all four metrics. The required Phase 0 decision remains open for policy re-acceptance; the service contains a TODO and does not guess behavior.

Task 13 implements FR-001, FR-002, FR-003, FR-004, FR-006 and FR-131. Student registration and sign-in accept only fresh Firebase phone identities, derive age from the injected IST clock, require current policy versions and parental consent for minors, and store an opaque SHA-256 session token. Each account has one session document; a later device sign-in atomically replaces it. Migration 0007 adds the student account, session and policy-acceptance collections. The public requirements route is cached for five minutes and both exchange routes have independent 10-per-15-minute limiters.

The Task 13 check run is 64 suites and 354 tests. Global coverage is 96.66% statements, 89.60% branches, 96.70% functions and 98.33% lines; the students-folder threshold is at least 90% for all four metrics. The owner decisions for date of birth/IST-derived age and the three allowed gender values are recorded in `docs/decisions/phase-0-client-decisions.md`. Retried sign-in remains a Phase 0 TODO and playback-session revocation remains deferred to Task 24.

Task 18 implements FR-093, FR-094, FR-095, FR-098 and FR-115. The media module owns the admin metadata API and migration `0010-media`. The catalogue uses cursor pagination and title text search. Each route requires `media.manage`, and mutations use the existing staff CSRF guard. Deactivation hides a category or difficulty from create and edit pickers. Existing videos retain their references. Media writes lock and validate both active references inside the transaction. Task 22 can reuse the stable media ID for any number of scheduled days.

Task 18 writes `awaiting_upload`. Tasks 19–21 own `uploading`, `processing`, `ready` and `failed` under FR-103. The service contains `TODO(Task 19)` for thumbnail upload through object storage. Task 22 owns guarded deletion, and Task 25 owns the separate YouTube catalogue.

Audit actions are `video_category.create`, `video_category.update`, `video_category.deactivate`, `video_category.reactivate`, `difficulty.create`, `difficulty.update`, `difficulty.deactivate`, `difficulty.reactivate`, `media.create` and `media.update`. Each event commits with its mutation and contains IDs and changed-field names. The dev/test seed writes the bootstrapped owner's staff ID in `createdBy` and uses the `cli` audit actor.

Task 18 verification passed 80 suites and 431 tests (335 unit and 96 API tests). Global coverage was 96.39% statements, 89.92% branches, 96.07% functions and 97.72% lines. Media coverage was 98.92% statements, 95.83% branches, 100% functions and 99.60% lines.

### Storage and uploads (Task 19)

Task 19 adds `ObjectStorage` with a local disk adapter, signed HMAC links, resumable MP4 uploads,
thumbnail validation, migration `0013`, upload expiry, audit actions and the dev upload sample.
S3 is intentionally deferred. Storage calls are kept outside database transactions with compensating
abort/delete operations.

The functional suites pass, but the final coverage gate is not yet green: the new storage/media code
needs additional branch coverage to reach the mandated 90% thresholds. This branch must not be
promoted until that gate passes.

### HLS encoding (Tasks 20 and 21)

Task 20 adds the server-side FFmpeg encoder for FR-102 and FR-107. It downloads the source through
`ObjectStorage`, probes it, plans only non-upscaled 360p/480p/720p/1080p renditions, writes six-second
HLS VOD output, validates every playlist and variant before upload, and removes partial objects on
failure. The encoder uses `spawn` with an argument array, `-protocol_whitelist file`, a six-hour
timeout, a 64 KB stderr cap, and a heartbeat every 30 seconds. It never writes database state;
Task 21 owns job status transitions and retries.

The bitrate/profile constants are deliberately centralized in `src/workers/encoder/renditions.ts`
and are adjustable after the Phase 0 device test. The timeout is likewise adjustable. The
`encoder` Docker target installs Debian's FFmpeg package and runs as the non-root `node` user.

### Premieres (Task 22)

The premiere module implements FR-013, FR-015, FR-022, FR-023, FR-096–098, FR-105, FR-106, and FR-115. Reversible migration `0011-premieres` registers the calendar, revision, fallback list and fallback pick collections. Scheduling uses IST days from the injected clock. The adjustable engineering limits are 365 days ahead, 100 items per bulk request, 200 ordered fallback entries, and 92 inclusive days in an admin range.

Staff with `premieres.schedule` can schedule, replace or cancel today's premiere. A real change to today's schedule increments that day's `revision` in the same transaction. A missing revision starts at zero. No-op replacements and cancellations preserve it. Tasks 23–24 compare playback's revision with the current one to pause devices on an older revision and direct the app to the free YouTube catalogue from Task 25.

`GET /v1/premiere/today` requires a student session and checks `STUDENT_ENTITLEMENT` before reading any premiere or fallback data. The default port denies all students. `DEV_ENTITLE_ALL_STUDENTS=true` permits local demos in `dev` and `test` and fails startup in other environments. Task 28 replaces the port's default implementation with a `subscription_periods` lookup. The response supplies today's metadata, revision and next IST midnight.

A playable schedule takes precedence. If scheduled media is unplayable, the API logs the media and premiere IDs and uses fallback. The first fallback request persists one pick for the IST day. The next eligible day starts after the last picked media in the current list, or at its stored index modulo the current length if the media was removed. Search wraps and skips unplayable entries. Days without a pick leave rotation in place. Changing the list preserves today's pick. Scheduling today overrides the pick for student reads while keeping it in rotation history.

Media deletion requires `media.manage`, CSRF and fresh reauthentication. Upcoming schedules, today's schedule or pick and fallback membership block deletion. The transaction writes a tombstone with `deletedAt` and `deletedBy` and retains media metadata and past schedule and pick references. Editors cannot update deleted media. The default admin list hides it, and `includeDeleted=true` or direct detail exposes it to authorized staff. Existing `archivedAt` usage is limited to the media document, response schema and detail projection. Task 21 handles deletion of stored source and HLS objects.

Media deletion is allowed as soon as a video is replaced off today's premiere, even if students are still watching it. Task 21 must not delete stored files for media that was today's premiere or pick until the next IST midnight.

The new transactional audit actions are `premiere.schedule`, `premiere.replace`, `premiere.cancel`, `premiere_fallback.update`, and `media.delete`. A bulk schedule records one event per day. System fallback selection is recorded by its pick document.

`npm run dev:seed-premiere` follows `dev:seed-media`. The seed writes `ready` and `durationSeconds: 600` directly for the three dev placeholders. Task 21 owns the real processing transition. The services then write the fallback list and tomorrow's and the following day's schedules with the CLI audit actor. A repeat reports zero new work on the same day. See [Premieres (Task 22)](local-development.md#premieres-task-22) for the demo.

Task 22 verification passed 65 unit suites with 335 tests and 16 API suites with 121 tests. The combined coverage run passed all 456 tests across 81 suites. The 24 new API tests include 20 parallel fallback requests and a guarded deletion racing an upcoming schedule on MongoDB.

| Scope     | Statements | Branches | Functions |  Lines |
| --------- | ---------: | -------: | --------: | -----: |
| Global    |     96.45% |   89.82% |    96.60% | 97.80% |
| Media     |     97.16% |   91.18% |    98.77% | 98.71% |
| Premieres |     97.84% |   90.83% |   100.00% | 98.74% |

`npm run test:cov` enforces the premiere module's 90% threshold across all four metrics.

### Free videos (Task 25)

The free-videos module serves registered students, including expired subscribers, through `GET /v1/free-videos`, `GET /v1/free-videos/:id`, and `GET /v1/free-videos/categories`. Tasks 23–24 link to the list when the app pauses an older premiere revision. Student list and detail expose published entries from `free_videos`. The app uses the stored ID with the YouTube player for playback, controls, adaptive quality, and thumbnails.

Migration `0012-free-videos` adds the separate collection and indexes for unique YouTube IDs, status, category, newest-first order and text search. Search matches words in title and description and combines with category filters and cursor pagination. Ordering uses `createdAt` and then `_id`, including after republishing. Free videos use the same `video_categories` list as paid media. Creation and edits lock the active category inside the transaction. Deactivation removes picking and filtering options while preserving existing entries. The student categories endpoint lists active categories with at least one published free video.

Catalogue requests keep the existing `@StudentAuth()` guard, including its throttled `student_sessions.lastSeenAt` write. That timestamp update is authentication housekeeping. FR-031 and FR-032 prohibit free-video viewing, progress, attendance and analytics records. The database regression checks every collection for each student endpoint with a session older than five minutes and verifies that only `lastSeenAt` changes. There are no free-video progress or view routes.

Staff need `free-videos.manage` and CSRF for writes. Creation starts at `unpublished` as an engineering default. A separate publish request makes the item visible to students. Repeated publish and unpublish and no-op edits leave data and audit events unchanged. Editing can change title, description, category and duration. To change the YouTube ID, delete and add the entry again. Deletion is permanent, requires a fresh `X-Reauth-Token`, and permits reusing the YouTube ID.

The transactional audit actions are `free_video.create`, `free_video.update`, `free_video.publish`, `free_video.unpublish` and `free_video.delete`. Each record has the free-video and category IDs. Create and delete include the YouTube ID, and edits include changed field names. Titles and descriptions stay out of audit metadata and logs.

Supported links use HTTPS on `youtube.com`, `www.youtube.com`, `m.youtube.com`, or `youtu.be`. The supported forms are `/watch?v=<id>`, `/shorts/<id>`, `/embed/<id>`, and the short link `youtu.be/<id>`. The ID is 11 characters from `A–Z`, `a–z`, `0–9`, `_` and `-`. The catalogue stores the ID. Manual creation works independently of YouTube.

`POST /v1/admin/free-videos/lookup` previews a title, description and optional duration through YouTube Data API v3. It uses the optional `YOUTUBE_API_KEY` in the `X-Goog-Api-Key` header and has a five-second timeout. It leaves catalogue and audit data unchanged. The adapter makes one request outside transactions and logs only the response status on failure. [YouTube Data API `videos.list`](https://developers.google.com/youtube/data/reference/rest/v3/videos/list)

| Status | Lookup error codes                                                               |
| ------ | -------------------------------------------------------------------------------- |
| 422    | `YOUTUBE_URL_INVALID`, `YOUTUBE_VIDEO_NOT_FOUND`, `YOUTUBE_VIDEO_NOT_EMBEDDABLE` |
| 502    | `YOUTUBE_LOOKUP_FAILED`                                                          |
| 503    | `YOUTUBE_LOOKUP_UNAVAILABLE`                                                     |

`npm run dev:seed-free-videos` follows `dev:seed-media` in `dev` or `test`. It uses the CLI audit actor to create and publish three `DEV PLACEHOLDER` entries. Repeated runs report the actual counts. See [Free videos (Task 25)](local-development.md#free-videos-task-25) for the local demo and key setup.

Task 25 verification passed 344 unit tests and 151 API tests. The combined run passed all 495 tests across 83 suites. The new module and adapter each enforce a 90% threshold on all four coverage metrics.

### Picker endpoints (Task 25a)

Task 25a adds the read-only staff picker endpoints for FR-096, FR-098 and FR-028:
`GET /v1/admin/premieres/media-options` requires `premieres.schedule` and returns only ready,
non-deleted media with cursor pagination, text search and category/difficulty references;
`GET /v1/admin/free-videos/categories` requires `free-videos.manage` and returns active categories
ordered by `order` and name. Both use strict Zod query/response schemas, do not write audit or
business data, and preserve the existing broader `media.manage` routes.

| Scope           | Statements | Branches | Functions |   Lines |
| --------------- | ---------: | -------: | --------: | ------: |
| Global          |     96.61% |   90.10% |    96.90% |  97.91% |
| Free videos     |     98.32% |   92.77% |   100.00% |  98.88% |
| YouTube adapter |    100.00% |  100.00% |   100.00% | 100.00% |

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
| `src/cli/staff-bootstrap.ts`    | `npm run staff:bootstrap -- --phone <E.164> --email <email> --name <name>`. Creates only the first Super Admin.                                                                 |
| `scripts/dev/staff-token.ts`    | `npm run dev:staff-token -- --email <email> [--send-reset                                                                                                                       | --send-verify]`. Dev/test only; reads the password from `DEV_STAFF_PASSWORD`. |

Both entry points call `loadLocalEnvFile()`, which reads `backend/.env` only if the file exists. Copy `.env.example` to create it.

### Modules and files

| Area           | Files                                               | What it gives you                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP setup     | `src/app/configure-api-app.ts`                      | Shared by `main.api.ts` and the e2e harness. Applies helmet, the admin-origin CORS allowlist (credentials on), a 256 KB JSON/urlencoded body limit, a body-parser error mapper, cookie-parser, URI versioning (default `v1`, so every controller route is `/v1/...`), `trust proxy` hops and shutdown hooks.                                                                                                                                                                                                            |
| Config         | `src/core/config/*`                                 | `configSchema` (zod) and `loadConfig(env)`. Inject the result with `@Inject(APP_CONFIG)`; its type is `AppConfig`. A bad environment throws `ConfigValidationError`, which lists keys only and never values. Staging and prod require https `ADMIN_ORIGINS`, Firebase credentials and no emulator host. Keys include `FIREBASE_PROJECT_ID`, optional dev/test `FIREBASE_CREDENTIALS_JSON`, optional dev/test `FIREBASE_AUTH_EMULATOR_HOST` and `AUTH_FRESHNESS_SECONDS` (60–600, default 300).                          |
| Errors         | `src/core/errors/*`                                 | Throw `new AppError(code, message, status, details?)`. `GlobalExceptionFilter` and `toErrorResponse()` give every failure the shape `{ error: { code, message, details? } }`. zod failures become `VALIDATION_FAILED` with `details: [{path, code, message}]` and never include the input. Malformed JSON becomes `MALFORMED_REQUEST`, an oversized body `PAYLOAD_TOO_LARGE`, an unknown route `NOT_FOUND`. Any 5xx becomes `INTERNAL_ERROR` with internals hidden.                                                     |
| Validation     | `src/core/http/http-core.module.ts`                 | Global `ZodValidationPipe`, `ZodSerializerInterceptor` and the exception filter. DTOs use `class X extends createZodDto(schema)`. Responses use `@ZodResponse({ type: Dto })`.                                                                                                                                                                                                                                                                                                                                          |
| Logging        | `src/core/logging/*`                                | pino JSON logs. `REDACT_PATHS` covers phone, email, OTP, tokens, cookies, chat `text`/`body`, Paytm checksum fields and signed cookies, up to three levels deep. The request serializer keeps only id, method, path (no query string) and the redacted auth/cookie headers. Request ids come from a safe inbound `X-Request-Id` or a new UUID, echoed in the response. Tests swap the output stream through the `LOG_DESTINATION` token.                                                                                |
| Clock          | `src/core/clock/*`                                  | `Clock` is an abstract class and also the DI token. `SystemClock` is used in production. `FixedClock` (`set`, `advance`) is for tests. `IstCalendar` provides `parseIstDay`, `istDayOf`, `startOfIstDay`, `nextIstMidnight`, `atIstTime(day, h, m)` and `addIstDays`, using a fixed +05:30 offset. `IstDay` is a branded `YYYY-MM-DD` string.                                                                                                                                                                           |
| Database       | `src/core/database/*`                               | `createMongoClient(config, appName)` uses majority read and write concern and connects lazily. `MONGO_CLIENT` and `MONGO_DB` are the tokens. `TransactionRunner.run(fn(session))` uses snapshot reads and majority writes, and the driver retries the callback. `BaseRepository<T>` has a protected `collection` and `opts(session)`. `parseObjectId()` accepts strict 24-hex strings only.                                                                                                                             |
| Migrations     | `src/core/database/migrations/*`                    | `Migration {version '0001', name, up(db), down(db)}`. `MigrationRunner` keeps applied versions in `_migrations` and holds a 10-minute lock in `_migrations_lock`. `MIGRATIONS` in `index.ts` is the ordered registry; it holds `0001-jobs`, `0002-token-exchanges` and `0003-staff`. A registry test runs every registered migration up and then fully down.                                                                                                                                                            |
| Identity       | `src/modules/identity/*`, `src/platform/firebase/*` | `IdentityVerifier` maps verified Firebase claims to `VerifiedIdentity`; `IdentityService.verifyForExchange()` verifies with revocation, enforces five-minute freshness and atomically consumes the raw-token hash. `token_exchanges` has a TTL index. Ordinary protected requests verify but never consume; only session exchanges and sensitive actions consume.                                                                                                                                                       |
| Staff          | `src/modules/staff/*`                               | Staff accounts, owner bootstrap, Firebase phone/password exchange, hashed cookie sessions, seven-day sliding / 30-day absolute expiry, simultaneous sessions, `/v1/admin/me`, sign-out and session-bound CSRF. Task 10 adds staff list/detail/invite/update/disable/enable, role assignment validation and protected Super Admin rules.                                                                                                                                                                                 |
| Access         | `src/modules/access/*`                              | Typed 18-key permission catalogue, custom roles and migration, effective-permission resolution, deny-by-default `AccessGuard`, startup route discovery check, staff-self/public route declarations and fresh `X-Reauth-Token` checks for sensitive mutations. Global `StaffAuthGuard` then `AccessGuard` apply only under `/v1/admin`; public sign-in is explicit and other admin routes fail closed.                                                                                                                   |
| Rate limit     | `src/core/http/rate-limit/*`                        | Mongo fixed-window limiter using hashed IP keys, fixed window expiry and `Retry-After`; staff sign-in is limited to 10 requests per 15 minutes.                                                                                                                                                                                                                                                                                                                                                                         |
| Jobs           | `src/jobs/*`                                        | Durable job queue (`JobQueue.enqueue` with dedupe keys and optional session, lease-based `claim`, owner-guarded `heartbeat`/`complete`/`fail`, lease reaping, backoff), `JobRunner`, `RecurringScheduler` (daily IST and interval), `defineJob`, `JobRegistry`. `JobsCoreModule` exports the queue, registry and scheduler; feature modules own their handlers and register them in `onModuleInit`. `ApiModule` gets only the queue capability. Full details: [tasks/task-05-job-queue.md](tasks/task-05-job-queue.md). |
| Health         | `src/modules/health/*`                              | `GET /v1/health/live` returns `{status:'ok', serverTime}` from `Clock`. `GET /v1/health/ready` pings Mongo with a 3-second cap and returns 503 `NOT_READY` with `details:{mongo:'down'}` when it can't reach it.                                                                                                                                                                                                                                                                                                        |
| Local services | `docs/local-development.md`                         | Local API, jobs and migrations use the shared Atlas `yoga-local` project. Automated tests use the in-memory replica set.                                                                                                                                                                                                                                                                                                                                                                                                |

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
10. **Local secret scan scope:** the CI-equivalent command is `gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`. A plain `gitleaks git .` also scans editor-tool checkpoint refs such as `refs/cline/*` and can report example/test values that are not in branch history.
11. **Job ownership:** `JobsCoreModule` provides and exports `JobQueue`, `JobRegistry` and `RecurringScheduler`. A feature module that owns jobs imports `JobsCoreModule`, provides its handlers, and registers handlers and schedules in `onModuleInit`; `JobRunnerModule` owns only the diagnostic handler and runner lifecycle. Add the feature module to `JobsModule` without importing it from `JobRunnerModule`. Alert on dead `student.purge` jobs.

## Gates (from the approved plan)

- **Foundation tasks (1–7)** can proceed now.
- **Task 7** deploys to dev and staging. It needs the user's go-ahead, AWS access and the Lightsail details first.
- **Phase 1 (Tasks 8–16)** may start. The owner approved SRS v1.3 and the Phase 1 decisions in chat on 9 December 2026: [phase-0-client-decisions.md](../../docs/decisions/phase-0-client-decisions.md) and [CR-001](../../docs/decisions/cr-001-admin-email-password-login.md). Later phases still need their own Phase 0 decisions.
- **Task 6a:** shared error response contract, MongoDB 8.0.40 pin, always-reporting `backend-ci`, branch coverage headroom and Atlas local-development guide are implemented.
- **Task 10:** roles, permission enforcement, deny-by-default route boot check and staff management are implemented.
- **Task 11 ✅:** audit events use `AuditService.record` inside the caller transaction. The `AuditAction` list is limited to staff bootstrap/sign-in/sign-out, role create/update/archive/restore, and staff invite/update/disable/enable; later tasks add their own actions. Metadata contains ids and flags only, never PII or tokens. Reads require `audit.read`; there is no update or delete repository/API path. `npm run audit:verify` checks sequence, links, hashes and the chain head. Concurrency proof exercises 10 writers with 45 transaction callback attempts and verifies a gap-free chain; missing audit heads fail closed and roll back the business write.
- **Task 12 ✅:** content actions use `AuditService.record` inside the caller transaction. FAQ categories and entries have active/draft/published/archived lifecycle controls; policy documents use immutable published versions and a single draft per type. Public routes expose only published content. `npm run dev:seed-content` is the repeatable dev/test seed. Policy re-acceptance is intentionally deferred to the unresolved Phase 0 decision.
- **Task 7 Atlas role:** API/jobs users need insert/find on `audit_events`, find/update on `audit_chain`, and no update/remove/drop on `audit_events`; migrations use the separate migrator user.
- **Task 16 retention:** audit events are permanent and are not purged; referenced account ids become anonymised when personal data is purged.
- **Task 26 onward (payments):** the provider is final: Paytm Payment Gateway with the client's Paytm Business account (`docs/decisions/payments-paytm.md`). `AGENTS.md` and `docs/spec.md` are aligned.
- **Undecided business rules** are never guessed. Put them behind an interface with `// TODO(Phase0): <decision>`, stop that part, and report it.

## Not in this repo's backend yet

- Deploy pipeline (Task 7).

The user's uncommitted edits under `docs/` (the SRS, `phase-0.md` and `srs-signoff-plan.md`) belong to the user. Don't commit, revert or reformat them. The backend architecture document now lives in `backend/docs/backend-architecture.md`.

### Task 14 — student guard and profile

Task 14 implements FR-003, FR-005, FR-006 and FR-131. Every non-public API route now has an explicit access declaration and startup fails on missing, duplicate or misplaced declarations. Student routes use the global session guard: each request requires a valid bearer session and Firebase ID token, verifies the Firebase token without consuming it, matches Firebase uid and session/account state, and rejects replaced, suspended, blocked and pending-deletion sessions. Last-seen writes are filtered by the session token hash.

The profile API exposes `GET/PATCH /v1/me`, phone exchange at `POST /v1/me/phone`, and current-session logout at `DELETE /v1/auth/student/sessions/current`. Profile decisions and writes run inside transactions with matched-count checks; DOB changes to a minor require the current parental-consent version and record `source: 'profile_update'` in the same transaction. Phone exchange requires a fresh sensitive Firebase verification, same uid, a phone provider and a changed unique phone number. Logout invalidation is deliberately scoped to the current session; broader device/session management remains a Task 36 TODO.

The Task 14 check run is 67 coverage suites / 376 tests and 12 e2e suites / 72 tests. Global coverage is 96.48% statements, 89.59% branches, 96.73% functions and 98.02% lines; the students-folder branch threshold and all other configured folder thresholds pass. The implementation uses the approved Firebase emulator/test identity boundary and keeps phone, email, display name and tokens out of logs and response errors.

Student mobile error handling contract: `ID_TOKEN_EXPIRED` refreshes the Firebase token and retries once; `SESSION_REPLACED` signs out locally and shows “signed in on another device”; `IDENTITY_UNAVAILABLE` keeps the session and retries later; `STUDENT_SESSION_INVALID` signs out locally. Ordinary student requests verify Firebase tokens with `checkRevoked: false` and never consume them; session replacement is enforced by the server-side session record.

### Task 15 — student suspension and blocking

Task 15 implements FR-112, FR-113 and FR-115. Staff can list and inspect students and can suspend, lift a suspension, or permanently block an account. The Super Admin can unblock a blocked account (CR-002). Every state change validates the current status and reason inside one transaction, revokes the student session for suspension/blocking in that transaction, and records `student.suspend`, `student.lift_suspension`, `student.block`, or `student.unblock` with the old/new status and a session-revoked flag. Unblock is Super-Admin-only and requires fresh re-authentication and a mandatory reason; it is allowed only from `blocked` to `active` and does not delete a session. Subscription records are not changed; the optional suspension subscription note is informational only and subscription adjustments remain a Task 28 concern.

The Task 15 check run is 58 unit suites / 313 tests, 13 e2e suites / 78 tests, and 71 coverage suites / 391 tests. Global coverage is 96.49% statements, 89.79% branches, 96.38% functions and 98.00% lines; the students and access thresholds pass. Migration 0008 adds the status/createdAt and case-insensitive full-name indexes. The student admin list omits email and date of birth; audit reasons and events contain no phone, email, display name or token.

### Task 16 — deletion, recovery and purge

Task 16 implements FR-007–FR-011. A signed-in student can request deletion only with a fresh sensitive-action token and the exact confirmation `DELETE MY ACCOUNT`; the current student session is removed in the same transaction. The account enters `pending_deletion` for 30 days. Sign-in is rejected with `STUDENT_PENDING_DELETION` and a `purgeAfter` detail, while OTP-confirmed recovery with `RESTORE MY ACCOUNT` is allowed strictly before the boundary; at or after it the API returns `RECOVERY_WINDOW_CLOSED` and the account must register again.

Migration 0009 makes Firebase uid and phone uniqueness partial so purged records can retain only an anonymised account shell. The admin detail endpoint exposes purged status and timestamps without personal data. The daily IST 03:00 job enqueues due accounts with a stable dedupe key. The student personal-data purger is registered behind `PersonalDataPurgerRegistry`; it removes student PII and sessions transactionally, records one system `student.purge` event, deletes the Firebase user outside the transaction, and retries safely when that external deletion is unavailable. Audit, legal and financial records are retained; no phone, email, display name or token is logged.

The dev-only helper is `npm run dev:purge-now '--' --account <id>`. It is restricted to `APP_ENV=dev|test`. The mobile contract is: offer recovery for `STUDENT_PENDING_DELETION` using its `purgeAfter`, show the recovery-window-closed state for `RECOVERY_WINDOW_CLOSED`, then offer normal registration after purge. Tests cover exact-boundary recovery, idempotent purge, Firebase retry state, migration indexes, job dedupe and PII absence.

### Secret-scan gotcha

The local equivalent of CI is:

```powershell
gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .
```

A plain `gitleaks git .` also scans editor-tool checkpoint refs, such as Cline's `refs/cline/*`, and can report findings that CI never sees. CI clones branch history only.
