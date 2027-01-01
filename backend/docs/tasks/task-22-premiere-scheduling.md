# Task 22: premiere days, fallback rotation, today's premiere and guarded media deletion

**FRs:** FR-013 (the daily premiere starts at 12:00 AM IST), FR-022 (only the current day's
premiere is visible to students), FR-023 (fallback when nothing is scheduled), FR-096 (individual
and bulk scheduling), FR-097 (modify, replace or cancel), FR-098 (reuse library videos), FR-105
(deletion only when not used by an active or upcoming premiere), FR-106 (deletion preserves
history), FR-115 (audit).
**Branch:** `feature/FR-096-premiere-scheduling` from up-to-date `develop`, after PR #16 (Task 18)
is merged. Stop if `develop` doesn't contain migration `0010-media`.
**Read first:**

- `AGENTS.md`;
- `backend/docs/README.md` and `backend/docs/handoff.md`, especially the access decorators
  (`RequirePermission`, `StudentAuth`, `SensitiveStaffAction`), the audit rules, and
  `Clock` / `IstCalendar`;
- `backend/docs/tasks/task-18-media-library.md` and the media module (`src/modules/media/`),
  including the `lockActiveTaxonomy` write-lock pattern;
- `docs/decisions/phase-0-client-decisions.md`.

**GitHub rules:** unchanged. Don't merge.

**Process rules:**

- Commit red tests first and paste the failing summary. Every new test must fail on a real
  assertion before the fix.
- Every read a decision depends on happens inside the transaction, with the session. Check
  `matchedCount`, `modifiedCount` and `deletedCount` on every write.
- All IST dates come from the injected `Clock` and `IstCalendar`. Never call `Date.now()` or
  `new Date()` in business logic.
- Never remove a business rule to make tests pass.
- If something is unclear, stop and ask.

## Step 0: record the owner's decisions (first commit)

In `docs/decisions/phase-0-client-decisions.md`:

1. In the "Premiere fallback" row, replace "Derived rule, pending owner confirmation:" with
   "Confirmed by the owner in chat, <today's date>:".
2. Add these rows under "Approved decisions", with the source "Owner approval in chat, <today's
   date>":

| Area                      | Decision                                                                                                                                                                                                                                                                                                             | FRs                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Changing today's premiere | Admins may replace or cancel today's premiere, and may schedule one for today. Students who are watching have their playback paused, and the app then shows the free YouTube video catalogue for them to choose from. Paid library videos are never listed (FR-025). The playback behaviour is built in Tasks 23–25. | FR-097, FR-016–021, FR-026–033 |
| Premiere visibility       | Students without an active subscription do not see today's premiere title or details.                                                                                                                                                                                                                                | FR-015, FR-022                 |

In `docs/decisions/phase-0.md`, in the "Premiere exceptions (FR-016–023)" row, add that changing
today's premiere is decided: playback pauses and the app shows the free YouTube catalogue.
Backgrounding and app restart remain open. Change nothing else.

Commit: `docs(FR-015,FR-023,FR-097): record premiere fallback, same-day change and visibility decisions`

## Out of scope

- Playback sessions, server time offset, signed URLs and progress (Task 23).
- Playback revocation on device transfer (Task 24).
- Real subscription records (Task 28). This task adds only the entitlement port with a
  deny-all default (see "Subscription gate" below). It returns metadata only, never a playable
  URL.
- Pausing devices that are watching when today's premiere changes (Tasks 23–24), and showing the
  free YouTube catalogue afterwards (Task 25). This task only records a revision so those tasks
  can detect the change.
- Thumbnails (Task 19) and deleting stored video files (Task 21). Leave
  `// TODO(Task 21): delete stored source and HLS objects (FR-105)` in the delete path.
- Backgrounding and app restart. These are still open Phase 0 decisions.
- Free YouTube videos (Task 25).

## Definitions

- **IST day:** a `YYYY-MM-DD` string that `IstCalendar.parseIstDay` accepts. "Today" is
  `istDayOf(clock.now())`.
