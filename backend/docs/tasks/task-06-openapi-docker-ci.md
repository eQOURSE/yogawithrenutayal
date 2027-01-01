# Task 6: foundation PR, OpenAPI export, Docker image and GitHub Actions CI

**Commit scope:** `backend` for backend code, `ci` for workflow files. Foundation, so no FR ids.
**Read first:** `AGENTS.md`, [../README.md](../README.md), [../handoff.md](../handoff.md) (all gotchas), [task-05-job-queue.md](task-05-job-queue.md).
**You have GitHub read and write access.** Use it only as this brief says. See "GitHub rules".

This brief has two parts. Do Part A, then **stop and wait** until the user tells you the foundation PR is merged. Only then do Part B.

## GitHub rules (apply to both parts)

- Never push to `develop`, `staging` or `production`, and never force-push any branch.
- Never merge a PR yourself. The user reviews and merges.
- Never change repository settings, branch protection, rulesets, Actions settings, secrets or variables. `AGENTS.md` §9 forbids it. If CI needs a setting or secret, report it.
- Open PRs with the `AGENTS.md` §8 fields: FR ids, what changed, tests added, security impact (yes or no), screenshots (write "n/a"), rollback notes.

## Part A: open the foundation PR

Tasks 1–5 are stacked on `chore/backend-05-jobs`, which already contains every earlier task's commits and the backend docs. It is pushed and reviewed.

