# Task A3: premiere calendar and fallback list

**FRs:** FR-013 (premieres start at 12:00 AM IST), FR-023 (fallback list), FR-096 (single and bulk
scheduling), FR-097 (replace and cancel, including today), FR-098 (reuse videos).
**Branch:** `feature/FR-096-admin-premieres` from up-to-date `develop`, with A2 and backend Task 25a
merged. Stop if `GET /v1/admin/premieres/media-options` isn't in `docs/api/openapi.json`.
**Read first:** `README.md` in this folder, `backend/docs/tasks/task-22-premiere-scheduling.md`,
`backend/docs/tasks/task-25a-picker-endpoints.md`, `docs/decisions/phase-0-client-decisions.md`
(premiere rows), and the `/v1/admin/premieres` paths in `docs/api/openapi.json`.

All endpoints need `premieres.schedule`. None needs re-auth.

## Navigation and routes

- Registry entry `premieres`: `available: true`,
  `frIds: ["FR-013", "FR-023", "FR-096", "FR-097", "FR-098"]`, description "Schedule daily
  premieres and manage the fallback list."
- New registry entry `premiere-fallback`: label "Premiere Fallback List", route
  `/premieres/fallback`, permission `premieres.schedule`, `frIds: ["FR-023"]`.
- Routes: `/premieres` (calendar) and `/premieres/fallback`.
- In Task A2's delete error for `MEDIA_IN_FALLBACK_LIST`, add the link to `/premieres/fallback`.

## Video picker (shared)

A modal that searches `GET /v1/admin/premieres/media-options` (`q` from 2 characters, sent 300 ms
after typing stops, plus "Load more"). Each row shows title, category, difficulty and duration. It
lists only videos that can play.

Empty state: "No ready videos yet. A video can be scheduled after it's uploaded and processed."

## Calendar (`/premieres`)

- **Month grid**, Monday to Sunday, in IST. Previous and next month buttons, plus "Today".
- **Loading:** one `GET /v1/admin/premieres?from=&to=` for the month's first and last IST days.
  Offer a "Show cancelled" switch (`includeCancelled=true`).
- **Each day shows:**
  - a scheduled video's title, with a "Can't play" badge if its `processingStatus` isn't `ready` or
    it's deleted;
  - "Fallback" in muted text when nothing is scheduled;
  - "Cancelled", struck through, when "Show cancelled" is on.
- **Today** is marked "Today (IST)". **Past days** are greyed and read-only. Days more than 365
  days ahead are disabled.
- **Clicking today or a future day** opens a side panel:
  - nothing scheduled: "Schedule" opens the picker;
  - scheduled: the video, plus "Replace" (picker) and "Cancel premiere".
- **Changes to today** need an extra confirm, because students may be watching:
  - schedule or replace: "Students watching now will be paused and shown the free videos.";
  - cancel: "Today will switch to the fallback video, and students watching now will be paused."
- **Cancelling a future day:** "This day will use the fallback video."

## Bulk scheduling

A "Schedule several days" button opens a form:

- "From" and "To" IST dates plus one video create one row per day. The admin can also add, remove
  or change single rows.
- At most 100 rows, with no duplicate days (prevented in the form). Days before today or more than
  365 days ahead are rejected in the form.
- Submit is all or nothing. On `PREMIERE_DAY_TAKEN` or `MEDIA_NOT_PLAYABLE`, highlight the rows
  whose day is in `details.days`, and say "Nothing was scheduled. Fix the highlighted days, including
  these: …".

## Fallback list (`/premieres/fallback`)

- **Banner:** "Today's fallback video: <title>" when the response has `todayPick`.
- **Ordered list:** position, title and status. Rows can be moved with "Move up" and "Move down"
  buttons, and removed. "Add video" opens the picker and refuses duplicates. At most 200 videos.
- **Saving:** "Save" sends the whole list with `PUT`, and is disabled when nothing changed. "Discard"
  restores the saved list. Show "Unsaved changes" while edited.
- **Help text:** "When a day has no premiere, the next video in this list plays for everyone that
  day. Changes don't affect today's video."
- On `MEDIA_NOT_PLAYABLE`, highlight the rows whose id is in `details.mediaIds`.

## Error codes to add

- `PREMIERE_DAY_TAKEN`: "A premiere is already scheduled for this day."
- `PREMIERE_DAY_LOCKED`: "Past days can't be changed."
- `PREMIERE_DAY_OUT_OF_RANGE`: "You can schedule up to one year ahead."
- `MEDIA_NOT_PLAYABLE`: "This video isn't ready to play."

## Required tests (names include FR ids)

1. **FR-013 (`MockClock`):** at 23:59 IST the grid marks that day as today; at 00:00 IST it marks
   the next day; month boundaries follow IST, not the browser's time zone.
2. **FR-096:** schedule a day through the picker; bulk rows are generated from a range; duplicates
   and over-100 rows are blocked; conflicting days are highlighted and the message says nothing was
   scheduled.
3. **FR-097:** replace and cancel a future day; today shows the extra warnings; past days have no
   actions; the 366th day is disabled.
4. **FR-023:** add, remove, reorder and save the fallback list; Save is disabled when unchanged;
   Discard restores the list; duplicates are refused; `todayPick` banner; `MEDIA_NOT_PLAYABLE`
   highlights rows.
5. **Picker:** search query, paging, the empty state.
6. **Access:** both modules hidden without `premieres.schedule`.
7. Loading, empty and error states on each page.

## Manual check (local backend)

1. In `backend/`, run `npm run dev:seed-media` and `npm run dev:seed-premiere`.
2. The calendar shows tomorrow and the day after as scheduled, and the fallback list shows 3 videos.
3. Schedule today, replace it, then cancel it, and confirm the warnings.
4. Bulk-schedule 5 days, then try again over the same days and see the highlighted conflicts.
5. Reorder the fallback list and save.

## Commits

1. `test(FR-013,FR-023,FR-096,FR-097): admin premiere calendar and fallback list (red)`
2. `feat(FR-013,FR-096,FR-097,FR-098): admin premiere calendar with bulk scheduling`
3. `feat(FR-023): admin premiere fallback list`

PR title: `feat(FR-013,FR-023,FR-096,FR-097): admin premiere calendar and fallback list (Task A3)`.
Security impact: low.
