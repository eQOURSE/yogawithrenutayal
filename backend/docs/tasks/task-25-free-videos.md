# Task 25: free YouTube video catalogue

**FRs:** FR-026 (open to all registered students, including expired subscribers), FR-027
(available until unpublished or removed), FR-028 (dedicated section with search and category
filters), FR-029 (latest first), FR-030 (player controls), FR-031 (always start from the
beginning), FR-032 (no attendance, streaks or analytics), FR-033 (separate from paid videos),
FR-099 (unpublish and republish), FR-107 (adaptive quality), FR-115 (audit).
**Branch:** `feature/FR-026-free-videos` from up-to-date `develop`, after the
`chore/FR-096-premiere-coverage-gate` PR is merged. Stop if `develop` still contains
`backend/scripts/check-premiere-coverage.ts`.
**Read first:**

- `AGENTS.md`;
- `backend/docs/README.md` and `backend/docs/handoff.md`, especially the access decorators
  (`RequirePermission`, `StudentAuth`, `SensitiveStaffAction`), the audit rules and the config
  rules;
- `backend/docs/tasks/task-18-media-library.md` and `src/modules/media/`, the closest pattern,
  including `lockActiveTaxonomy`;
- `backend/docs/tasks/task-22-premiere-scheduling.md` for guarded deletion with re-auth;
- `src/platform/firebase/` for the port-and-adapter pattern at an external boundary;
- `docs/decisions/phase-0-client-decisions.md`.

**GitHub rules:** unchanged. Don't merge.

**Process rules:**

- Commit red tests first and paste the failing summary. Every new test must fail on a real
  assertion before the fix.
- Every read a decision depends on happens inside the transaction, with the session. Check
  `matchedCount`, `modifiedCount` and `deletedCount` on every write.
- Never make a network call inside a transaction.
- Use the injected `Clock`. Never call `Date.now()` or `new Date()` in business logic.
- Tests never call YouTube. Use a fake at the port.
- Never remove a business rule to make tests pass.
- If something is unclear, stop and ask.

## Step 0: record the owner's decisions (first commit)

Add these rows to `docs/decisions/phase-0-client-decisions.md` under "Approved decisions", with
the source "Owner approval in chat, <today's date>". Change nothing else.

| Area                     | Decision                                                                                                                                                                                                | FRs            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Adding a free video      | The admin pastes a YouTube link and either types the title and description, or fetches them from YouTube and edits them before saving. Fetching uses a YouTube Data API key; manual entry always works. | FR-028, FR-099 |
| Free-video categories    | Free videos use the same category list as paid videos. The two video collections stay separate.                                                                                                         | FR-028, FR-033 |
| "Latest first"           | Order by when the admin added the video to the app.                                                                                                                                                     | FR-029         |
| Removing free videos     | Admins can unpublish, republish and permanently delete. Deletion is recorded in the audit log.                                                                                                          | FR-027, FR-099 |
| Free-video search        | Search covers the title and the description.                                                                                                                                                            | FR-028         |
| YouTube video visibility | Free videos must be public or unlisted on YouTube so they play in the app. The owner accepts that anyone with the link can watch them outside the app.                                                  | FR-026         |

Commit: `docs(FR-026,FR-028,FR-099): record free-video decisions`

## Out of scope

- Anything that plays the video. The app uses the YouTube player with the stored video id. Its
  controls already meet FR-030 and FR-107 (decided in Task 18, step 0).
- Progress, resume, attendance, streaks or analytics for free videos (FR-031, FR-032). Store
  nothing about who watched what.
- Sending the app to this catalogue when a premiere is paused (Tasks 23–24). They link to the
  student list endpoint below.
- Difficulty levels. FR-028 asks for category filters only.
- Thumbnails stored by us. The app uses YouTube's thumbnail for the video id.

## YouTube links

Accept only these hosts, over `https`: `youtube.com`, `www.youtube.com`, `m.youtube.com` and
`youtu.be`. Accepted forms:

- `/watch?v=<id>` (other query parameters are ignored);
- `youtu.be/<id>`;
- `/shorts/<id>` and `/embed/<id>`.

The id must match `^[A-Za-z0-9_-]{11}$`. Anything else returns `422 YOUTUBE_URL_INVALID`.
Store only the video id, never the URL. The backend never fetches the URL itself.

## YouTube metadata lookup (optional key)