- **Playable media:** a media asset with `processingStatus: 'ready'` and no `deletedAt`.
- **Active premiere:** today's scheduled premiere, or today's fallback pick.
- **Upcoming premiere:** a scheduled premiere day after today.

## Rules

### Scheduling (FR-096, FR-098)

- A premiere day links one IST day to one media asset. The same media asset may be scheduled on
  any number of days (FR-098).
- At most one **scheduled** premiere per IST day, enforced by a partial unique index. A second
  schedule for the same day returns `409 PREMIERE_DAY_TAKEN`.
- The media must be playable, checked inside the transaction. Otherwise
  `422 MEDIA_NOT_PLAYABLE`.
- To stop a delete from slipping in between that check and the insert, the scheduling
  transaction writes to the media document. Use the same set-and-unset write lock as
  `lockActiveTaxonomy`, or an equivalent write.
- **Date range:** from today up to 365 days ahead. Anything else returns
  `422 PREMIERE_DAY_OUT_OF_RANGE`. The 365-day limit is an engineering limit; write it in the
  handoff as adjustable.
- **Bulk:** 1–100 items, all or nothing in one transaction. Duplicate days inside one request
  return `400 VALIDATION_FAILED`. If any day is taken or any media isn't playable, nothing is
  written. Return `409 PREMIERE_DAY_TAKEN` or `422 MEDIA_NOT_PLAYABLE` with `details.days` (the
  affected IST days only, no titles).

### Replace and cancel (FR-097)

- **Replace** changes the media of a scheduled day (today or later). The new media must be
  playable. Using the same media again returns 200 and writes nothing.
- **Cancel** sets the day to `cancelled` and keeps the document as history. That day then uses the
  fallback. Cancelling an already cancelled day returns 200 and writes nothing. A day can be
  scheduled again after cancellation, which creates a new document.
- An unknown day, or a day with no scheduled or cancelled document, returns `404 NOT_FOUND`.

### Changing today's premiere (owner decision)

- Admins may create, replace or cancel **today's** premiere. Past days are history: any create,
  replace or cancel for a past day returns `409 PREMIERE_DAY_LOCKED`.
- Every change that affects what today resolves to increments a per-day `revision` number, in the
  same transaction. This covers scheduling today, replacing today's media and cancelling today.
  Tasks 23–24 use the revision to pause students who are watching. Leave
  `// TODO(Task 23/24): pause devices playing an older revision (owner decision)` at the write.
- After today's premiere is cancelled, today resolves through the fallback rules below.
- If today already has a fallback pick and an admin then schedules today, the scheduled premiere
  wins. The pick document stays and still counts for rotation, because students may have watched
  it.
- `GET /v1/premiere/today` returns the current `revision`.

### Fallback list and rotation (FR-023)

- One admin-maintained, ordered fallback list of 0–200 unique, playable media ids. Replacing the
  list checks every id inside the transaction; otherwise `422 MEDIA_NOT_PLAYABLE` with
  `details.mediaIds`. It also writes to each media document, as in scheduling.
- **One pick per IST day, the same for everyone:** the first time today's premiere is needed and
  no playable premiere is scheduled, the service picks one fallback video and stores it in
  `premiere_fallback_picks` under today's IST day. Every later request that day returns the stored
  pick, even if the list changes during the day.
- **Rotation:** take the latest earlier pick. The next video is the one after it in the current
  list, wrapping to the start. If that video is no longer in the list, use the item now at the
  stored `listIndex` (modulo the list length). If there is no earlier pick, start at position 0.
  Skip any item that isn't playable. Days on which no one needed a fallback don't advance the
  rotation.
- **Concurrency:** many students may open the app at the same moment. A unique index on the pick's
  `istDay` makes sure only one pick is stored. A request that loses the race reads the stored
  pick and returns it.
- **Scheduled but not playable:** if today's scheduled media isn't playable, treat the day as
  unscheduled and use the fallback. Log a warning with ids only.
