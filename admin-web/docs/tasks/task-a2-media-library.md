# Task A2: video library, categories and difficulty levels

**FRs:** FR-093 (library), FR-094 (video details), FR-095 (categories and difficulty levels), FR-098
(reuse), FR-105 (guarded deletion), FR-106 (history kept).
**Branch:** `feature/FR-093-admin-media-library` from up-to-date `develop` (A0 merged; A1 merged
first if possible, for the shared error codes).
**Read first:** `README.md` in this folder, `backend/docs/tasks/task-18-media-library.md`,
`backend/docs/tasks/task-22-premiere-scheduling.md` ("Guarded deletion"), and the
`/v1/admin/media`, `/v1/admin/video-categories` and `/v1/admin/difficulty-levels` paths in
`docs/api/openapi.json`.

**Out of scope:** video upload, encoding and thumbnails (backend Tasks 19–21). Show no upload button
or placeholder for them.

## Navigation and routes

All three need `media.manage`.

| Registry entry                    | Route                      | `frIds`                                                  |
| --------------------------------- | -------------------------- | -------------------------------------------------------- |
| `media-videos` (existing)         | `/media/videos`            | `FR-093`, `FR-094`, `FR-098`, `FR-105`, `FR-106`         |
| `video-categories` (new)          | `/media/categories`        | `FR-095`                                                 |
| `difficulty-levels` (new)         | `/media/difficulty-levels` | `FR-095`                                                 |

Also add `/media/videos/new` and `/media/videos/:id`. Change the `media-videos` description to
"Video details, categories and difficulty. Upload arrives in a later release."

## Categories and difficulty levels

One reusable page component, configured for each.

- **Table:** name, display order, status.
- **Create and edit modal:** name (categories 2–60 characters, difficulty levels 2–40) and order (a
  whole number from 0).
- **Deactivate and reactivate:** confirm with "It's hidden from the pickers. Videos that already use
  it keep it."
- Not re-auth actions.
- Errors to add: `DIFFICULTY_NAME_TAKEN` ("A difficulty level with this name already exists."). The
  category version already exists.

## Video list (`/media/videos`)

- **Filters**, kept in the URL: category, difficulty, processing status, search (`q`, 2–100), and a
  "Show deleted" switch (`includeDeleted=true`).
- **Columns:** title, category, difficulty, instructor, processing status, duration, date added
  (IST), and a "Deleted" badge.
- **Status labels:**
  - `awaiting_upload`: "Waiting for upload";
  - `uploading`: "Uploading";
  - `processing`: "Processing";
  - `ready`: "Ready";
  - `failed`: "Failed".
- **Duration:** `m:ss`, or `h:mm:ss` from one hour; "—" when missing.
- "Add video" opens `/media/videos/new`. Rows open the detail page. "Load more" pages.

## Create and edit form

- **Fields:**
  - title (3–150 characters);
  - description (0–5000, Markdown, with the existing `MarkdownPreview` beside it);
  - category and difficulty, each a select of **active** items only;
  - instructor name (2–100).
- **Edit sends only the changed fields.** That way an existing inactive category isn't re-checked
  unless the admin changes it. Show an inactive current value as "<name> (inactive)".
- Saving with nothing changed is disabled.
- **Errors:** `CATEGORY_NOT_FOUND` and `DIFFICULTY_NOT_FOUND` ("The selected difficulty level is no
  longer available.") mark the field; `MEDIA_DELETED` ("This video was deleted and can't be
  edited.").

## Video detail (`/media/videos/:id`)

- Every field, with the description rendered through `MarkdownPreview`, the processing status, and
  the dates (IST).
- **Deleted video:** a banner "Deleted on <IST date>. Its history is kept." Editing and deleting are
  hidden.
- **Delete** is a re-auth action:
  - confirm with "Delete this video permanently? Past premieres, attendance and reports keep its
    details.";
  - `MEDIA_IN_USE`: "This video is scheduled or playing today.", followed by the IST dates from
    `details.days` when present;
  - `MEDIA_IN_FALLBACK_LIST`: "Remove it from the premiere fallback list first." Add a link to
    `/premieres/fallback` only once that route exists (Task A3).

## Required tests (names include FR ids)

1. **FR-095:** category and difficulty create, edit, deactivate and reactivate; duplicate name
   message; name and order limits.
2. **FR-093 / FR-094:** list filters build the right query, "Show deleted" sends
   `includeDeleted=true`, status labels, duration format, paging, filters kept in the URL.
3. **Form:** limits on every field; only active categories and difficulties are offered; edit sends
   only changed fields; a no-change save is disabled; Markdown preview renders without raw HTML.
4. **FR-105:** delete needs re-auth and a confirm; `MEDIA_IN_USE` shows the days;
   `MEDIA_IN_FALLBACK_LIST` shows its message; cancelling sends nothing.
5. **FR-106:** the deleted banner shows, and edit and delete are hidden for a deleted video.
6. **Access:** all three modules are hidden without `media.manage`.
7. Loading, empty and error states on each page.

## Manual check (local backend)

1. In `backend/`, run `npm run dev:seed-media`.
2. In the panel: see 3 categories, 3 difficulty levels and 3 videos.
3. Add a category, deactivate it, and confirm it disappears from the video form.
4. Edit a video's title.
5. In `backend/`, run `npm run dev:seed-premiere`. Then try to delete a fallback-list video and see
   the fallback message.

## Commits

1. `test(FR-093,FR-094,FR-095,FR-105,FR-106): admin media library screens (red)`
2. `feat(FR-095): admin video categories and difficulty levels`
3. `feat(FR-093,FR-094,FR-098,FR-105,FR-106): admin video library`

PR title: `feat(FR-093,FR-094,FR-095,FR-105,FR-106): admin video library screens (Task A2)`.
Security impact: low to medium (permanent deletion with re-auth).
