# Task 18: video categories, difficulty levels and media library metadata

**FRs:** FR-093 (admin-managed permanent library of streaming videos), FR-094 (video metadata:
title, description, thumbnail, yoga category, difficulty level, instructor name), FR-095 (admin can
create, edit and deactivate categories and difficulty levels), FR-098 (library videos can be reused
without re-uploading), FR-115 (audit).
**Branch:** `feature/FR-093-media-library` from up-to-date `develop`.
**Read first:**

- `AGENTS.md`;
- `backend/docs/README.md`;
- `backend/docs/handoff.md`, especially the access decorators, the audit rules and the
  feature-module job pattern;
- `backend/docs/backend-architecture.md` ("Video upload and delivery");
- `backend/docs/tasks/task-12-faqs-policies.md`, the closest pattern to copy;
- `docs/decisions/phase-0-client-decisions.md`.

**GitHub rules:** unchanged.

**Process rules:**

- Commit red tests first and paste the failing summary. Every new test must fail on a real
  assertion before the fix.
- Every read a decision depends on happens inside the transaction, with the session. Check
  `matchedCount` and `deletedCount` on every write.
- Never remove a business rule to make tests pass.
- If something is unclear, stop and ask.

## Step 0: record the owner's Phase 2 decisions (first commit)

Add these rows to `docs/decisions/phase-0-client-decisions.md` under "Approved decisions", with
the source "Owner approval in chat, <today's date>". Change nothing else.

| Area                   | Decision                                                                                                                                                                                                                                                                                                            | FRs                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Premiere fallback      | When no premiere is scheduled for an IST day, play the next video from an admin-maintained fallback list, rotating in list order. Derived rule, pending owner confirmation: the fallback video is chosen once per IST day, the first time it is needed, and is the same for every student that day.                 | FR-023                 |
| No playable video      | If neither a scheduled premiere nor a playable fallback video exists, the API returns `PREMIERE_UNAVAILABLE` and the app shows a "today's session isn't available" message.                                                                                                                                         | FR-023                 |
| Device-transfer cutoff | Target: immediate. The backend revokes the old device's playback authorisation at the moment of the new sign-in. The app stops playback as soon as it receives or detects revocation. Video already buffered on the old device may play until then, so the observed cutoff is measured in the Phase 0 device tests. | FR-003, FR-015, FR-021 |
| Free-video controls    | The YouTube player's seek, playback speed and quality controls meet FR-030 and FR-107.                                                                                                                                                                                                                              | FR-026–033, FR-107     |

Also, in `docs/decisions/phase-0.md`, mark these open-decision rows as decided, with a link to the
file above:

- "Premiere exceptions (FR-016–023)": fallback and no-video are decided. Backgrounding, app
  restart and mid-playback replacement are still open.
- "Playback authorisation": the cutoff target is decided; credential lifetime and refresh are
  still open.

Change only those rows.

Commit: `docs(FR-023,FR-030): record Phase 2 premiere and free-video decisions`

## Out of scope

- **Thumbnails.** Image upload needs object storage, and the local storage decision is still open.
  Store no thumbnail field yet. Leave `// TODO(Task 19): thumbnail upload via object storage
(FR-094)` in the media service. Task 19 adds thumbnails alongside video upload.
- Video upload, encoding and statuses other than `awaiting_upload` (Tasks 19–21).
- Premiere scheduling, the fallback list and guarded deletion (Task 22).
- Free YouTube videos (Task 25). They live in a **separate** collection; FR-033 says the
  collections stay separate.
- Anything student-facing. Paid library videos are never listed to students (FR-025), so no public
  routes.

## Data (migration `0010-media`, registered)

`video_categories`

```
{ _id, name (2–60), nameKey (lowercase, trimmed), order (int ≥ 0), status: 'active' | 'inactive',
  createdAt, updatedAt }
```

Unique index on `nameKey`.

`difficulty_levels`

```
{ _id, name (2–40), nameKey, order (int ≥ 0), status: 'active' | 'inactive', createdAt, updatedAt }
```