- **Nothing playable:** if there's no playable scheduled premiere and no playable fallback item,
  return `404 PREMIERE_UNAVAILABLE` and store no pick.

### Subscription gate (FR-015, owner decision)

Students without an active subscription must not see today's premiere title or details.
Subscriptions arrive in Task 28, so:

- Add an entitlement port, for example `StudentEntitlement.hasActiveSubscription(studentId, at)`,
  provided by injection token. The default implementation **denies every student**. Leave
  `// TODO(Task 28): replace with subscription_periods lookup (FR-015)` in it.
- `GET /v1/premiere/today` checks the gate **first**, before any premiere lookup or fallback pick.
  A student who isn't entitled gets `403 SUBSCRIPTION_REQUIRED`. This happens even when nothing is
  playable, so the response doesn't reveal whether a premiere exists, and no pick is stored.
- **Local demo only:** a new config key `DEV_ENTITLE_ALL_STUDENTS` (boolean, default `false`).
  When `true`, the port allows every student. Config validation must fail at boot if it's `true`
  outside `dev` and `test`, using the same environment check as the dev seeds. Add the key in all
  four places: `testConfig()`, `scripts/export-openapi.ts`, the Docker smoke test in
  `.github/workflows/backend.yml`, and `.env.example` (as `false`). The `backend.yml` change is the
  only CI edit allowed.
- Tests inject a fake entitlement; they don't rely on the config flag except in the config test.

### Today's premiere for students (FR-013, FR-022)

- The IST day switches exactly at 00:00:00.000 IST (18:30:00.000 UTC on the previous day).
- No route, parameter or response field may reveal another day's premiere. The endpoint accepts
  no query parameters; any parameter returns `400 VALIDATION_FAILED`.

### Guarded deletion (FR-105, FR-106)

- `DELETE /v1/admin/media/:id` is blocked, inside the transaction, when the media is:
  - scheduled on today or any future day: `409 MEDIA_IN_USE`, with `details.days`;
  - today's fallback pick: `409 MEDIA_IN_USE`;
  - in the fallback list: `409 MEDIA_IN_FALLBACK_LIST`.
- A delete racing with a schedule, replace or fallback-list change must never leave a deleted
  media asset on an upcoming day or in the list. The media-document write described above makes
  the two transactions conflict. Prove it with a real database test.
- **Deletion keeps the record (FR-106).** Set `deletedAt` and `deletedBy`. Keep the title,
  category, difficulty, instructor and duration, so past premiere days, attendance and analytics
  can still show what was played. Past premiere days and fallback picks are never changed.
- Deleted media:
  - is hidden from `GET /v1/admin/media` by default; `includeDeleted=true` shows it;
  - still opens in `GET /v1/admin/media/:id`, with `deletedAt` in the response;
  - can't be edited: `409 MEDIA_DELETED`;
  - is never playable.
- Deleting already deleted media returns 200 and writes nothing.
- Don't touch the existing `archivedAt` field. Report it if you find any code that uses it.

## Data (migration `0011-premieres`, registered)

`premiere_days`

```
{ _id, istDay ('YYYY-MM-DD'), mediaId, status: 'scheduled' | 'cancelled',
  createdAt, createdBy, updatedAt, updatedBy, cancelledAt?, cancelledBy? }
```

`premiere_revisions`

```
{ _id: istDay, revision (int ≥ 1), updatedAt }
```

One document per IST day that has had a change. A missing document means revision `0`.

- Partial unique index on `istDay` where `status: 'scheduled'`.
- Index `{ mediaId: 1, status: 1, istDay: 1 }` for the deletion guard.
- Index `{ istDay: 1 }` for the admin range list.

`premiere_fallback` (a single document, `_id: 'default'`)

```
{ _id: 'default', mediaIds: ObjectId[], updatedAt, updatedBy }
```

`premiere_fallback_picks`

```
{ _id, istDay, mediaId, listIndex, pickedAt }
```

- Unique index on `istDay`.

`media_assets`: add optional `deletedAt` and `deletedBy`. No backfill is needed.

