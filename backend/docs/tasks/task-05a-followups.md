# Task 5a: job runner and scheduler follow-ups

**Branch:** `chore/backend-05-jobs`. Work on this same branch, so the open Task 5 PR includes the fixes. Pull it first: `git switch chore/backend-05-jobs` then `git pull`.
**Commit scope:** `backend` (foundation, no FR ids).
**Read first:** [../README.md](../README.md), [../handoff.md](../handoff.md) (gotchas 1–4), and the as-built record [task-05-job-queue.md](task-05-job-queue.md).
**Size:** two small code changes, their tests, one manual demo, and a docs update. No new dependencies. If you think you need one, stop and ask.

## Out of scope

Don't change anything else in `src/jobs/`, the queue's behaviour, config keys, the migration or the public API of `JobQueue`, `JobRunner` or `RecurringScheduler`. Don't refactor. Don't touch files outside the ones listed below.

## Fix 1: log the error name when a whole tick fails

**File:** `src/jobs/job-runner.ts`, method `schedulePoll()`.

**Problem.** When `tick()` rejects (for example the database is unreachable, so `reapExpiredLeases()` throws), the runner logs only the text `Job runner tick failed`. Operators can't tell what kind of failure it was.

**Change.** Log a structured object that includes the error's name, and nothing else from the error:

```ts
.catch((error: unknown) =>
  this.logger.error({
    message: 'Job runner tick failed',
    errorName: error instanceof Error ? error.name.slice(0, 50) : 'UnknownError',
  }),
)
```

Rules:

- Log `name` only. Never log `error.message`, `error.stack` or the error object itself, because driver and handler messages can contain PII or connection strings.
- Keep the existing behaviour: a failed tick must not stop polling. The next tick is still scheduled after `JOBS_POLL_INTERVAL_MS`.

**Test** (add to `src/jobs/job-runner.spec.ts`, name it `logs the error name, not the message, when a tick fails, and keeps polling`):

- Build the runner with the existing `makeRunner` helper (or construct it the same way the other tests do) with `JOBS_POLL_INTERVAL_MS` at its minimum, 100.
- Make `queue.reapExpiredLeases` reject with an error whose `name` is `'MongoNetworkError'` and whose `message` is `'private-connection-detail'`. Use `jest.spyOn(...).mockRejectedValue(...)`.
- Spy on `Logger.prototype.error` with `mockImplementation(() => undefined)`, as `scheduler.spec.ts` already does.
- Use `jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })`. Call `runner.start()`, advance by 100 ms, and flush pending promises (for example `await Promise.resolve()` a few times, or `await jest.advanceTimersByTimeAsync(100)`).
- Assert the logger was called with an object containing `{ message: 'Job runner tick failed', errorName: 'MongoNetworkError' }`.
- Assert that `JSON.stringify` of every logger call's arguments does not contain `private-connection-detail`.
- Advance another 100 ms and assert `reapExpiredLeases` was called a second time, which proves polling continued.
- Clean up: `await runner.stop()`, `jest.useRealTimers()`, `jest.restoreAllMocks()`.

## Fix 2: validate the time of daily IST schedules at registration

**File:** `src/jobs/scheduler.ts`, method `register()`.

**Problem.** `register()` accepts a `daily-ist` schedule with any `hour` and `minute`. A bad value such as `hour: 24` is stored, and then `IstCalendar.atIstTime()` throws a `RangeError` on every tick, which the scheduler catches and logs forever. The mistake should fail once, at startup.

**Change.** Before storing a `daily-ist` schedule, check:

- `hour` is an integer from 0 to 23, otherwise throw `new RangeError('Daily schedule hour must be an integer from 0 to 23')`;
- `minute` is an integer from 0 to 59, otherwise throw `new RangeError('Daily schedule minute must be an integer from 0 to 59')`.

Use `Number.isInteger`. Keep the existing checks (duplicate name, interval under 60 000 ms) and their order: validate the schedule first, then check the duplicate name, so a rejected schedule is never stored. A rejected registration must leave the scheduler unchanged.

**Test** (add to `src/jobs/scheduler.spec.ts`, name it `rejects daily schedules with an invalid hour or minute and stores nothing`):

- Use `it.each` over `{ hour: 24, minute: 0 }`, `{ hour: -1, minute: 0 }`, `{ hour: 6.5, minute: 0 }`, `{ hour: 6, minute: 60 }`, `{ hour: 6, minute: -1 }` and `{ hour: 6, minute: 0.5 }`. Each must throw `RangeError`.
- In the same file, assert that the boundary values `{ hour: 0, minute: 0 }` and `{ hour: 23, minute: 59 }` register without error.
- After a rejected registration, registering a valid schedule with the same name succeeds, which proves nothing was stored. After that, one `tick()` at or after the valid time enqueues exactly one job.

## Manual demo (run it and paste the output)

Docker isn't installed, so use the in-memory replica set.

1. In a separate terminal, from `backend/`, start a database and leave it running:
   ```powershell
   node -e 'require(`mongodb-memory-server`).MongoMemoryReplSet.create({replSet:{count:1,storageEngine:`wiredTiger`}}).then(r=>{console.log(r.getUri());setInterval(()=>{},1e9)})'
   ```
2. Copy `.env.example` to `.env` if it doesn't exist. Set `MONGODB_URI` to the printed URI. Keep `APP_ENV=dev`. Never commit `.env`.
3. Run, in order, and capture the output of each:
   - `npm run migrate:up` (expect `Applied 0001`, or `No pending migrations` if already applied)
   - `npm run migrate:status` (expect `[x] 0001 jobs`)
   - `npm run jobs:enqueue-diagnostic` (expect `created <id>`)
   - `npm run jobs:enqueue-diagnostic` again (expect `exists <same id>`)
   - `npm run start:jobs`, wait about 5 seconds, then stop it with Ctrl+C. Expect `diagnostic job ran` exactly once, and the run log line with `outcome` `succeeded`.
4. Stop the database terminal.

If any step doesn't match, stop and report the output instead of changing code to make it pass.

## Docs to update after the code is green

- `backend/docs/tasks/task-05-job-queue.md`: in "Open follow-ups", mark items 1 and 2 done with the fix commit hash, and item 3 done with the date. Change the status line at the top to "done and reviewed; follow-ups closed".
- `backend/docs/implementation-plan.md`: in the Task 5 row, remove "2 small follow-ups open".
- `backend/docs/handoff.md`: add the new commits to the Task 5 row, and update the test count in "Check results".

## Commit sequence

1. `test(backend): job runner tick error name and daily schedule validation (red)`. Run the tests before implementing and paste the failing summary.
2. `fix(backend): log tick error name and validate daily schedule time`.
3. `docs(backend): close Task 5 follow-ups`.

Before each commit: `npx prettier --write` on the changed files, then `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e`. On Windows PowerShell, redirect test output to a file and search it (handoff gotcha 4). Then `git push`.

## Acceptance (the reviewer checks all of these)

- Both new tests exist, failed before the fix, and pass after it. All existing tests still pass.
- The tick failure log contains `errorName` and no error message, stack or error object.
- Invalid daily schedules throw `RangeError` at `register()` and are not stored. Valid boundary values work.
- No other behaviour changed. The diff touches only `job-runner.ts`, `scheduler.ts`, their two spec files and the three docs.
- Lint, typecheck, unit tests, API tests and `npx prettier --check .` pass.
- Demo output pasted and matching the expected results.

## Report back with

- The three commit hashes.
- The red and green test summaries (`Tests:` lines).
- The full demo output.
- Any deviation from this brief and why.
- Open questions.