Unique index on `nameKey`.

`media_assets`

```
{ _id, title (3–150), description (0–5000, Markdown text), categoryId, difficultyId,
  instructorName (2–100), durationSeconds? (set by Task 21),
  processingStatus: 'awaiting_upload' | 'uploading' | 'processing' | 'ready' | 'failed',
  archivedAt?, createdAt, updatedAt, createdBy (staffId) }
```

Indexes: `{ processingStatus: 1, createdAt: -1 }`, `{ categoryId: 1 }`, `{ difficultyId: 1 }`, and a
text index on `title` for admin search.

- Task 18 writes only `awaiting_upload`. Write in the handoff that the other statuses belong to
  Tasks 19–21 (FR-103).
- `up` must be safe to re-run; `down` drops the three collections.

## Rules

- **Deactivating** a category or difficulty level hides it from the "create" and "edit" pickers
  only. Existing videos keep their reference and stay valid; it changes no media asset. Deactivate
  and reactivate are idempotent: repeating the same state succeeds and writes no audit event.
- **Creating or editing** a media asset requires an **active** category and difficulty level,
  checked inside the transaction. Otherwise `422 CATEGORY_NOT_FOUND` or
  `422 DIFFICULTY_NOT_FOUND`.
- Text fields have control characters removed (except `\n` and `\t` in descriptions) and are
  trimmed. Markdown is stored as text; nothing is rendered on the server.
- **No delete endpoint** in this task. Guarded deletion is Task 22 (FR-105, FR-106).
- **Reuse (FR-098):** a media asset is a library item that Task 22 can schedule on any number of
  days. Nothing to build now beyond a stable id. Write this in the handoff.

## Admin endpoints

Every endpoint needs `@RequirePermission('media.manage')`. Every mutation needs CSRF and an audit
event in the same transaction. Use real zod response schemas and `@ApiErrorResponses` everywhere,
never `z.any()`.