1. `git fetch origin`. Confirm `origin/chore/backend-05-jobs` is at or after `f749110`.
2. Open one PR from `chore/backend-05-jobs` into `develop`.
   - **Title:** `chore(backend): foundation tasks 1–5 (scaffold, config, clock, MongoDB, job queue)`
   - **Body:**
     - FR ids: none (foundation).
     - What changed: one line per task, taken from the table in `backend/docs/handoff.md`, plus "backend docs collected in `backend/docs/` with an index".
     - Tests: 117 unit and 16 API tests. Lint, typecheck and format checks are clean. CI doesn't exist yet (Task 6); tests were run locally.
     - Security impact: yes. It adds config validation, log redaction, HTTP hardening (helmet, CORS allowlist, body limits) and no secrets. `.env` is git-ignored; only `.env.example` with local dummy values is committed.
     - Rollback: revert the squash commit.
     - Merge method: **Squash and merge** (`AGENTS.md` §3).
   - `develop` already contains the Paytm docs merge (PR #1). This PR touches only `backend/`, so there should be no conflicts. If GitHub reports a conflict, stop and report it. Don't resolve it.
3. Don't merge. Report the PR URL and stop.

## Part B: Task 6

Start only after the user confirms the foundation PR was squash-merged into `develop`.

**Branch:** `git switch develop`, `git pull`, then `git switch -c chore/backend-06-ci`. Don't branch from `chore/backend-05-jobs`: after a squash merge its commits would show up twice.

### Goal

1. The API contract is generated from the code as `docs/api/openapi.json`, and CI fails if the committed file is out of date.
2. One Docker image runs the API, the jobs process or migrations.
3. Every PR runs format, lint, typecheck, unit and API tests with a coverage gate, a dependency audit, an OpenAPI drift check and a Docker build, plus a repository-wide secret scan.

### Out of scope

- Deploying anything, pushing images, ECR, AWS credentials (Task 7).
- Serving Swagger UI or any `/docs` route from the API. The contract is a file only.
- New endpoints or changes to existing behaviour.
- Mobile or admin CI.
- Branch protection (the user sets it on GitHub after this lands).

### B1. OpenAPI export

**Files**

| File                                | Contents                                                                                                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/openapi.ts`                | `buildOpenApiDocument(app: INestApplication): OpenAPIObject` and `serializeOpenApi(doc): string`                                                                                                               |
| `scripts/export-openapi.ts`         | CLI that writes `../docs/api/openapi.json` (the repository root's `docs/api/`). Lives in `scripts/`, not `src/`, so it isn't part of the production build. `tsconfig.json` already includes `scripts/**/*.ts`. |
| `docs/api/openapi.json` (repo root) | Generated file, committed                                                                                                                                                                                      |
| `test/openapi/openapi.e2e-spec.ts`  | Tests below                                                                                                                                                                                                    |

**`buildOpenApiDocument`**

- Use `DocumentBuilder` from `@nestjs/swagger` (already installed, 11.4.8):
  - title `Yoga With Renu Tayal API`;
  - version from `backend/package.json` `version`;
  - a description naming the `/v1` (student) and `/v1/admin` (staff) route groups.
- Declare these security schemes now, so later tasks only reference them:
  - `student-session`: HTTP bearer.
  - `firebase-id-token`: API key in header `X-Firebase-Token`.
  - `staff-session`: cookie `__Host-staff_sid`.
  - `csrf-token`: API key in header `X-CSRF-Token`.
- Create the document with `SwaggerModule.createDocument(app, config)`, then pass it through `cleanupOpenApiDoc` from `nestjs-zod`. Check the export name in `node_modules/nestjs-zod`. Don't guess APIs.
- The app is the one built by `configureApiApp()`, so URI versioning applies. Paths must come out as `/v1/health/live` and `/v1/health/ready`. If they don't, fix the setup. Don't hard-code paths.

**`serializeOpenApi`**: `JSON.stringify(doc, null, 2) + '\n'`. The output must be byte-identical across runs and machines, so don't include timestamps, absolute paths or host names.

**`scripts/export-openapi.ts`**

- Set these env values only if they are unset:
  - `APP_ENV=test`
  - `MONGODB_URI=mongodb://127.0.0.1:1/openapi`
  - `MONGODB_DB=openapi`
  - `JOBS_AUTOSTART=false`
  - `MONGODB_SERVER_SELECTION_TIMEOUT_MS=500`
- The Mongo client is lazy, so no database is needed.
- Create the app with `NestFactory.create<NestExpressApplication>(ApiModule, { logger: false })`, apply `configureApiApp`, build, serialize, write the file (create `docs/api/` if missing), close the app, and print `wrote docs/api/openapi.json`.
- Exit code 1 on failure, with a message that contains no environment values. Follow the style of `src/cli/migrate.ts`.
- npm script: `"openapi:export": "ts-node --transpile-only scripts/export-openapi.ts"`.

**Tests (`test/openapi/openapi.e2e-spec.ts`).** Build the app with `createTestApp()`, then:

1. The document's `openapi` starts with `3.`, `info.title` is as above, and `info.version` equals `package.json` `version`.
2. `paths['/v1/health/live'].get` has a 200 response whose schema includes the properties `status` and `serverTime`. `paths['/v1/health/ready'].get` exists.
3. `components.securitySchemes` has exactly the four schemes above, with the right `type`, `in` and `name`.
4. No path contains `test-probe`, and no path lacks the `/v1` prefix.
5. **Drift:** `serializeOpenApi(buildOpenApiDocument(app))` equals the committed `docs/api/openapi.json` byte for byte. On failure the message must say "run npm run openapi:export".

### B2. Docker image

**Files:** `backend/Dockerfile` and `backend/.dockerignore`.

**Dockerfile**, multi-stage:

1. **Base image:** `node:22.13.0-bookworm-slim`, matching `engines.node` and local Node. Check that the tag exists on Docker Hub. If it doesn't, use the closest `22.13.x-bookworm-slim` and say so in the report.
2. **`deps` stage:** `ENV MONGOMS_DISABLE_POSTINSTALL=1`, so `mongodb-memory-server` doesn't download mongod in the image. Copy `package.json` and `package-lock.json`, then run `npm ci --ignore-scripts`.
3. **`build` stage:** copy the sources (`src`, `tsconfig*.json`, `nest-cli.json`) and run `npm run build`.
4. **`prod-deps` stage:** `npm ci --omit=dev --ignore-scripts`.
5. **`runtime` stage:**
   - `ENV NODE_ENV=production`, `WORKDIR /app`.
   - Copy `dist/`, the production `node_modules/` and `package.json`, owned by `node:node`.
   - `USER node`.
   - `ENTRYPOINT ["node"]` and `CMD ["dist/main.api.js"]`.
   - `EXPOSE 3000`.
   - OCI labels: `org.opencontainers.image.source` set to the repo URL, and `org.opencontainers.image.title` set to `yoga-backend`.
6. **No `HEALTHCHECK`:** the jobs process has no HTTP port. Task 7 defines health checks per service.
7. **No secrets:** no `.env` and no `ARG`s holding secrets. Configuration comes from the environment at run time.

Usage, to document in `backend/README.md`:

- API: `docker run yoga-backend` (default)
- Jobs: `docker run yoga-backend dist/main.jobs.js`
- Migrations: `docker run yoga-backend dist/cli/migrate.js up`

**`.dockerignore`:** `node_modules`, `dist`, `coverage`, `.env`, `.env.*` (including `.env.example`), `test`, `scripts`, `docs`, `infra`, `*.md`, `.git`, `.github`, `docker-compose.yml`, `jest*.js`, `eslint.config.mjs`, `.prettier*`, `.editorconfig`.

**Test:** `test/build/dockerignore.spec.ts` (unit, `*.spec.ts`). It reads `.dockerignore` and asserts it excludes `.env`, `.env.*`, `node_modules` and `test`. Keep the test this small.

You probably don't have Docker locally (handoff gotcha 7). The CI job is the real test of the Dockerfile.

### B3. Coverage gate

**File:** `backend/jest.cov.config.js`

```js
/** @type {import('jest').Config} */
module.exports = {
  projects: ['<rootDir>/jest.config.js', '<rootDir>/jest.e2e.config.js'],
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/main.*.ts',
    '!src/cli/**',
    '!src/**/*.spec.ts',
    '!src/**/index.ts',
  ],
  coverageDirectory: 'coverage/all',
  coverageReporters: ['text-summary', 'lcov'],
  coverageThreshold: { global: { statements: 80, branches: 80, functions: 80, lines: 80 } },
};
```

- npm script: `"test:cov": "jest --config jest.cov.config.js --coverage --runInBand"`. Replace the existing `test:cov`.
- The planner measured this setup on the current code: statements 94.97%, **branches 80.48%**, functions 96%, lines 97.56%, 133 tests passing. Branches are just above the gate.
  - If your added code drops branches below 80%, add tests for the uncovered branches.
  - Don't lower the threshold or add exclusions. If you can't reach 80%, stop and report.
- **Don't add the 90% per-folder thresholds** (identity, access, billing, attendance) yet. Those folders don't exist, and Jest fails when a threshold glob matches no files. Each Phase 1+ task adds its own 90% entry when it creates the folder. Write this rule into `handoff.md`.

### B4. GitHub Actions

Two workflow files at the repository root.

**General rules for both**

- `permissions: contents: read` at the top level. Grant nothing more.
- **Pin every action to a full commit SHA,** with a comment naming the version, e.g. `actions/checkout@<sha> # v4.x.y`.
  - Look the SHA up from the action's official GitHub releases or tags. Never invent one.
  - If you can't verify a SHA, use the major tag and list it in the report as an open item.
- Use only these actions:
  - `actions/checkout`
  - `actions/setup-node`
  - `actions/cache`
  - `actions/upload-artifact`
- No third-party Marketplace actions. In particular, not `gitleaks/gitleaks-action`: it needs a paid licence for organisation repos, and this repo belongs to the `eQOURSE` organisation.

**`.github/workflows/backend.yml`**

- **Triggers:**
  - `pull_request`, and `push` to `develop`, `staging` and `production`;
  - path filters: `backend/**`, `docs/api/**` and `.github/workflows/backend.yml`.
- **Concurrency:** group `backend-${{ github.ref }}` with `cancel-in-progress: true`.
- **Job `checks`** (`ubuntu-latest`, `defaults.run.working-directory: backend`, `timeout-minutes: 30`), steps in order:
  1. Checkout.
  2. `setup-node`: `node-version: 22.13.0`, `cache: npm`, `cache-dependency-path: backend/package-lock.json`.
  3. Cache `~/.cache/mongodb-binaries`, keyed on the OS and the hash of `backend/package-lock.json`.
  4. `npm ci`.
  5. `npm run format:check`
  6. `npm run lint`
  7. `npm run typecheck`
  8. `npm run test:cov`. This is the coverage gate, and it runs both unit and API tests.
  9. `npm audit --audit-level=high`. The 19 known moderate dev-tooling advisories pass at this level. A high or critical one must fail.
  10. **OpenAPI drift:** `npm run openapi:export`, then `git diff --exit-code -- ../docs/api/openapi.json`.
  11. Upload `docs/api/openapi.json` and `backend/coverage/all/lcov.info` as artifacts. Use `if: always()` for coverage.
- **Job `docker`** (`ubuntu-latest`, `needs: checks`, `timeout-minutes: 20`):
  1. Checkout.
  2. `docker build -t yoga-backend:ci backend`. Plain docker CLI, no push, no registry login.
  3. **Non-root check:** `docker run --rm --entrypoint id yoga-backend:ci -u` must print a non-zero uid. Fail the step if it prints `0`.
  4. **API smoke test:** run the image detached with `-e APP_ENV=dev -e MONGODB_URI=mongodb://127.0.0.1:1/ci -e MONGODB_DB=ci -e PORT=3000 -p 3000:3000`.
     - Poll `curl -fsS http://localhost:3000/v1/health/live` for up to 30 seconds.
     - Assert the body contains `"status":"ok"`.
     - Print the container logs on failure, then remove the container.
     - Liveness doesn't need the database, so this works without Mongo.

**`.github/workflows/secret-scan.yml`**

- **Triggers:** every `pull_request` (no path filter) and `push` to `develop`, `staging` and `production`. `AGENTS.md` §7 requires a secret scan on every PR.
- **Job:**
  - checkout with `fetch-depth: 0`;
  - download a pinned gitleaks release binary (latest stable 8.x; check the version on its GitHub releases page) for linux x64 from `github.com/gitleaks/gitleaks/releases`;
  - **verify the archive against the release's published checksums file** before running it;
  - then run the scan with redaction and a non-zero exit code on findings. For gitleaks 8.x, check the release's docs: newer versions use `gitleaks git --redact --exit-code 1 .`, older ones use `detect --redact --exit-code 1`.
- Add a `.gitleaks.toml` only if the scan flags a false positive. If so, allowlist that exact path or rule with a comment, and report it. Never allowlist real secrets. If a real secret turns up anywhere in the history, stop and report it privately to the user. Don't paste it into the PR.

### Docs to update

- `backend/README.md`: an OpenAPI section (`npm run openapi:export`, where the file lives, that CI checks drift), a Docker section (the three usages above), and `npm run test:cov` under Checks.
- `backend/docs/handoff.md`:
  - Task 6 in the "What exists" table.
  - The stack (CI and the Docker base image).
  - A "CI" subsection listing what runs.
  - The new rules:
    - regenerate the OpenAPI file whenever routes or DTOs change;
    - each module task adds its 90% coverage threshold;
    - every new route must use `@ZodResponse` so it shows up in the contract.
  - Remove "CI doesn't exist yet" and gotcha 7's mention of Docker builds being unverified, once CI is green.
- `backend/docs/implementation-plan.md`: Task 6 → ✅.
- `backend/docs/README.md`: in "Where new documents go", link `docs/api/openapi.json` as the API contract.

### Commit sequence (Part B)

1. `test(backend): OpenAPI contract and dockerignore checks (red)`. Run the tests and paste the failing summary. The drift test fails because `docs/api/openapi.json` doesn't exist yet.
2. `feat(backend): generate the OpenAPI contract from the code`. Includes `docs/api/openapi.json`.
3. `chore(backend): multi-stage non-root Docker image`.
4. `chore(backend): combined coverage gate`.
5. `ci: backend checks, Docker smoke test and secret scan`.
6. `docs(backend): Task 6 handoff, README and plan`.

Before each commit:

- run `npx prettier --write` on the changed backend files;
- then `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e`;
- from commit 4 onward, also `npm run test:cov`.

Redirect test output to a file on Windows (handoff gotcha 4).

Push the branch and open a PR into `develop` titled `chore(backend): OpenAPI export, Docker image and CI (Task 6)`, with the `AGENTS.md` §8 fields. Wait for both workflows to finish on the PR. If a job fails, fix it with a new commit (no force-push) until both are green. Don't merge.

### Acceptance (the reviewer checks all of these)

- **OpenAPI:**
  - `docs/api/openapi.json` is committed and contains `/v1/health/live` and `/v1/health/ready` with schemas and the four security schemes.
  - Running `npm run openapi:export` twice produces no diff.
  - The drift test fails when the file is edited by hand.
- **Docker:**
  - The image builds in CI, runs as non-root, and serves `/v1/health/live` from the default command.
  - It contains no `.env`, tests or dev dependencies.
- **Coverage:** `npm run test:cov` passes the 80% global gate, with no threshold lowered and no new exclusions.
- **Workflows:**
  - Both are green on the PR.
  - Every action is pinned to a verified SHA, or listed as an open item.
  - Permissions are read-only, and no third-party actions are used.
- **Secret scan:** it runs on every PR, and the gitleaks binary is checksum-verified.
- **Scope:**
  - No changes to app behaviour or existing endpoints.
  - No repository settings, protection rules or secrets touched.
  - No `.env` committed.
- **Docs** updated as listed.

## Report back with

- **Part A:** the PR URL.
- **Part B:**
  - branch, commit hashes and PR URL;
  - red and green `Tests:` lines;
  - the `test:cov` coverage summary;
  - links to the two green workflow runs;
  - the action SHAs you pinned and where you verified them;
  - the gitleaks version;
  - the Docker base tag used;
  - any deviation from this brief and why;
  - open questions.
