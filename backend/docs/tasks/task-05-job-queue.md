# Task 5 (as built): durable job queue, runner and IST scheduler

**Status:** done and reviewed on 9 December 2026. Two small follow-ups are open (see the end).
**Branch:** `chore/backend-05-jobs`, built on `chore/backend-04-mongo`. Not merged into `develop` yet.
**Commits:** `de99464` `test(backend): job queue, runner and scheduler (red)`, then `50971a0` `feat(backend): durable job queue with leases, retries, runner and IST scheduler`. No new dependencies.
**Checks on the branch:** 109 unit tests and 16 API tests pass. Lint and typecheck are clean.

This file records what was built. The original brief was the contract; where the code differs from it, the difference is listed under "Deviations from the brief".

## What it does

Background work (reminders, purges, encoding, invoices, notifications) is stored in MongoDB before it runs. A worker claims a job with an expiring lease, runs it, and records the outcome. Failed jobs retry with exponential backoff and end `dead` when attempts run out. A recurring schedule creates exactly one job per occurrence, even when several job processes run at once.

## Files

| File                               | Contents                                                                                                                                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/jobs/job.types.ts`            | `JobStatus`, `JobDocument`, `JobDefinition`, `JobContext`, `JobHandler`                                                                                  |
| `src/jobs/job-definition.ts`       | `defineJob({ type, payload, maxAttempts? })`. Type must match `/^[a-z]+(\.[a-z-]+)+$/`. `maxAttempts` defaults to 5 and must be an integer from 1 to 20. |
| `src/jobs/job-errors.ts`           | `PermanentJobError(code, message)`, `RetryableJobError(code, message)`, `LeaseLostError`                                                                 |
| `src/jobs/job-queue.ts`            | `JobQueue` repository and the exported pure `backoff(attempts, baseMs, maxMs)`                                                                           |
| `src/jobs/job-registry.ts`         | `JobRegistry` with `register`, `get` and `types`. A duplicate type throws.                                                                               |
| `src/jobs/job-runner.ts`           | `JobRunner` with `tick`, `start`, `stop` and `drain`                                                                                                     |
| `src/jobs/scheduler.ts`            | `RecurringScheduler` with `register` and `tick`, and the `RecurringSchedule` type                                                                        |
| `src/jobs/jobs-core.module.ts`     | Provides and exports `JobQueue` only                                                                                                                     |
| `src/jobs/job-runner.module.ts`    | Registry, runner, scheduler and diagnostic job, plus the lifecycle hooks                                                                                 |
| `src/jobs/diagnostic.job.ts`       | `system.diagnostic` definition and handler                                                                                                               |
| `src/jobs/migrations/0001-jobs.ts` | `jobsMigration`, registered in `src/core/database/migrations/index.ts`                                                                                   |
| `src/cli/enqueue-diagnostic.ts`    | Demo command: `npm run jobs:enqueue-diagnostic -- [key]`                                                                                                 |
| Tests                              | `job-queue.spec.ts`, `job-runner.spec.ts`, `scheduler.spec.ts`, `job-definition.spec.ts`, plus job keys in `config.schema.spec.ts`                       |

Other changes: `ApiModule` imports `JobsCoreModule`. `JobsModule` imports `JobsCoreModule` and `JobRunnerModule`. `.env.example` and `test/support/test-config.ts` gained the job keys. `src/jobs/.gitkeep` was removed.

## Data model: `jobs` collection

```ts
type JobStatus = 'queued' | 'running' | 'succeeded' | 'dead';

