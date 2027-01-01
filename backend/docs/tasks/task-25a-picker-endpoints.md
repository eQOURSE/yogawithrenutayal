# Task 25a: picker endpoints for premiere and free-video staff

**FRs:** FR-096 and FR-098 (choose a library video to schedule), FR-028 (choose a free-video
category).
**Branch:** `feature/FR-096-picker-endpoints` from up-to-date `develop`, after Task 25 (free videos)
is merged. Stop if `free_videos` or migration `0012-free-videos` is missing.
**Read first:** `AGENTS.md`, `backend/docs/handoff.md`, and the media, premieres and free-videos
modules.

## Why

The admin screens need two pickers that today only work for staff who also have `media.manage`:

- scheduling a premiere needs a list of playable videos, but `GET /v1/admin/media` needs
  `media.manage`;
- adding a free video needs the category list, but `GET /v1/admin/video-categories` needs
  `media.manage`.

A role with only `premieres.schedule` or only `free-videos.manage` can't do its job. These two
read-only endpoints fix that without widening the existing permissions.

## Endpoints

| Method and path                         | Access               | Response                                                                                                                                                                                                                                                                                           |
| --------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/admin/premieres/media-options` | `premieres.schedule` | Playable media only (`processingStatus: 'ready'` and no `deletedAt`), newest first, cursor-paginated (limit 1–50, default 20). Optional `q` (2–100) uses the media text index. Items: id, title, category `{id, name}`, difficulty `{id, name}`, instructorName, durationSeconds?. No description. |
| `GET /v1/admin/free-videos/categories`  | `free-videos.manage` | Active video categories ordered by `order`, then name. Items: `{ id, name }`.                                                                                                                                                                                                                      |

- Unknown query parameters or a bad cursor return `400 VALIDATION_FAILED`.
- Read only: no writes and no audit events.
- Reuse the existing repositories and the cursor format already used by the media list. Add no
  migration unless an index is missing; if one is, stop and ask.
- Use real zod response schemas and `@ApiErrorResponses`, never `z.any()`.
- `categories` must be declared before `:id` in the free-videos controller so the routes don't clash.

## Required tests (names include FR ids)

1. **FR-096 / FR-098:**
   - only `ready`, non-deleted media is returned;
   - `awaiting_upload`, `failed` and deleted media are excluded;
   - search by `q`;
   - cursor paging without gaps or duplicates.
2. **FR-028:** only active categories, in the right order.
3. **Access:**
   - a staff role with **only** `premieres.schedule` gets 200 on media options and 403 on
     `GET /v1/admin/media`;
   - a role with **only** `free-videos.manage` gets 200 on categories and 403 on
     `GET /v1/admin/video-categories`;
   - no session returns 401.
4. Both requests write nothing to the database.
5. **OpenAPI:** both routes and their schemas are present, with no drift.

## Process

Red tests first, then the implementation. Run exactly what CI runs:

- prettier;
- lint and typecheck;
- `npm test`, `npm run test:e2e` and `npm run test:cov`;
- `npm run openapi:export` with no drift;
- `gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`

## Commits

1. `test(FR-096,FR-028): picker endpoints for premiere and free-video staff (red)`
2. `feat(FR-096,FR-098,FR-028): picker endpoints for premiere and free-video staff`
3. `docs(FR-096): Task 25a handoff`, which adds both endpoints to `handoff.md` and the row to
   `implementation-plan.md`.

PR title: `feat(FR-096,FR-098,FR-028): picker endpoints for premiere and free-video staff (Task 25a)`.
Security impact: low (read-only, permission-checked). Don't merge.
