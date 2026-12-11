# Task 6a: error contract, pinned MongoDB version, always-reporting CI, coverage headroom, local development on Atlas

**Branch:** `chore/backend-06a-followups`, created from up-to-date `develop` (`git switch develop`, `git pull`, `git switch -c chore/backend-06a-followups`).
**Gate:** none. Start now.
**Commit scope:** `backend` for backend code, `ci` for workflow files, `docs(backend)` for docs. Foundation work, so no FR ids.
**Read first:** `AGENTS.md`, [../README.md](../README.md), [../handoff.md](../handoff.md) (all gotchas), [task-06-openapi-docker-ci.md](task-06-openapi-docker-ci.md), and the current `.github/workflows/backend.yml`, `src/modules/health/health.controller.ts` and `test/openapi/openapi.e2e-spec.ts`.
**You have GitHub read and write access.** The "GitHub rules" in the Task 6 brief apply unchanged: never push to `develop`, `staging` or `production`; never force-push; never merge; never change repository settings, branch protection, rulesets, Actions settings, secrets or variables.

## Goal

Five small foundation items, so Phase 1 starts on a clean base:

1. Every error response has one documented shape in the OpenAPI contract, starting with `/v1/health/ready`'s 503.
2. Tests, CI and Atlas use the same MongoDB server version, set in one place.
3. Backend CI reports a status on every PR, so the user can make it a required check.
4. Global branch coverage has headroom: at least 82%.
5. Local development runs against MongoDB Atlas instead of Docker.

## Out of scope

- Any new endpoint or behaviour change. `/v1/health/live` and `/v1/health/ready` behave exactly as now.
- Lowering any coverage threshold or adding coverage exclusions.
- Deployment, AWS, Lightsail (Task 7).
- Creating or changing anything in Atlas, Firebase, AWS or GitHub settings. You write instructions; the user does the setup.
- Any new dependency. If you think one is needed, stop and ask.

## Item 1: shared error contract

**Files**

| File                                      | Change                                                           |
| ----------------------------------------- | ---------------------------------------------------------------- |
| `src/core/errors/error-response.ts` (new) | `ErrorResponseSchema`, `ErrorResponseDto`, `ApiErrorResponses()` |
| `src/modules/health/health.controller.ts` | Document the 503 on `ready`                                      |
| `docs/api/openapi.json` (repo root)       | Regenerated with `npm run openapi:export`                        |
| `test/openapi/openapi.e2e-spec.ts`        | New assertions                                                   |

**`ErrorResponseSchema`** (zod), matching what `GlobalExceptionFilter` already returns:

```ts
z.object({
  error: z.object({
    code: z.string().describe('Stable, machine-readable error code, e.g. NOT_READY'),
    message: z.string().describe('Human-readable message. Never contains request input or secrets.'),
    details: z.unknown().optional().describe('Optional structured details'),
  }),
});
```