interface JobDocument {
  _id: ObjectId;
  type: string;
  dedupeKey: string; // unique
  payload: Record<string, unknown>; // ids and small values only, never PII
  status: JobStatus;
  runAt: Date; // earliest claim time
  attempts: number; // incremented on each claim
  maxAttempts: number;
  leaseOwner?: string;
  leaseExpiresAt?: Date;
  lastError?: { name: string; message: string; at: Date };
  result?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date; // set on succeeded or dead
}
```

There is no `failed` status. A failed attempt that can retry goes back to `queued` with a later `runAt`. Only `succeeded` and `dead` are terminal.

Migration `0001` (`jobs`): creates the collection only if it is missing, then three indexes: `dedupeKey_unique` on `{ dedupeKey: 1 }` (unique), `claim` on `{ status: 1, runAt: 1 }`, and `lease_expiry` on `{ status: 1, leaseExpiresAt: 1 }`. `down` drops the collection.

## How `JobQueue` works

- **`enqueue(def, payload, { dedupeKey?, runAt?, session? })`** returns `{ jobId, created }`.
  - The payload is parsed with the definition's zod schema. Failure throws `AppError('JOB_PAYLOAD_INVALID', 'Invalid job payload', 500)` with no payload values.
  - Defaults: `dedupeKey` is `type:<new ObjectId>` and `runAt` is the clock's now.
  - Writes with `updateOne({ dedupeKey }, { $setOnInsert }, { upsert: true })`, so an existing job is never overwritten.
  - Outside a transaction, a racing duplicate (E11000) is caught and the existing job is returned with `created: false`. Inside a transaction the error is rethrown so the driver can retry.
  - Pass `session` to enqueue inside `TransactionRunner.run()` (outbox pattern). A rolled-back transaction leaves no job.
- **`claim(owner, types)`**: one atomic `findOneAndUpdate` on `queued` jobs that are due and of a registered type, oldest `runAt` first. Sets `running`, the lease owner, `leaseExpiresAt = now + JOBS_LEASE_MS`, and increments `attempts`. Two workers can never claim the same job.
- **`heartbeat`, `complete`, `fail`**: only act where `{ _id, status: 'running', leaseOwner }` matches. A non-owner gets `false` or `'lease-lost'` and nothing changes.
  - `complete` sets `succeeded`, `completedAt` and `result`, and clears the lease.
  - `fail` makes the job `dead` if the error is a `PermanentJobError` or the last attempt was used. Otherwise it requeues with `runAt = now + backoff(attempts)`. It always clears the lease and sets `lastError`.
- **`lastError` safety**: for `PermanentJobError`, `RetryableJobError` and `LeaseLostError`, the message is stored, cut to 200 characters. For any other error the message is `'Unhandled error'`, because unknown messages can contain PII. The name is cut to 50 characters. Stacks are never stored.
- **`reapExpiredLeases()`**: running jobs whose lease has expired go back to `queued` with `runAt = now`, or to `dead` with `lastError.name = 'LeaseExpired'` if no attempts are left.
- **`backoff(attempts, base, max)`**: `min(base * 2^(attempts - 1), max)`. With defaults: 30 s, 60 s, 120 s ... capped at 1 hour.

## How `JobRunner` works

- `workerId` is `hostname:pid:random8`. Each claim uses its own owner id, `workerId:sequence`.
- **`tick()`** returns how many jobs it started. It reaps expired leases, runs `scheduler.tick()`, then claims jobs until `JOBS_CONCURRENCY` are in flight. Jobs start without being awaited. Overlapping ticks are skipped.
- **Running a job**: the stored payload is parsed again. A missing handler or a bad payload makes the job `dead` through `PermanentJobError`. While the handler runs, the lease is renewed every `JOBS_LEASE_MS / 3` by an `unref`'d timer. Handlers can also call `ctx.heartbeat()`, which throws `LeaseLostError` if the lease is gone.
- **Logging**: one line per run with `jobId`, `type`, `attempt`, `outcome` and `durationMs`. Payloads, results and error messages are never logged.
- **`start()`** polls every `JOBS_POLL_INTERVAL_MS` with chained `setTimeout`, so ticks never overlap. A failed tick is logged and polling continues.
- **`stop()`** stops polling and waits up to `JOBS_SHUTDOWN_GRACE_MS` for in-flight jobs. Jobs still running after that are abandoned: their heartbeat stops and the lease is reaped later. Their late results are not written.
- **`drain()`** resolves when nothing is in flight (used in tests).
- **Lifecycle**: `JobRunnerModule` registers the diagnostic job in `dev` and `test` only, starts the runner on bootstrap unless `JOBS_AUTOSTART=false`, and stops it before shutdown.

## How `RecurringScheduler` works

- **`register(schedule)`** throws on a duplicate name, and on interval schedules shorter than 60 seconds.
- **`daily-ist` schedules** (`hour`, `minute`): on each tick, if now is at or after today's IST time, it enqueues with `dedupeKey = name:YYYY-MM-DD` and `runAt` set to that IST time. Only the current IST day is considered, so days missed while the process was down are not caught up.
- **`interval` schedules** (`everyMs`): enqueues with `dedupeKey = name:<slot start ms>` and `runAt` at the slot start.
- If one schedule's enqueue fails, it logs `Scheduled job enqueue failed` with the schedule name and carries on with the others.
- No production schedules are registered yet. Later tasks add them.

## Config keys

| Key                      | Default | Range                              |
| ------------------------ | ------- | ---------------------------------- |
| `JOBS_CONCURRENCY`       | 4       | 1–32                               |
| `JOBS_POLL_INTERVAL_MS`  | 1000    | 100–60000                          |
| `JOBS_LEASE_MS`          | 60000   | 5000–3600000                       |
| `JOBS_BACKOFF_BASE_MS`   | 30000   | 1000–3600000                       |
| `JOBS_BACKOFF_MAX_MS`    | 3600000 | must be at least the base          |
| `JOBS_SHUTDOWN_GRACE_MS` | 25000   | 0–120000                           |
| `JOBS_AUTOSTART`         | `true`  | only the strings `true` or `false` |

`testConfig()` sets `JOBS_AUTOSTART: false`.

## How to use it in later tasks

```ts
// 1. Define the job (shared by the API and the jobs process)
export const purgeAccount = defineJob({
  type: 'account.purge',
  payload: z.object({ accountId: z.string() }),
});

