# Task A4: free videos

**FRs:** FR-026 (free for every registered student), FR-027 (available until unpublished or
deleted), FR-028 (categories and search), FR-029 (latest first), FR-033 (separate from paid videos),
FR-099 (unpublish and republish).
**Branch:** `feature/FR-099-admin-free-videos` from up-to-date `develop`, with A2, backend Task 25
and backend Task 25a merged. Stop if `GET /v1/admin/free-videos/categories` isn't in
`docs/api/openapi.json`.
**Read first:** `README.md` in this folder, `backend/docs/tasks/task-25-free-videos.md`,
`backend/docs/tasks/task-25a-picker-endpoints.md`, and the `/v1/admin/free-videos` paths in
`docs/api/openapi.json`.

All endpoints need `free-videos.manage`. Only delete needs re-auth; confirm it in OpenAPI.

**Out of scope:** embedding the YouTube player or thumbnails in the admin panel. They would need
YouTube domains in the panel's content security policy. Link out to YouTube instead.

## Navigation and routes

- Registry entry `free-videos`: `available: true`,
  `frIds: ["FR-026", "FR-027", "FR-028", "FR-029", "FR-033", "FR-099"]`, description "Add YouTube
  videos for every student, and publish or unpublish them."
- Routes: `/free-videos`, `/free-videos/new` and `/free-videos/:id`.

## List (`/free-videos`)

- **Filters**, kept in the URL: status (all, published, unpublished), category (from
  `GET /v1/admin/free-videos/categories`), and search (`q`, 2–100, which searches the title and
  description).
- **Columns:** title, category name (looked up from the category list by `categoryId`), status
  badge, duration, date added (IST), published date (IST).
- Newest first, as the backend returns them. "Load more" pages.
- Empty state: "No free videos yet."

## Add a video (`/free-videos/new`)

1. **YouTube link** field, with help text "Paste a youtube.com or youtu.be link. The video must be
   public or unlisted on YouTube."
2. **"Fetch details"** calls `POST /v1/admin/free-videos/lookup` and fills the title, description
   and duration, which stay editable. Fetching never saves anything.
   - `YOUTUBE_LOOKUP_UNAVAILABLE`: show inline "Fetching isn't set up. Type the details below." The
     form keeps working.
   - `YOUTUBE_LOOKUP_FAILED`: "YouTube didn't respond. Try again, or type the details."
3. **Fields:**
   - title (3–150 characters);
   - description (0–5000, Markdown, with `MarkdownPreview`);
   - category (active categories only);
   - duration, optional, entered as minutes and seconds and sent as whole seconds.
4. **Save** creates the video as unpublished. Then show a toast "Saved as unpublished. Publish it to
   show students." and open the detail page.

## Detail (`/free-videos/:id`)

- **Fields** with dates in IST, plus an "Open on YouTube" link to
  `https://www.youtube.com/watch?v=<youtubeVideoId>` (`target="_blank"`,
  `rel="noopener noreferrer"`).
- **Edit:** title, description, category and duration. Only changed fields are sent, and saving
  with nothing changed is disabled. The YouTube link can't be changed; help text "To use another
  video, delete this one and add the new link."
- **Publish and Unpublish** buttons, depending on the status:
  - publish confirm: "Students will see it straight away.";
  - unpublish confirm: "Students won't see it until you publish it again."
- **Delete** is a re-auth action. Confirm with "Delete permanently? Students lose it straight away.
  You can add the same link again later." After success, go back to the list.

## Error codes to add

- `YOUTUBE_URL_INVALID`: "This isn't a supported YouTube video link."
- `YOUTUBE_VIDEO_NOT_FOUND`: "YouTube couldn't find this video."
- `YOUTUBE_VIDEO_NOT_EMBEDDABLE`: "This video is private or can't be played in the app."
- `YOUTUBE_LOOKUP_UNAVAILABLE`: "Fetching isn't set up. Type the details below."
- `YOUTUBE_LOOKUP_FAILED`: "YouTube didn't respond. Try again, or type the details."
- `FREE_VIDEO_DUPLICATE`: "This YouTube video is already in the free videos."

## Required tests (names include FR ids)

1. **FR-028:** filters build the right query; the category name lookup works; search; paging;
   filters kept in the URL.
2. **Lookup:** fills the fields; each lookup error shows its message and leaves the form usable;
   fetching makes no create request.
3. **Create:** field limits; only active categories offered; duration minutes and seconds become
   seconds; `FREE_VIDEO_DUPLICATE` and `YOUTUBE_URL_INVALID` show their messages; saved as
   unpublished.
4. **FR-099:** publish and unpublish with their confirms and refreshed status.
5. **FR-027:** delete needs re-auth and a confirm; cancelling sends nothing; success returns to the
   list.
6. **Edit:** sends only changed fields; the link can't be edited; no-change save is disabled.
7. The "Open on YouTube" link uses the stored id and safe `rel` values.
8. **Access:** hidden without `free-videos.manage`.
9. Loading, empty and error states on each page.

## Manual check (local backend)

1. In `backend/`, run `npm run dev:seed-media` and `npm run dev:seed-free-videos`.
2. The list shows 3 published videos.
3. Add a real public YouTube link with typed details, then publish it. If `YOUTUBE_API_KEY` is set
   in `backend/.env`, also try "Fetch details".
4. Unpublish it, publish it again, then delete it with re-auth.

## Commits

1. `test(FR-026,FR-027,FR-028,FR-099): admin free videos screen (red)`
2. `feat(FR-026,FR-027,FR-028,FR-029,FR-033,FR-099): admin free videos screen`

PR title: `feat(FR-026,FR-027,FR-028,FR-099): admin free videos screen (Task A4)`. Security impact:
low to medium (permanent deletion with re-auth, outbound link).