`up` must be safe to re-run. `down` drops the four new collections only.

## Endpoints

Admin endpoints need a staff session. Every mutation needs CSRF and an audit event in the same
transaction. Use real zod response schemas and `@ApiErrorResponses` everywhere, never `z.any()`.

| Method and path                           | Access                                                          | Notes                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/admin/premieres?from=&to=`       | `premieres.schedule`                                            | `from` and `to` are IST days. The range is at most 92 days. Default: today plus 30 days. `includeCancelled` defaults to `false`. Items: istDay, status, media `{id, title, processingStatus, deleted}`. Admins may see future days.                                                                     |
| `POST /v1/admin/premieres`                | `premieres.schedule`                                            | `{ istDay, mediaId }` returns 201                                                                                                                                                                                                                                                                       |
| `POST /v1/admin/premieres/bulk`           | `premieres.schedule`                                            | `{ items: [{ istDay, mediaId }] }` (1–100) returns 201 with the created days                                                                                                                                                                                                                            |
| `PATCH /v1/admin/premieres/:istDay`       | `premieres.schedule`                                            | `{ mediaId }` (replace)                                                                                                                                                                                                                                                                                 |
| `POST /v1/admin/premieres/:istDay/cancel` | `premieres.schedule`                                            | Cancel                                                                                                                                                                                                                                                                                                  |
| `GET /v1/admin/premieres/fallback`        | `premieres.schedule`                                            | The ordered list with media `{id, title, processingStatus}`, plus today's pick if there is one                                                                                                                                                                                                          |
| `PUT /v1/admin/premieres/fallback`        | `premieres.schedule`                                            | `{ mediaIds: [...] }` replaces the whole list. The same list returns 200 and writes nothing.                                                                                                                                                                                                            |
| `DELETE /v1/admin/media/:id`              | `media.manage` and `@SensitiveStaffAction()` (`X-Reauth-Token`) | Guarded deletion                                                                                                                                                                                                                                                                                        |
| `GET /v1/premiere/today`                  | `@StudentAuth()` and the subscription gate                      | `{ istDay, revision, source: 'scheduled' \| 'fallback', endsAt (next IST midnight, ISO), media: { id, title, description, category: {name}, difficulty: {name}, instructorName, durationSeconds? } }`. No URL. Not entitled: `403 SUBSCRIPTION_REQUIRED`. Nothing playable: `404 PREMIERE_UNAVAILABLE`. |

- An invalid `istDay` in a path returns `404 NOT_FOUND`. An invalid media id in a body returns
  `422 MEDIA_NOT_PLAYABLE` and never reaches a lookup (use `parseObjectId`).
- An unknown query or body field returns `400 VALIDATION_FAILED`.
- `premieres.schedule` already exists in `PERMISSION_CATALOGUE`; add no new permission.

## Audit actions (add them to `AuditAction`)

```
premiere.schedule   premiere.replace   premiere.cancel   premiere_fallback.update   media.delete
```

- Bulk scheduling writes one `premiere.schedule` event per created day, all in the same
  transaction.
- Metadata: ids, `istDay`, the old and new `mediaId` for replace, and the list length for
  fallback updates. Never titles or descriptions.
- Fallback picks are system actions: no audit event. The pick document is the record.

## Dev seed (`npm run dev:seed-premiere`)

- Runs only in `dev` and `test`; otherwise it refuses.
- Needs `dev:seed-media` to have run first. If the DEV PLACEHOLDER media is missing, it stops
  with a clear message.
- Marks only the DEV PLACEHOLDER media as `ready`, with `durationSeconds: 600`, by a direct
  repository write. Note in the handoff that Task 21 owns the real `ready` transition.
- Through the services, with the `cli` actor: sets the fallback list to the three placeholders
  and schedules tomorrow and the day after.
- It is idempotent and returns the real counts of what it created.

## Coverage

Add a 90% threshold for the new premiere module directory.

## Required tests (names include FR ids)

1. **FR-096:**
   - schedule a day;
   - a taken day returns 409;
   - non-playable, deleted or unknown media returns 422;
   - the date range limits (yesterday returns `409 PREMIERE_DAY_LOCKED`; today and 365 days
     ahead are accepted; 366 days ahead returns 422);
   - bulk all-or-nothing, including a conflict on the last item writing nothing;
   - duplicate days in one bulk request return 400.
2. **FR-098:** the same media scheduled on several days, and also in the fallback list.
3. **FR-097:**
   - replace a future day and today, and a replace with the same media writes nothing;
   - cancel a future day and today, and a repeated cancel writes nothing;
   - re-schedule a cancelled day;
   - past days return `409 PREMIERE_DAY_LOCKED` for create, replace and cancel;
   - each change to today increments `revision` exactly once, a no-op doesn't, and a change to a
     future day doesn't touch today's revision;
   - cancelling today makes today resolve to the fallback;
   - scheduling today after a fallback pick makes today resolve to the scheduled premiere, and
     the pick still counts for the next day's rotation.
4. **FR-015 gate:**
   - with the default deny-all port, every student gets `403 SUBSCRIPTION_REQUIRED`, including
     when nothing is playable, and no pick is stored;
   - with an allowing fake, the normal responses are returned;
   - config boot fails when `DEV_ENTITLE_ALL_STUDENTS=true` outside `dev` and `test`, and the flag
     allows every student in `dev`.
5. **FR-013 / FR-022 (`FixedClock`):**
   - at 23:59:59.999 IST the endpoint returns that day's premiere;
   - at 00:00:00.000 IST it returns the next day's premiere;
   - tomorrow's premiere never appears today;
   - any query parameter returns 400;
   - `endsAt` is the next IST midnight;
   - the response has no URL.
6. **FR-023 rotation:**
   - with no schedule, day 1 picks position 0;
   - over several days the picks rotate in list order and wrap at the end;
   - a day nobody opened doesn't advance the rotation;
   - removing the last-picked item from the list uses the stored `listIndex`;
   - non-playable items are skipped;
   - changing the list mid-day doesn't change today's pick;
   - a scheduled day doesn't advance the rotation;
   - scheduled but non-playable media falls back;
   - nothing playable returns `404 PREMIERE_UNAVAILABLE` and stores no pick.
7. **FR-023 concurrency:** at least 20 parallel `GET /v1/premiere/today` requests against a real
   database store exactly one pick, and every response has the same media id.
8. **FR-105:**
   - deletion is blocked for today's premiere, an upcoming premiere, today's fallback pick and a
     fallback-list member;
   - deletion is allowed when the media was only used on past days or in past picks;
   - `X-Reauth-Token` is required;
   - a delete racing with a schedule, using a real database and a repository hook, never leaves
     deleted media scheduled.
9. **FR-106:** after deletion, past premiere days and picks still point to the media; detail
   still shows the metadata with `deletedAt`; the default list hides it and
   `includeDeleted=true` shows it; edit returns 409; repeat delete writes nothing.
10. **FR-115:** each mutation writes exactly the expected audit events with ids only. A failure
    rolls back both the change and its events, including in bulk.
11. **Access:**
    - admin routes: no session returns 401, missing permission returns 403, a mutation without
      CSRF returns 403;
    - student route: no student session returns 401, and a suspended or pending-deletion account
      is rejected as in Task 14;
    - no student route lists or reveals other days.
12. No titles or descriptions in logs.
13. **Migration 0011:** the indexes exist, including the partial unique index; `up` re-runs
    cleanly; the registry up and down test passes.
14. **Dev seed:** works once, a second run creates nothing, it refuses outside `dev` and `test`,
    and it stops if the media seed hasn't run.
15. **OpenAPI:** the routes, schemas and error codes are present, with no drift.

## Manual demo (user)

```powershell
npm run migrate:up
npm run dev:seed-media
npm run dev:seed-premiere
npm run start:api      # another window, with DEV_ENTITLE_ALL_STUDENTS=false
# Student: GET /v1/premiere/today -> 403 SUBSCRIPTION_REQUIRED
# Restart the API with DEV_ENTITLE_ALL_STUDENTS=true in .env (dev only)
# Staff: GET /v1/admin/premieres -> tomorrow and the day after are scheduled
# Staff: GET /v1/admin/premieres/fallback -> 3 items
# Student: GET /v1/premiere/today -> source 'fallback', same media on repeated calls
# Staff: POST /v1/admin/premieres { istDay: today, mediaId } -> 201
# Student: GET /v1/premiere/today -> source 'scheduled', revision increased
# Staff: DELETE /v1/admin/media/<a fallback item> -> 409 MEDIA_IN_FALLBACK_LIST
npm run audit:verify
# Set DEV_ENTITLE_ALL_STUDENTS back to false
```

Write these steps, including the `curl.exe` sequences for a staff session (cookie, CSRF and
re-auth token) and a student session, into `local-development.md` under
"Premieres (Task 22)".

## Docs

- `handoff.md`: the premiere module, same-day changes and the `revision` contract for Tasks 23–24,
  the entitlement port, its deny-all default and the dev-only flag, the rotation algorithm, the
  "scheduled but not playable" rule, deletion tombstones, the dev seed's direct `ready` write,
  the engineering limits (365 days, 100 bulk items, 200 fallback items, 92-day range), the new
  audit actions, and updated "What exists", test counts and coverage.
- `implementation-plan.md`: Task 22 → ✅. Remove "premiere fallback (FR-023)" from the open
  decisions. In Tasks 23 and 24, note that they must pause devices playing an older revision and
  point the app to the free YouTube catalogue (Task 25). In Task 28, note that it replaces the
  deny-all entitlement port.

## Commits

1. `docs(FR-015,FR-023,FR-097): record premiere fallback, same-day change and visibility decisions`
2. `docs(FR-096,FR-097,FR-105): Task 22 brief` (this file)
3. `test(FR-013,FR-022,FR-023,FR-096,FR-097,FR-098,FR-105,FR-106): premiere days, fallback and guarded deletion (red)`.
   Paste the failing summary.
4. `feat(FR-013,FR-022,FR-023,FR-096,FR-097,FR-098): premiere scheduling, fallback rotation and today's premiere`
5. `feat(FR-105,FR-106): guarded media deletion with preserved history`
6. `feat(FR-096): dev premiere seed`
7. `docs(FR-096,FR-023,FR-105): Task 22 handoff, local guide and plan`