- Add a port, for example `YouTubeMetadataClient.lookup(videoId)`, in `src/platform/youtube/`,
  with an adapter for the YouTube Data API v3 `videos.list` call
  (`part=snippet,contentDetails,status`). Check the official API docs before writing the
  adapter; don't guess field names.
- Send the key in the `X-Goog-Api-Key` header, never in the URL. Never log the key, the request
  URL with query, or YouTube's response body.
- Timeout of 5 seconds through `AbortSignal.timeout`. No retries.
- Map the result:
  - no item: `422 YOUTUBE_VIDEO_NOT_FOUND`;
  - `status.privacyStatus` is `private`, or `status.embeddable` is `false`:
    `422 YOUTUBE_VIDEO_NOT_EMBEDDABLE`;
  - otherwise return the title, description and duration (ISO 8601 `contentDetails.duration`
    converted to seconds; leave it out if it can't be parsed).
- Titles longer than 150 characters and descriptions longer than 5000 are cut to fit, and
  control characters are stripped, so the admin can save the result without editing it.
- No key configured: `503 YOUTUBE_LOOKUP_UNAVAILABLE`. A network error, timeout or non-2xx reply:
  `502 YOUTUBE_LOOKUP_FAILED`. Log a warning with the status code only.
- Lookup is a preview. It writes nothing and records no audit event. Creating a video never
  calls YouTube, so manual entry works with or without a key.

**Config:** a new **optional** key `YOUTUBE_API_KEY`. An empty string counts as not set. Add it
to `testConfig()` (unset) and to `.env.example` (empty, with a comment that it's optional and
local only). It isn't required, so the OpenAPI export script and the Docker smoke test don't
change. Add no CI edits.

## Rules

- **Categories (FR-028, FR-033):** a free video needs an **active** category from
  `video_categories`, checked inside the transaction with the same write-lock as media
  (`lockActiveTaxonomy`). Otherwise `422 CATEGORY_NOT_FOUND`. Deactivating a category doesn't
  hide existing free videos; it only removes the category from pickers and from the student
  category filter.
- **Duplicates:** one document per YouTube video id. A second one returns
  `409 FREE_VIDEO_DUPLICATE`, enforced by a unique index.
- **Create** saves the video as `unpublished`. The admin publishes it in a separate step. Write
  this in the handoff as an engineering default.
- **Edit** changes the title, description, categoryId and durationSeconds only. To change the
  YouTube video, delete and add again. A no-op returns 200 and writes nothing.
- **Publish and unpublish (FR-099):** idempotent; repeating the current state returns 200 and
  writes no audit event. `publishedAt` records the latest publish.
- **Order (FR-029):** newest `createdAt` first, then `_id`. Republishing doesn't move a video.
- **Delete (FR-027):** permanent `deleteOne`, after which the same YouTube id can be added again.
  Needs `@SensitiveStaffAction()` (`X-Reauth-Token`), like media deletion. Deleting an unknown or
  already deleted id returns `404 NOT_FOUND`.
- Text fields: control characters removed (except `\n` and `\t` in descriptions), trimmed.
  Title 3–150, description 0–5000. Markdown is stored as text.

## Data (migration `0012-free-videos`, registered)

`free_videos`

```
{ _id, youtubeVideoId, title, description, categoryId, durationSeconds?,
  status: 'published' | 'unpublished', publishedAt?,
  createdAt, createdBy, updatedAt, updatedBy }
```

Indexes:

- unique `{ youtubeVideoId: 1 }`;
- `{ status: 1, createdAt: -1, _id: -1 }`;
- `{ categoryId: 1, status: 1, createdAt: -1 }`;
- a text index on `title` (weight 10) and `description` (weight 1).

`up` must be safe to re-run. `down` drops `free_videos` only.

## Endpoints

Admin endpoints need `@RequirePermission('free-videos.manage')`, which already exists in
`PERMISSION_CATALOGUE`. Every mutation needs CSRF and an audit event in the same transaction.
Use real zod response schemas and `@ApiErrorResponses` everywhere, never `z.any()`.

| Method and path                            | Access                                             | Notes                                                                                                                                                                                   |
| ------------------------------------------ | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/admin/free-videos/lookup`        | `free-videos.manage`                               | `{ youtubeUrl }` returns `{ youtubeVideoId, title, description, durationSeconds? }`. CSRF required. No audit.                                                                           |
| `GET /v1/admin/free-videos`                | `free-videos.manage`                               | Cursor-paginated (limit 1–100, default 25), latest first. Filters: `status`, `categoryId`, `q` (2–100). Items without the description.                                                  |
| `GET /v1/admin/free-videos/:id`            | `free-videos.manage`                               | Full detail                                                                                                                                                                             |
| `POST /v1/admin/free-videos`               | `free-videos.manage`                               | `{ youtubeUrl, title, description, categoryId, durationSeconds? }` returns 201, status `unpublished`                                                                                    |
| `PATCH /v1/admin/free-videos/:id`          | `free-videos.manage`                               | Edit                                                                                                                                                                                    |
| `POST /v1/admin/free-videos/:id/publish`   | `free-videos.manage`                               | Idempotent                                                                                                                                                                              |
| `POST /v1/admin/free-videos/:id/unpublish` | `free-videos.manage`                               | Idempotent                                                                                                                                                                              |
| `DELETE /v1/admin/free-videos/:id`         | `free-videos.manage` and `@SensitiveStaffAction()` | Permanent; returns 204                                                                                                                                                                  |
| `GET /v1/free-videos`                      | `@StudentAuth()`, no subscription gate             | Published only. Cursor-paginated (limit 1–50, default 20), latest first. Filters: `categoryId`, `q` (2–100). Items: id, youtubeVideoId, title, category `{id, name}`, durationSeconds?. |
| `GET /v1/free-videos/:id`                  | `@StudentAuth()`                                   | Published only, with the description. Unpublished or unknown: `404 NOT_FOUND`.                                                                                                          |
| `GET /v1/free-videos/categories`           | `@StudentAuth()`                                   | Active categories that have at least one published free video, ordered by `order`, then name. Items: `{ id, name }`.                                                                    |

- An invalid id (use `parseObjectId`) returns `404 NOT_FOUND`. An unknown query or body field, or
  a bad cursor, returns `400 VALIDATION_FAILED`.
- When `q` is given, results stay in latest-first order; don't sort by text score, so cursor
  paging stays stable.
- `StudentAuth` already rejects suspended, blocked and pending-deletion accounts (Task 14). Don't
  add the premiere subscription gate (FR-026).
- Paid media must never appear in any `/v1/free-videos` response (FR-033).

## Audit actions (add them to `AuditAction`)

```
free_video.create  free_video.update  free_video.publish  free_video.unpublish  free_video.delete
```

Metadata: the free-video id, `youtubeVideoId` (create and delete only), `categoryId`, and
`changedFields` for updates. Never titles or descriptions.

## Dev seed (`npm run dev:seed-free-videos`)

- Runs only in `dev` and `test`; otherwise it refuses.
- Needs `dev:seed-media` to have run first, for the categories. If they're missing, it stops with
  a clear message.
- Through the services, with the `cli` actor: creates and publishes 3 free videos marked
  "DEV PLACEHOLDER", one per seeded category, with fake but valid ids (`devPlace001`,
  `devPlace002`, `devPlace003`). They don't play; they exist for API demos.
- Idempotent, and returns the real counts of what it created.

## Coverage

Add 90% thresholds in `backend/jest.cov.config.js` for the new free-videos module directory and
for `src/platform/youtube/`. These threshold entries are the only Jest config changes allowed.

## Required tests (names include FR ids)

1. **YouTube links:** every accepted form gives the same id; wrong host, `http`, a missing or
   malformed id, and extra path segments return `422 YOUTUBE_URL_INVALID`.
2. **Lookup (fake client and adapter unit tests):**
   - a public video returns the trimmed metadata and parsed duration;
   - not found, private and not embeddable map to their codes;
   - no key returns 503 and the adapter is never called;
   - timeout, network error and non-2xx return 502;
   - the key is sent only in the header, and it never appears in logs;
   - lookup writes nothing and records no audit event.
3. **FR-099 and FR-027:** create (unpublished), publish, unpublish, republish, idempotent repeats
   with no audit event, edit each field, a no-op writes nothing, delete with re-auth, delete
   without `X-Reauth-Token` returns 401, a deleted id can be added again.
4. **FR-028 / FR-033:** an inactive or unknown category returns 422; a deactivated category keeps
   existing videos visible but leaves the student category filter; duplicates return 409;
   no paid media ever appears in student responses.
5. **Race:** deactivating a category while creating a free video with it never leaves a video
   created against an inactive category. Use a real database and a repository hook.
6. **FR-028 search:** `q` matches words in the title and in the description, combines with
   `categoryId`, and keeps latest-first order across cursor pages without gaps or duplicates.
7. **FR-029:** latest first by `createdAt`; republishing doesn't change the order.
8. **FR-026:** a student with no subscription (the deny-all entitlement from Task 22) can list
   and open published videos; unpublished videos are hidden in list and detail; suspended,
   blocked and pending-deletion students are rejected; no session returns 401.
9. **FR-031 / FR-032:** no route records progress or views for free videos, and the student
   requests write nothing to the database.
10. **FR-115:** each mutation writes exactly one audit event with ids only. A failure rolls back
    both the change and the event.
11. **Access:** admin routes without a session return 401, without `free-videos.manage` return
    403, and mutations without CSRF return 403.
12. No titles, descriptions or the API key in logs.
13. **Config:** `YOUTUBE_API_KEY` is optional, and an empty string counts as unset.
14. **Migration 0012:** the indexes exist, including the unique and text indexes; `up` re-runs
    cleanly; the registry up and down test passes.
15. **Dev seed:** works once, a second run creates nothing, it refuses outside `dev` and `test`,
    and it stops if the media seed hasn't run.
16. **OpenAPI:** the routes, schemas and error codes are present, with no drift.

## Manual demo (user)

```powershell
npm run migrate:up
npm run dev:seed-media
npm run dev:seed-free-videos
npm run start:api      # another window
# Student: GET /v1/free-videos -> 3 items, newest first
# Student: GET /v1/free-videos?q=placeholder -> matches
# Student: GET /v1/free-videos/categories -> 3 categories
# Staff: POST /v1/admin/free-videos/<id>/unpublish -> the student list shows 2 items
# Staff (only if YOUTUBE_API_KEY is set): POST /v1/admin/free-videos/lookup with a public video link
npm run audit:verify
```

Write these steps, including the `curl.exe` sequences for a staff session (cookie, CSRF and
re-auth token) and a student session, into `local-development.md` under
"Free videos (Task 25)". Also add a short "YouTube API key (optional)" section:

1. In Google Cloud Console, open the Firebase project `yogawithrenutayal`.
2. Enable "YouTube Data API v3".
3. Create an API key under "Credentials" and restrict it to "YouTube Data API v3" only.
4. Put it in `backend/.env` as `YOUTUBE_API_KEY`. Never commit it. Staging and production keys
   come from the secret manager in Task 7.

## Docs

- `handoff.md`: the free-videos module, the link rules, the optional lookup and its error codes,
  the create-as-unpublished default, permanent deletion, the shared categories, the student
  endpoints Tasks 23–24 link to, the new audit actions, and updated "What exists", test counts
  and coverage.
- `implementation-plan.md`: Task 25 → ✅.

## Commits

1. `docs(FR-026,FR-028,FR-099): record free-video decisions`
2. `docs(FR-026,FR-028,FR-099): Task 25 brief` (this file)
3. `test(FR-026,FR-027,FR-028,FR-029,FR-031,FR-032,FR-033,FR-099): free YouTube video catalogue (red)`.
   Paste the failing summary.
4. `feat(FR-026,FR-027,FR-028,FR-029,FR-033,FR-099): free YouTube video catalogue`
5. `feat(FR-028): optional YouTube metadata lookup`
6. `feat(FR-026): dev free-video seed`
7. `docs(FR-026,FR-028,FR-099): Task 25 handoff, local guide and plan`

Before each commit, run exactly what CI runs:

- prettier on the whole backend;
- lint and typecheck;
- `npm test`, `npm run test:e2e` and `npm run test:cov` (report global, free-videos and youtube
  coverage);
- `npm run openapi:export` with no drift;
- `gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`

Don't change any Jest timeout or other config besides the two threshold entries.

## PR

Title: `feat(FR-026,FR-027,FR-028,FR-029,FR-033,FR-099): free YouTube video catalogue (Task 25)`.

Include the `AGENTS.md` §8 fields, security impact **medium** (a new student-facing list, an
outbound call with an API key, and permanent deletion), and this checklist:

- every admin route needs `free-videos.manage`, and every mutation needs CSRF;
- deletion needs `X-Reauth-Token`;
- an audit event in the same transaction as each change, with no text in the metadata;
- the active category is checked inside the transaction;
- students see published free videos only, and never paid media;
- no network call inside a transaction;
- the API key is sent in a header and never logged;
- no student progress or views are stored.

If GitHub returns 403, give the compare URL, title and full body. Don't merge.

## Report back with

- branch, commit hashes and PR URL;
- red and green `Tests:` lines;
- coverage (global, free videos and youtube);
- CI links;
- deviations;
- open questions.