// 2. Enqueue inside the business transaction (outbox pattern)
await tx.run(async (session) => {
  await accounts.markPurgePending(id, session);
  await jobs.enqueue(purgeAccount, { accountId: id }, { dedupeKey: `account.purge:${id}`, session });
});

// 3. Handle it in the jobs process: register the handler with JobRegistry
//    from the feature module. Handlers must be idempotent: a retry or a
//    reclaimed lease can run the same job again.
```

## Diagnostic job and demo command

- `system.diagnostic` takes `{ note: string up to 100 chars }`, logs `diagnostic job ran` with the jobId, and returns `{ ok: true }`.
- `npm run jobs:enqueue-diagnostic -- [key]` enqueues it with `dedupeKey = system.diagnostic:<key or "demo">` and prints `created <id>` or `exists <id>`. It refuses to run when `APP_ENV` is `staging` or `prod` (exit code 2).

## Tests

All 26 tests the brief required exist, plus config tests and a few extras:

- **Queue**: defaults, invalid payload with no values leaked, duplicate key not overwritten, ten concurrent enqueues giving one job, rollback inside a transaction, claim ordering and filters, single claim winner, non-owner writes rejected, retry with backoff, dead on last attempt and on `PermanentJobError`, no unknown message or stack stored, lease reaping, backoff doubling and cap.
- **Runner**: success with result, retry after backoff then dead, bad stored payload, concurrency limit, no duplicate effect after a reclaimed lease, logs without payloads or results, graceful stop with grace period, background heartbeat, and module wiring for the API and for `test` versus `prod`.
- **Scheduler**: the 06:00 IST boundary, IST midnight rollover, two schedulers giving one job, interval slots, registration errors, and continuing after one enqueue fails.
- **Definition**: invalid type and `maxAttempts` limits.

## Deviations from the brief

1. `backoff()` takes `baseMs` and `maxMs` as arguments instead of reading config. It is still pure.
2. Each claim uses its own owner id (`workerId:sequence`) instead of the plain `workerId`. This is stricter: if the same runner reclaims a job after its lease expired, the stale attempt can no longer overwrite the result.

## Open follow-ups (small; one `fix(backend)` commit with a test each)

1. `job-runner.ts`: when a whole tick fails, the log says only `Job runner tick failed`. Also log the error's `name`.
2. `scheduler.ts`: `register()` does not validate `hour` (0–23) and `minute` (0–59) on `daily-ist` schedules. A bad value is accepted and then fails on every tick. Throw at registration instead.
3. The manual demo (enqueue twice giving `created` then `exists`, then `start:jobs` logging `diagnostic job ran` once) has not been run yet.