Before each commit, run exactly what CI runs:

- prettier on the whole backend;
- lint and typecheck;
- `npm test`, `npm run test:e2e` and `npm run test:cov` (report global, media and premiere
  coverage);
- `npm run openapi:export` with no drift;
- `gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`

Don't change any Jest config or timeout.

## PR

Title: `feat(FR-013,FR-022,FR-023,FR-096,FR-097,FR-098,FR-105,FR-106): premiere scheduling, fallback and guarded deletion (Task 22)`.

Include the `AGENTS.md` §8 fields, security impact **medium** (a student-facing read, and
permanent deletion), and this checklist:

- every admin route needs its permission, and every mutation needs CSRF;
- media deletion needs `X-Reauth-Token`;
- an audit event in the same transaction as each change, with no text in the metadata;
- every playable, taken and in-use check happens inside the transaction;
- the student route reveals today only and returns no URL;
- the subscription gate runs before any premiere lookup and denies everyone by default;
- `DEV_ENTITLE_ALL_STUDENTS` can't be enabled outside `dev` and `test`;
- the fallback pick is unique per IST day under concurrency;
- deletion keeps history.

If GitHub returns 403, give the compare URL, title and full body. Wait for `backend-ci` and `scan`
to pass. Don't merge.

## Report back with

- branch, commit hashes and PR URL;
- red and green `Tests:` lines;
- coverage (global, media and premieres);
- CI links;
- deviations;
- open questions.
