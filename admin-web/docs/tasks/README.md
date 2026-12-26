# Admin screens: task briefs and shared rules

These briefs add admin screens for backend features that are already built. Do them in this order:

| #   | Brief                                                                         | Depends on                         |
| --- | ----------------------------------------------------------------------------- | ---------------------------------- |
| A0  | [Import the admin panel into git, with CI](task-a0-import-and-ci.md)          | Nothing                            |
| A1  | [Students: search, detail, suspend, block, unblock](task-a1-students.md)      | A0                                 |
| A2  | [Video library, categories and difficulty levels](task-a2-media-library.md)   | A0 (A1 for the shared error codes) |
| 25a | Backend: picker endpoints (`backend/docs/tasks/task-25a-picker-endpoints.md`) | Backend Task 25 merged             |
| A3  | [Premiere calendar and fallback list](task-a3-premieres.md)                   | A2 and backend Task 25a            |
| A4  | [Free videos](task-a4-free-videos.md)                                         | A2, backend Task 25 and Task 25a   |

After A0, the folder is `admin-web/`. All paths below use that name.

## Read first, for every task

- `AGENTS.md` at the repo root.
- `admin-web/IMPLEMENTATION_PLAN.md`, especially "Gates and delivery rules".
- `docs/api/openapi.json` on `develop`. It is the only source for paths, request bodies, response
  fields, enums and error codes. Never guess a field name. If something you need isn't there, stop
  and ask.
- The backend brief for the feature, listed in each task. It explains the business rules behind the
  API.

## Code patterns to copy

- **Feature folder:** `src/features/<feature>/` with `api.ts` (typed request functions and query
  keys, like `features/content/api.ts`), the pages, and their modals.
- **Routes:** add them in `src/App.tsx` through `wrapProtected("<module key>", <Page api={api} />)`.
- **Navigation:** set the module's `available: true` in `src/features/registry/modules.ts`, and
  correct its `description` and `frIds` to match what the screen really does.
- **Lists:** cursor paging with "Load more" through TanStack Query's `useInfiniteQuery`. Keep filters
  in the URL search parameters, as `features/audit/AuditPage.tsx` does.
- **Forms:** React Hook Form with a zod schema that mirrors the backend limits.
- **Shared UI:** use `src/shared/ui/Primitives.tsx`, `MarkdownPreview.tsx` and the theme tokens. Add
  no new UI or drag-and-drop library.
- **Tests:** follow `features/staff/StaffPages.test.tsx`: `MemoryRouter`, `QueryClientProvider`,
  `SensitiveActionProvider`, `ToastProvider`, `MockClock` and a fake `fetch` transport (MSW is also
  available).

## Shared rules

- **Re-authentication:** only endpoints whose OpenAPI `security` includes `reauth-token` go through
  `useSensitiveAction().run((reauthToken) => ...)`. Everything else is a plain mutation; the
  `ApiClient` already adds the CSRF header. A cancelled confirmation sends no request.
- **Error codes:** the `ApiClient` turns any code missing from `ErrorCode` into `UNKNOWN_ERROR`. Add
  every new backend code the screen can receive to `ErrorCode` and `ERROR_USER_MESSAGES` in
  `src/core/errors/ApiError.ts`, with a short plain-English message. Never show the server's own
  message text.
- **Error details:** `sanitizeDetails` keeps at most 10 array items. Where a screen lists
  `details.days` or `details.mediaIds`, say "including" rather than implying the list is complete.
- **After a mutation:** invalidate the affected queries, then show a success toast.
- **Every screen** has a loading state, an empty state, and an error state with a "Try again"
  button. The offline banner already exists in the shell.
- **Dates and times** are shown in IST through `src/core/clock` helpers, with the injected `Clock`.
  Never call `Date.now()` or `new Date()` for "now" in components.
- **Security:** the backend decides access. Hiding a button is only convenience, and the screen must
  handle `403 PERMISSION_DENIED` gracefully. No `console.*` calls, and no phone numbers, emails or
  tokens in logs, errors or test snapshots.
- **Accessibility:** every input has a label; modals trap focus; every action works from the
  keyboard; destructive actions need a confirm step.
- **Strings:** follow the existing pages' pattern; don't scatter the same text in many places.
- **No mock UI:** don't build anything for a backend feature that isn't merged into `develop`
  (for example video upload or thumbnails).

## Process

1. Branch from up-to-date `develop` with the name given in the brief.
2. Write the failing tests first and commit them as `test(FR-xxx): ... (red)`. Paste the failing
   `Tests` summary in the report. Test names include the FR ids.
3. Implement, then refactor with the tests green.
4. Before each commit, run exactly what CI runs, from `admin-web/`:
   `npm run format:check`, `npm run lint`, `npx tsc --noEmit -p tsconfig.app.json`,
   `npm run test:coverage` and `npm run build`. Then, from the repo root:
   `gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`
5. Check the screen by hand against the local backend (see each brief's "Manual check").
6. Open a PR to `develop` with the AGENTS.md §8 fields and screenshots. If GitHub returns 403, give
   the compare URL, title and full body. Don't merge.

## Report back with

Branch, commit hashes, PR or compare URL, red and green `Tests` lines, coverage, screenshots of each
screen, deviations (including any file changed outside the feature folder), and open questions.