- `class ErrorResponseDto extends createZodDto(ErrorResponseSchema) {}`.
- Make it appear once in `components.schemas` under the name `ErrorResponse`, and have every error response reference it with `$ref`. Check how `nestjs-zod` 5.6 names and registers component schemas for `createZodDto` classes (read `node_modules/nestjs-zod` and its README; don't guess). If the default name isn't `ErrorResponse`, use the library's supported way to set it, for example zod `.meta({ id: 'ErrorResponse' })` if that's what the installed version supports.
- Don't change `GlobalExceptionFilter` or `AppError`. The schema describes the existing output.

**`ApiErrorResponses(...responses)`**: a decorator built with Nest's `applyDecorators` and `@ApiResponse` from `@nestjs/swagger`, so each route lists the error statuses it returns:

```ts
@ApiErrorResponses({ status: HttpStatus.SERVICE_UNAVAILABLE, description: 'A dependency is down (code NOT_READY)' })
```

- Each entry sets `status`, `description` and `type: ErrorResponseDto`.
- Don't add global or default error responses to every route. Each route lists only what it can return.

**Apply it** to `GET /v1/health/ready` for 503 `NOT_READY`. Leave `/v1/health/live` as it is: it has no error response of its own.

**Tests** (add to `test/openapi/openapi.e2e-spec.ts`):

1. `components.schemas.ErrorResponse` exists and has the required `error` object with `code` and `message` strings.
2. `paths['/v1/health/ready'].get.responses['503']` exists and its JSON schema is a `$ref` to `#/components/schemas/ErrorResponse`.
3. The existing byte-for-byte drift test still passes after `npm run openapi:export`.

Also add an API test in `test/health/ready.e2e-spec.ts` that parses the real 503 body with `ErrorResponseSchema.parse(...)`, so the contract and the filter output can't drift apart.

**Handoff rule to add:** every new route uses `@ZodResponse` for its success response and `@ApiErrorResponses(...)` for every error status it can return.

## Item 2: one MongoDB server version

**Ask the user first.** The pinned version must match the MongoDB version of the Atlas cluster the user creates for local development (Item 5) and later for dev and staging. Ask: "Which MongoDB version does your Atlas `yoga-local` cluster run (shown in the Atlas cluster overview, e.g. 8.0.x)?" Don't guess and don't proceed with Item 2 until you have the answer. Items 1, 3 and 4 can proceed meanwhile.

Then:

- Pin the mongod version in exactly one place: `backend/package.json`:

  ```json
  "config": { "mongodbMemoryServer": { "version": "<X.Y.Z>" } }
  ```

  Use the latest patch release of the Atlas major.minor that `mongodb-memory-server` 12 can download for Ubuntu (CI) and Windows (local). Check this by running the tests locally on Windows; CI checks Ubuntu.

- Confirm `mongodb-memory-server` reads this key (check its docs or source in `node_modules`). Remove any other place that sets a mongod version, if one exists.
- Include the version in the CI cache key for `~/.cache/mongodb-binaries` in `.github/workflows/backend.yml`, e.g. `mongodb-${{ runner.os }}-<X.Y.Z>-${{ hashFiles('backend/package-lock.json') }}`. Read the version from `package.json` in a step (for example with `node -p "require('./package.json').config.mongodbMemoryServer.version"`) rather than duplicating the literal.
- Test: `test/build/mongo-version.spec.ts` (unit) asserts that `package.json` has `config.mongodbMemoryServer.version` matching `/^\d+\.\d+\.\d+$/`.
- Record the version and the "pin follows Atlas" rule in `handoff.md` (stack and gotchas).

## Item 3: Backend CI that always reports

The current `backend.yml` has workflow-level `paths` filters, so it doesn't run on PRs that only touch mobile or docs. A required check would then wait forever. Restructure it:

1. **Remove** the `paths` filters from both `pull_request` and `push` triggers. Keep the branches and the concurrency group.
2. **Add a `changes` job** (`ubuntu-latest`, `timeout-minutes: 5`) using plain git only, no third-party actions:
   - Checkout with `fetch-depth: 0` and `persist-credentials: false` (same pinned checkout SHA as now).
   - Compute the base: for `pull_request`, `${{ github.event.pull_request.base.sha }}`; for `push`, `${{ github.event.before }}`. If the base is missing or all zeros (a new branch), treat it as "changed".
   - `git diff --name-only "$base" "${{ github.sha }}"` and set the output `backend=true` when any path starts with `backend/` or `docs/api/`, or equals `.github/workflows/backend.yml`. Otherwise `backend=false`.
   - Write the output to `$GITHUB_OUTPUT`. Print the decision and the matched paths.
   - Pass event values through `env:`, not by interpolating `${{ }}` inside the script, to avoid script injection.
3. **`checks`:** add `needs: changes` and `if: needs.changes.outputs.backend == 'true'`. Steps unchanged apart from the cache key (Item 2).
4. **`docker`:** keep `needs: checks`. Add `if: needs.changes.outputs.backend == 'true'` and include `changes` in `needs` (`needs: [changes, checks]`).
5. **Add the aggregate job `backend-ci`:**
   - `needs: [changes, checks, docker]`, `if: always()`, `runs-on: ubuntu-latest`, `timeout-minutes: 5`.
   - Fail if any of `needs.*.result` is `failure` or `cancelled`. Pass if they are all `success` or `skipped`.
   - Implement with `env:` values from `needs.changes.result`, `needs.checks.result` and `needs.docker.result` and a small bash check. No third-party actions.
6. Keep `permissions: contents: read`, the full-SHA action pins with version comments, and `persist-credentials: false`.

**Verify on the PR:**

- The PR itself changes `backend/` and the workflow, so all jobs run and `backend-ci` passes.
- Also prove the skip path: push a temporary commit to your branch that changes only a file outside `backend/`, `docs/api/` and the workflow. Use a throwaway file such as `docs/ci-skip-probe.md`. Confirm `checks` and `docker` show as skipped and `backend-ci` passes. Then revert that commit with a new commit (no force-push) and confirm the final run is green. Link both runs in your report.

**Tell the user in your report** (don't do it yourself) to set `backend-ci` and `scan` as required status checks on `develop`, `staging` and `production`.

## Item 4: branch coverage at least 82%

- Run `npm run test:cov` and read `coverage/all/lcov.info` (or the HTML report) to find uncovered branches.
- Add focused tests for real uncovered branches until global branch coverage is at least 82%. Likely candidates: error paths in `global-exception.filter.ts` (`toErrorResponse` for each exception type, `headersSent`), `config.schema.ts` refinements, `migration-runner.ts` failure paths, `request-id.ts`. Test behaviour, not implementation details.
- Don't lower thresholds, don't add `/* istanbul ignore */` comments or exclusions, and don't change production code just to raise coverage.
- Report the before and after coverage summary and list the files you added tests for.
- Leave the global threshold at 80%. Don't raise it in this task.

## Item 5: local development on MongoDB Atlas

The user decided: no Docker locally. Developers run the API and jobs against MongoDB Atlas. Automated tests stay on the in-memory replica set.

**Files**

| File                                | Change                                                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `backend/docker-compose.yml`        | Delete                                                                                                            |
| `backend/docs/local-development.md` | New guide (below)                                                                                                 |
| `backend/.env.example`              | Atlas placeholder URI                                                                                             |
| `backend/README.md`                 | Short "Local development" section linking the guide                                                               |
| `backend/docs/README.md`            | Link the guide in "In this folder"                                                                                |
| `backend/docs/handoff.md`           | Remove the `docker-compose.yml` row from the module table and the compose wording in gotcha 7; point to the guide |

**`backend/docs/local-development.md`** must cover, in this order:

1. **What runs where:** local `start:api`, `start:jobs`, `migrate:*` and the diagnostic demo use Atlas; `npm test`, `npm run test:e2e`, `npm run test:cov` and CI use the in-memory replica set and need no Atlas.
2. **One-time Atlas setup (done by each developer or the project admin):**
   - Atlas project `yoga-local`, separate from dev, staging and production projects.
   - One free M0 cluster on AWS in Mumbai (`ap-south-1`).
   - One database per developer, named `yoga_local_<name>`.
   - One database user per developer, with the built-in `readWrite` role on their own database only. Don't use `atlasAdmin` or any-database roles.
   - Network access: add only the developer's own IP address. Never add `0.0.0.0/0`.
   - Note: M0 is a replica set, so transactions work, but it is shared, small and has no backups. It is for local development only.
3. **Configure:** copy `.env.example` to `.env`, set `MONGODB_URI` to the developer's `mongodb+srv://` URI and `MONGODB_DB` to their database. `.env` is git-ignored; never commit it or paste the URI anywhere.
4. **Run:** `npm ci`, `npm run migrate:up`, `npm run migrate:status`, `npm run start:api` (then `curl.exe -s http://localhost:3000/v1/health/ready`), `npm run start:jobs`, and the diagnostic demo (`npm run jobs:enqueue-diagnostic` twice, then `start:jobs` logs `diagnostic job ran` once).
5. **Data rules:** disposable test data only. Never copy production or staging data, and never use real student phone numbers, emails or names.
6. **Not covered yet:** object storage for local runs (needed from Task 19) is an open decision to make before Phase 2.
7. **Troubleshooting:** IP not on the access list (connection timeout), wrong database user role (not authorized), changing networks (update the IP).

**`.env.example`:** replace the `MONGODB_URI` and `MONGODB_DB` lines with:

```
# Your own Atlas user and database (see docs/local-development.md)
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB=yoga_local_<name>
```

Keep `APP_ENV=dev` and the other keys. Placeholders only, no real values. The config schema already accepts `mongodb+srv://`; confirm the existing config tests still pass.

**Manual check (paste the output):** follow your own guide against the user's Atlas `yoga-local` cluster. Ask the user to create the cluster, their database user and the IP access entry, and to put the URI in their local `.env` themselves; never ask them to send you the URI or password. Then run `migrate:up`, `migrate:status`, `/v1/health/ready` and the diagnostic demo. If the user can't set up Atlas yet, say so in the report and leave this check open. Don't block the PR on it.

## Docs to update

- `backend/docs/handoff.md`: Task 6a in "What exists"; the pinned MongoDB version in the stack; the error-contract and "pin follows Atlas" rules; CI now always reports through `backend-ci`; local development on Atlas; updated test counts and coverage.
- `backend/docs/implementation-plan.md`: Task 6a → ✅.
- `backend/docs/README.md`: link `local-development.md`.

## Commit sequence

1. `test(backend): error contract, ready 503 body, pinned mongod version and coverage tests (red)`. Run and paste the failing summary. The new coverage tests may already pass; that's fine, say so.
2. `feat(backend): shared ErrorResponse contract and ready 503 documentation`, including the regenerated `docs/api/openapi.json`.
3. `chore(backend): pin the mongod test version to the Atlas version`.
4. `ci: always-reporting backend-ci aggregate check`.
5. `chore(backend): local development on Atlas, remove docker-compose`.
6. `docs(backend): Task 6a handoff and plan`.

Before each commit:

- run `npx prettier --write` on the changed backend files;
- then `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` and `npm run test:cov`.

Redirect test output to a file on Windows (handoff gotcha 4).

Push and open a PR into `develop` titled `chore(backend): error contract, pinned MongoDB, always-reporting CI, Atlas local dev (Task 6a)`, with the `AGENTS.md` §8 fields. Security impact: yes (CI permissions unchanged, workflow restructured, Atlas access rules documented). Wait for all workflows to finish. Fix failures with new commits. Don't merge.

## Acceptance (the reviewer checks all of these)

- `components.schemas.ErrorResponse` exists; `/v1/health/ready` documents 503 with a `$ref` to it; the real 503 body parses with `ErrorResponseSchema`; the drift test passes.
- The mongod version is set only in `backend/package.json` `config.mongodbMemoryServer.version`, matches the Atlas major.minor the user gave, and is part of the CI cache key.
- `backend.yml` has no workflow-level `paths` filters. `changes`, `checks`, `docker` and `backend-ci` jobs exist. `backend-ci` passes when backend jobs succeed or are skipped and fails when one fails or is cancelled. Both a full run and a skip run are linked.
- Read-only permissions, full-SHA pins, no third-party actions, event values passed through `env:`.
- Global branch coverage ≥ 82% with the threshold unchanged and no new exclusions or ignore comments.
- `docker-compose.yml` is gone; `local-development.md` exists and follows the order above; `.env.example` has placeholders only; no `.env` committed.
- No behaviour change in `/v1/health/live` or `/v1/health/ready`.
- Lint, typecheck, unit tests, API tests, `test:cov` and `npx prettier --check .` pass.

## Report back with

- Branch, commit hashes and PR URL.
- Red and green `Tests:` lines.
- `test:cov` coverage summary before and after, and the files you added tests for.
- The Atlas MongoDB version the user gave and the pinned `X.Y.Z`.
- Links to the full CI run and the skip-path run.
- The manual Atlas check output, or why it is still open.
- The reminder for the user to set `backend-ci` and `scan` as required checks.
- Any deviation from this brief and why.
- Open questions.
