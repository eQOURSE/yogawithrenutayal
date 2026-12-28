# Task A0 (part 2): bring admin-web test coverage to the AGENTS.md gate

**Decision (user, option b):** the import PR merges only once coverage meets the AGENTS.md gate. The
threshold is not lowered.
**Branch:** continue on `chore/admin-web-import`, after commits `94aba14`, `571e77e` and `fb0f865`.
**Scope:** tests only, plus the coverage configuration. No behaviour, UI or API changes.

## Target

In `admin-web/vitest.config.ts`:

- **Global:** statements, branches, functions and lines all at **80%**. This is unchanged.
- **Critical code: 90%** on all four metrics, through Vitest's per-glob `coverage.thresholds`
  (check the installed Vitest version's docs for the exact syntax before writing it) for:
  - `src/core/auth/**`: sign-in adapter, session store, identity check, confirm-identity dialog;
  - `src/core/network/**`: the API client;
  - `src/core/access/**`: guards, permissions and safe return paths;
  - `src/core/routing/**`: the protected route and error pages;
  - `src/core/errors/**`: safe error output.
- **Excluded from coverage:** only `src/main.tsx` (the browser bootstrap) and files that contain
  only types or re-exports. Explain each exclusion in a comment. Excluding a file to dodge a
  threshold is not allowed.

Starting point, measured on `fb0f865`: 48% statements, 53% branches, 48% functions and 49% lines.

## Order of work

Do the critical code first, then the pages with the most uncovered lines.

1. **`core/auth/firebaseAuth.ts` (0%).** Mock the `firebase/app` and `firebase/auth` modules with
   `vi.mock`. Cover:
   - the app is reused when it already exists;
   - in-memory persistence is used;
   - the emulator is connected only when configured;
   - email sign-in, phone start and code confirmation return the identity;
   - `getAuthTime` and `currentUid`, with and without a signed-in user;
   - the last sign-in method;
   - re-authentication by password and by phone;
   - sign-out;
   - errors from Firebase reach the caller without leaking tokens.
2. **`core/auth/useSensitiveAction.tsx`, `ConfirmIdentityDialog.tsx` and `sessionStore.ts`.**
   Cover:
   - the fresh and stale identity paths, and cancel;
   - a different account confirming;
   - `ID_TOKEN_REPLAYED` retries once;
   - `REAUTH_REQUIRED` prompts again;
   - unknown errors become `UNKNOWN_ERROR`;
   - in the dialog: OTP send failure, wrong code, password path, and the error banner;
   - in the session store: refresh, clear with a return path, and the expired state.
3. **`core/network`, `core/access`, `core/routing` and `core/errors`:** every branch, including
   `Retry-After` parsing, 204 responses, the CSRF refresh path, and every guard decision.
4. **`App.tsx` (15%):** the configuration-error routes, sign-out clearing the session and the query
   cache even when the network fails, and each route rendering behind its guard.
5. **Pages, the lowest coverage first:**
   - `InviteStaffModal`;
   - `PoliciesPage`, `FaqCategoriesPage`, `FaqsPage`;
   - `RolesPage`, `RoleFormModal`;
   - `StaffDetailPage`, `StaffListPage`;
   - `AuditPage`, `SignInPage`.

   Cover each page's loading, empty, error and success states, form validation, and its re-auth
   actions, including cancel.

6. **The rest,** until the global gate passes.

## Test rules

- Follow the patterns in `admin-web/docs/tasks/README.md`: `MemoryRouter`, `QueryClientProvider`,
  `SensitiveActionProvider`, `ToastProvider`, `MockClock`, and a fake `fetch` or MSW. No live network,
  no real Firebase, and no `Date.now()` or real timers in assertions.
- Test what the user sees and what is sent to the API, not internal details. A test that only
  renders a component to raise the numbers, with no meaningful assertion, will be rejected in
  review.
- Test names include the FR ids from the existing tests for the same feature (for example
  `FR-110`, `FR-114`, `FR-128`).
- Use obviously fake values for tokens, phones and emails (for example `test-id-token`,
  `+910000000001`, `staff@example.test`), so gitleaks stays clean. Don't use real-looking JWTs.
- **If a test exposes a bug, don't fix it in this task.** Mark that test `it.skip` with a
  `// BUG: <short description>` comment, list it in the report, and continue. Each bug is then
  fixed in its own `fix(...)` PR with a regression test first.

## Commits

Small, test-only commits, for example:

1. `test(FR-110): cover Firebase auth adapter`
2. `test(FR-110,FR-111): cover sensitive action, identity dialog and session store`
3. `test(FR-109,FR-114): cover API client, guards, routing and errors`
4. `test(FR-110): cover app routes and sign-out`
5. `test(FR-128,FR-129,FR-130,FR-131): cover content pages`
6. `test(FR-109,FR-110,FR-114,FR-115): cover roles, staff and audit pages`
7. `ci: admin-web 90% thresholds for core auth, network, access, routing and errors`

Before each commit, run from `admin-web/`:

- `npm run format:check`;
- `npm run lint`;
- `npx tsc --noEmit -p tsconfig.app.json`;
- `npm run test:coverage`;
- `npm run build`;
- `npm audit --audit-level=high`.

Then run gitleaks from the repo root:
`gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`

The last commit must pass every check, including both coverage gates.

## Push and PR

You are authorized to push `chore/admin-web-import` to `origin`. Then open the PR to `develop`:

- **Title:** `chore: import admin panel as admin-web with CI and test coverage`.
- **Body:** the AGENTS.md §8 fields, the coverage before and after, the list of exclusions with
  reasons, and any skipped `BUG:` tests.
- **Security impact:** low. No behaviour changes; confirm no secrets or `.env` files are committed.

If GitHub returns 403, give the compare URL, title and full body. Wait for `admin-ci`, `backend-ci`
and `scan`. Don't merge.

## Report back with

- commit hashes and the PR or compare URL;
- the `Tests` line;
- coverage before and after, globally and for each 90% glob;
- per-file coverage for any file still below 80%;
- every exclusion and its reason;
- every skipped `BUG:` test;
- CI links.