| Method and path                                                                                             | Notes                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/admin/video-categories` · `POST` · `PATCH /:id` · `POST /:id/deactivate` · `POST /:id/reactivate`  | Duplicate names (case-insensitive) give `409 CATEGORY_NAME_TAKEN`                                                                                                                                                                                                                                       |
| `GET /v1/admin/difficulty-levels` · `POST` · `PATCH /:id` · `POST /:id/deactivate` · `POST /:id/reactivate` | Duplicate names give `409 DIFFICULTY_NAME_TAKEN`                                                                                                                                                                                                                                                        |
| `GET /v1/admin/media`                                                                                       | Cursor-paginated (limit 1–100, default 25), newest first. Filters: `categoryId`, `difficultyId`, `processingStatus`, and `q` (2–100 characters, using the text index). Items: id, title, category `{id, name}`, difficulty `{id, name}`, instructorName, processingStatus, durationSeconds?, createdAt. |
| `GET /v1/admin/media/:id`                                                                                   | Full detail, including the description                                                                                                                                                                                                                                                                  |
| `POST /v1/admin/media`                                                                                      | Create with status `awaiting_upload`                                                                                                                                                                                                                                                                    |
| `PATCH /v1/admin/media/:id`                                                                                 | Edit title, description, categoryId, difficultyId and instructorName only. A no-op returns 200 and writes nothing.                                                                                                                                                                                      |

An invalid id returns `404 NOT_FOUND`. An unknown query parameter or a bad cursor returns
`400 VALIDATION_FAILED`.

## Audit actions (add them to `AuditAction`)

```
video_category.create  video_category.update  video_category.deactivate  video_category.reactivate
difficulty.create      difficulty.update      difficulty.deactivate      difficulty.reactivate
media.create           media.update
```

Metadata: ids and `changedFields` (comma-joined). Never titles, names, descriptions or instructor
names.

## Dev seed (`npm run dev:seed-media`)

- Runs only in `dev` and `test`; otherwise it refuses.
- Creates 3 categories (Hatha, Vinyasa, Pranayama), 3 difficulty levels (Beginner, Intermediate,
  Advanced) and 3 media assets, all marked "DEV PLACEHOLDER".
- Goes through the services, so audit events are written with the `cli` actor.
- Is idempotent and returns the real counts of what it created.

## Coverage

Add a 90% threshold for `src/modules/media/`.

## Required tests (names include FR ids)

1. **FR-095:** category and difficulty CRUD, deactivate and reactivate, duplicate names
   case-insensitive, and an idempotent repeat that writes no audit event.
2. **FR-095:** a deactivated category or difficulty can't be used to create or edit media
   (`422`). Existing media that use it stay readable and unchanged.
3. **FR-093 / FR-094:**
   - create media, which gets `awaiting_upload`;
   - list it with every filter;
   - search by `q`;
   - cursor paging without gaps or duplicates;
   - detail;
   - edit each field;
   - a no-op writes nothing;
   - length limits;
   - control characters are stripped.
4. **FR-094:** list items don't include the description, and detail does.
5. **Race:** deactivating a category at the same moment as creating media that uses it → either
   the create fails with 422, or it succeeds and the deactivation still applies. A media asset
   with a category that was inactive at create time can never exist. Prove it with a real
   database test and a repository hook.
6. **FR-115:** each mutation writes exactly one audit event with ids only. A failure rolls back
   both the change and the event.
7. **Access:**
   - no session → 401;
   - no `media.manage` → 403;
   - a mutation without CSRF → 403;
   - no `/v1/media` route exists for students.
8. No titles, names or descriptions in logs.
9. **Migration 0010:** the indexes, including the text index, exist; `up` re-runs cleanly; the
   registry up/down test passes.
10. **Dev seed:** creates the content once, a second run creates nothing, and it refuses outside
    `dev` and `test`.
11. **OpenAPI:** the routes, schemas and errors are present, with no drift.

## Manual demo (user)

```powershell
npm run migrate:up
npm run dev:seed-media
npm run start:api      # another window
# With a staff session (dev:staff-demo prints nothing secret; use the curl steps in the guide):
# GET /v1/admin/media -> 3 items with status awaiting_upload
npm run audit:verify
```

Write these steps, including a staff `curl.exe` sequence that sends the cookie and CSRF header,
into `local-development.md` under "Media library (Task 18)".

## Docs

- `handoff.md`: the media module, the statuses owned by later tasks, the deactivation rule,
  reuse, the thumbnail TODO, the new audit actions, and updated "What exists", test counts and
  coverage.
- `implementation-plan.md`: Task 18 → ✅. Note that thumbnails moved to Task 19.

## Commits

1. `docs(FR-023,FR-030): record Phase 2 premiere and free-video decisions`
2. `docs(FR-093,FR-094,FR-095): Task 18 brief`
3. `test(FR-093,FR-094,FR-095,FR-098): video categories, difficulty levels and media metadata (red)`.
   Paste the failing summary.
4. `feat(FR-093,FR-094,FR-095,FR-098): media library metadata with categories and difficulty levels`
5. `feat(FR-093): dev media seed`
6. `docs(FR-093,FR-094,FR-095): Task 18 handoff, local guide and plan`

Before each commit, run exactly what CI runs:

- prettier on the whole backend;
- lint and typecheck;
- `npm test`, `npm run test:e2e` and `npm run test:cov` (report global and media coverage);
- `npm run openapi:export` with no drift;
- `gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`

## PR

Title: `feat(FR-093,FR-094,FR-095,FR-098): media library, categories and difficulty levels (Task 18)`.

Include the `AGENTS.md` §8 fields, security impact **low** (admin-only metadata) and this checklist:

- every route needs `media.manage`;
- CSRF on every mutation;
- an audit event in the same transaction as each change, with no text in metadata;
- active category and difficulty are checked inside the transaction;
- no student-facing routes;
- no delete path.

If GitHub returns 403, give the compare URL, title and full body. Wait for `backend-ci` and `scan`
to pass. Don't merge.

## Report back with

- branch, commit hashes and PR URL;
- red and green `Tests:` lines;
- coverage (global and media);
- CI links;
- deviations;
- open questions.
