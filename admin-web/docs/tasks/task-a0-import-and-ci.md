# Task A0: import the admin panel into git as `admin-web`, with CI

**Why:** the admin panel in `admin_pannel/` is not tracked by git, has never been reviewed, and its
CI workflow sits in `admin_pannel/.github/`, where GitHub never runs it. AGENTS.md §2 names the
folder `admin-web/`.
**Branch:** `chore/admin-web-import` from up-to-date `develop`.
**Scope:** move, track and get CI green. No feature or behaviour changes.

## Steps

1. **Check the starting state.** `git ls-files admin_pannel` must print nothing, and
   `git ls-files admin-web` must print nothing. If either prints files, stop and report.
2. **Rename the folder.** Ask the user to stop any running `npm run dev` for the panel first. Then
   rename `admin_pannel/` to `admin-web/`. If Windows refuses because a file is locked, stop and
   ask.
3. **Fix references to the old name** inside `admin-web/`: `package.json` `name` becomes
   `admin-web`, and fix any `admin_pannel` text in `README.md`, `IMPLEMENTATION_PLAN.md`, config and
   docs (search for it). Don't touch `.kiro/`.
4. **Keep secrets and build output out of git.** Make sure `admin-web/.gitignore` ignores
   `node_modules/`, `dist/`, `coverage/`, `playwright-report/`, `test-results/`, `.env` and
   `.env.*`, while keeping `.env.example`. Before committing, run `git status --short admin-web` and
   confirm that `.env`, `dist/` and `node_modules/` are **not** listed. If `.env.example` holds any
   real value, replace it with an empty one.
5. **Move CI to the repo root.** Create `.github/workflows/admin.yml` and delete
   `admin-web/.github/`. Follow the pattern in `.github/workflows/backend.yml`:
   - a `changes` job that detects changes under `admin-web/**`, `docs/api/openapi.json` or the
     workflow file;
   - a `checks` job, run only when something changed, with Node `22.13`, npm cache on
     `admin-web/package-lock.json`, `npm ci`, `npm run format:check`, `npm run lint`,
     `npx tsc --noEmit -p tsconfig.app.json`, `npm run test:coverage`, `npm run build` and
     `npm audit --audit-level=high`, all with `working-directory: admin-web`;
   - an always-running aggregate job named **`admin-ci`** that passes when `checks` succeeded or
     was skipped by the path filter, and fails otherwise.

   Leave out the old `e2e-tests` job. There's no Playwright config or test yet, so it can't pass.
   Note this in `IMPLEMENTATION_PLAN.md` as something to add with the first Playwright tests. This
   workflow is the only CI change allowed.

6. **Run every check locally** from `admin-web/` (`npm ci` and each command above), then gitleaks
   from the repo root:
   `gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`
   If a check fails, fix only what's needed to make it pass, in a separate commit, without changing
   behaviour. List every such fix in the report. If a fix would change behaviour, stop and ask.

## Commits

1. `chore: import admin panel as admin-web` (includes `admin-web/docs/tasks/`)
2. `ci: admin-web workflow with admin-ci check`
3. `fix: <what>` commits, only if step 6 needed them

## PR

Title: `chore: import admin panel as admin-web with CI`. Security impact: low (no behaviour change;
confirm that no secrets or `.env` files are committed). Wait for `admin-ci`, `backend-ci` and `scan`.
Don't merge.

## Report back with

Branch, commit hashes, PR or compare URL, the local results of every check, the `Tests` line and
coverage, the list of fixes from step 6, and confirmation that `git ls-files admin-web` lists no
`.env`, `dist` or `node_modules` files. After merge, the user adds `admin-ci` as a required check.
