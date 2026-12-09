# AGENTS.md — Yoga With Renu Tayal

Rules for any AI agent or developer working in this repo. Read fully before touching code.

## 1. Source of truth

- `docs/spec.md` defines the delivery phases (0–6) and maps them to requirements (FR-001–FR-136). The SRS linked from that plan defines product behaviour and acceptance. `AGENTS.md` defines engineering practices.
- Nothing outside `docs/spec.md` is in scope. Do not add features, screens, endpoints, or "nice to haves".
- Out of scope for launch (never build): live broadcasting/interaction, screen sharing, upcoming premiere listings, permanent paid archive, offline downloads, student-to-student/group chat, voice messages, separate instructor app, student web app, multilingual support, manual attendance edits.
- New request from the owner: do NOT implement. Record it as a change request; it is added to the next phase only after approval and a `docs/spec.md` update.
- Unresolved Phase 0 decisions (billing per channel, premiere edge cases, attendance/downtime rules, privacy/retention, infra) must not be guessed. Ask, or leave a `// TODO(Phase0): <decision>` and stop that task.
- Every task, branch, commit, and PR references its FR ids, e.g. `feat(FR-005): phone OTP sign-in`.

## 2. Repository layout

```
/mobile        Flutter app (Android + iOS, student)
/admin-web     Admin panel
/backend       API + jobs
/docs          SRS, architecture, API docs, schema, runbooks
/docs/spec.md  Phased implementation plan
/AGENTS.md     Repository engineering instructions
```

Backend/admin framework and database follow the Phase 0 infrastructure decision. Do not switch stack without an approved decision record in `/docs/decisions`.

## 3. Branching and deployment flow

Three long-lived branches:

| Branch | Purpose | Deploys to |
| --- | --- | --- |
| `develop` | Integration branch. All developer work lands here. | Dev environment |
| `staging` | Testing / QA / UAT. | Staging environment |
| `production` | Release code only. | Production + store releases |

Flow (strictly one direction):

```
feature/* ──PR──> develop ──PR──> staging ──(tested & approved)──PR──> production
```

Rules:
- No direct push to `develop`, `staging`, or `production`. Branch protection ON for all three.
- Developers branch from `develop`: `feature/FR-0xx-short-name`, `fix/FR-0xx-short-name`, `chore/<name>`.
- `develop -> staging` PR requires green CI and at least one review. After deployment, run the applicable phase acceptance checks on staging.
- `staging -> production` PR requires passing staging acceptance checks, QA sign-off, green CI, and at least one approval. Store releases require the specified client or lead approval and the written client acceptance in `docs/spec.md`.
- Hotfix: branch from `production`, PR to `production`, then back-merge into `staging` and `develop` immediately.
- Never merge `production` or `staging` code "sideways" except hotfix back-merges.
- Release tags on `production`: `vMAJOR.MINOR.PATCH`. Mobile build number increments every store build.
- Squash-merge into `develop`; merge commits for `develop -> staging -> production` so history is traceable.
- Critical deployment failures: automatic rollback; manual rollback path documented in `/docs/runbooks`.

## 4. Test-first workflow (mandatory)

For every task:

1. Read the FR ids and exit criteria in `docs/spec.md`.
2. Write failing tests first (red). Commit them: `test(FR-0xx): ...`.
3. Write the minimum code to pass (green).
4. Refactor with tests still green.
5. Open PR with tests + implementation. A PR with code but no tests is rejected.

Test requirements:
- Each FR has at least one test that references its id in the test name or description.
- Cover happy path, failure path, and edge cases from the `docs/spec.md` exit criteria (e.g. midnight IST rollover, duplicate provider events, expired subscription, resumed upload).
- Bug fix = first a failing regression test, then the fix.
- Time-dependent logic (IST day, midnight cutoff, 6 AM / 6 PM reminders, expiry windows, 30-day deletion window, 15-minute chat edit window) must use an injectable clock. Never call `DateTime.now()` / `Date.now()` directly in business logic.
- Jobs (attendance, reminders, extensions, notifications) must be idempotent; tests must prove retries create no duplicates.
- Routine PR tests are deterministic, with a controlled clock and no live network or shared state. Mock Firebase, payment providers, and storage at their boundaries.
- Run a separate payment integration suite in the Paytm staging environment. Use test credentials and transactions without real charges.
- Run staging acceptance checks on the agreed Android and iOS devices before production promotion. Use the staging services and provider sandbox transactions for any payment steps.

Test pyramid:
- Unit: domain logic, repositories, state management. Majority of tests.
- Widget tests (Flutter): every screen and reusable widget.
- Integration tests (`integration_test`): critical flows — sign-in, session transfer, purchase, playback access, deletion/recovery.
- Backend API/contract tests for every endpoint.
- Phase 6: E2E on Android 10+ and iOS 15+ device matrix, load test of 500 concurrent viewers.

Coverage gate (CI fails below): 80% overall on changed code; 90% on auth, payments, access control, and attendance logic.

## 5. Security rules (non-negotiable)

Follow OWASP MASVS (mobile) and OWASP ASVS / Top 10 (backend, admin).

**Secrets**
- Never commit secrets, API keys, keystores, `google-services.json` / `GoogleService-Info.plist` with prod values, `.env` files, service-account JSON, or payment keys.
- Secrets live in the cloud secret manager / CI secret store. Per-environment configs (dev / staging / prod) are separate. Rotate on suspected leak.
- Run secret scanning in CI and pre-commit.

**Authentication and sessions**
- Phone OTP via Firebase Auth. Verify Firebase ID tokens on the backend for every request; never trust client-sent user ids or roles.
- Students have one active application session per account (FR-003–004). A successful new-device login atomically replaces the active session on the server. Protected student API requests must verify that they belong to that session. Reject the old device's next protected API request and verify the transfer in a two-device test.
- Staff: simultaneous sessions allowed. Admin panel uses short-lived tokens, secure cookies (HttpOnly, Secure, SameSite), and CSRF protection.
- Rate-limit OTP requests, login, and chat sends. Lock out abuse.

**Authorization**
- Enforce access on the backend only; UI hiding is not security.
- Role-based permissions for staff (instructor chat vs support chat vs admin). Deny by default.
- Paid video access is decided by the server from the verified subscription record, never from client flags.
- A successful login on a new device immediately revokes the old device's premiere playback authorization. Stop playback on the old device as soon as it receives the revocation or detects that its playback authorization is no longer valid. Verify this with a two-device test while the old device is actively playing a premiere.
- Deny ordinary student API access to suspended, blocked, pending-deletion, and permanently purged accounts. A pending-deletion account can use the dedicated OTP-confirmed recovery flow during its recovery window.

**Payments**
- Use Paytm Payment Gateway with the client's Paytm Business account for launch subscription purchases, manual renewals and refunds ([decision record](docs/decisions/payments-paytm.md)). Apple In-App Purchase, Google Play Billing and Cashfree are not used for launch, except where a store's distribution policy makes a native flow mandatory.
- Restrict admin price and promo-code changes to the owner and audit each change. The backend is authoritative for prices, promos and GST: it calculates the net payable amount and creates the Paytm order for exactly that amount.
- Verify every purchase server-side with the provider. Never trust the client's "payment success".
- Webhooks: verify the Paytm checksum, check the order, merchant and amount against the stored order, confirm with the Transaction Status API, and handle duplicate, delayed, missing and out-of-order events idempotently.
- Store no card data. Represent INR amounts in integer paise and record amounts from verified Paytm transactions.

**Data protection**
- TLS everywhere. No cleartext HTTP (Android `usesCleartextTraffic=false`, iOS ATS on).
- Store tokens in `flutter_secure_storage` (Keystore/Keychain). Never in SharedPreferences, logs, or source.
- Encrypt data at rest (managed DB/storage encryption). Signed, expiring URLs for videos, chat attachments, invoices, and exports.
- No PII (phone numbers, chat content, tokens) in logs, crash reports, or analytics.
- Validate and sanitize all input server-side. Parameterized queries / safe ORM/ODM usage; guard against NoSQL/SQL injection.
- File uploads: validate type by content (not just extension), size (chat 5 MB: JPG/JPEG/PNG/PDF; video up to 8 GB MP4), scan/store outside web root, randomize names.

**Mobile hardening**
- Release builds: obfuscation (`--obfuscate --split-debug-info`), no debug flags, no `print`/verbose logging.
- Consider certificate pinning for the API (decide in Phase 0).
- Apply the approved Phase 0 capture/download protections for premieres (Android `FLAG_SECURE`, iOS screen-capture detection) per the approved decision.
- Detect and handle rooted/jailbroken devices only if approved in Phase 0.
- Do not request permissions that no FR needs.

**Privacy and compliance**
- Record policy version accepted at registration (FR in Phase 1).
- After OTP-confirmed deletion, keep the account pending deletion for 30 days. Allow recovery during that window through mobile OTP and explicit restoration confirmation. Subscription validity continues to run during the window. Once it closes, recovery is unavailable and data is purged per the approved retention rules (FR-007–011).
- Audit log is immutable, access-restricted, and records admin actions (suspensions, manual subscription changes, refunds, exports).
- Follow Play Store and App Store data-safety/privacy disclosures.

**Dependencies and supply chain**
- Pin versions; commit `pubspec.lock`. Add dependencies only when justified in the PR.
- CI runs `flutter pub outdated` + dependency vulnerability scan; fix high/critical before release.
- Prefer well-maintained, official packages.

**Reviews**
- Any change touching auth, payments, access control, or data deletion needs a security-focused review checklist in the PR.

## 6. Flutter standards

**Stack and structure**
- Latest stable Flutter + Dart, null-safe, sound types. Flavors: `dev`, `staging`, `prod` (matching the branches/environments).
- Feature-first clean architecture:

```
lib/
  core/            # theme, routing, errors, network, clock, config, utils
  features/
    <feature>/
      data/        # datasources, DTOs, repository impl
      domain/      # entities, repository interfaces, use cases
      presentation/# screens, widgets, state (controllers/blocs)
  shared/          # reusable widgets
test/              # mirrors lib/
integration_test/
```

- Dependency rule: presentation -> domain <- data. Domain has no Flutter or package imports.
- One state-management approach across the app (Riverpod or Bloc — pick once, record in `/docs/decisions`). No `setState` for business state.
- Dependency injection for everything testable (clock, repositories, API client, Firebase wrappers).
- Navigation via a single router (e.g. `go_router`); typed routes; auth guard on protected routes.

**Code quality**
- `flutter analyze` must pass with zero warnings; use `flutter_lints` or `very_good_analysis`.
- `dart format` enforced in CI.
- No business logic in widgets. Widgets stay small, `const` wherever possible.
- Handle loading, empty, error, and offline states on every screen.
- Immutable models (`freezed`/`equatable`); JSON codegen committed or generated in CI consistently.
- No hardcoded strings/colors/sizes; use theme tokens. Strings in one place (even though multilingual is out of scope, do not scatter literals).
- Use IST-aware date handling for premiere/attendance logic via the shared clock utility.
- Accessibility basics: semantic labels, minimum tap targets, text scaling support.
- Video player: landscape full-screen, server-synchronised entry, handle app background/foreground, reconnect, and midnight cutoff per approved premiere rules.

**Performance**
- Targets from SRS: playback startup ≤ 2 s on stable connectivity; API responses ≤ 1 s (excluding third-party/streaming). Use pagination, caching where safe, and avoid rebuild storms.

**Platforms**
- Android 10+ (API 29+) and iOS 15+ minimum.

## 7. CI/CD

On every PR:
1. `dart format --set-exit-if-changed`
2. `flutter analyze`
3. Unit + widget tests with coverage gate
4. Backend tests and lint
5. Secret and dependency scan
6. Build check (Android + iOS debug/flavor builds)

On merge:
- `develop` -> dev build/deploy
- `staging` -> staging build (internal testing tracks: Firebase App Distribution / TestFlight) + staging backend deploy
- `production` -> production deploy + store release build (manual approval gate)

Rules: no merge on red CI; no skipping hooks; DB migrations are versioned, reversible, and tested on staging first.

## 8. Commits and PRs

- Conventional Commits: `feat|fix|test|refactor|docs|chore(FR-0xx): message`.
- Small PRs, one task/FR group each.
- PR template must include: FR ids, what changed, tests added, security impact (yes/no), screenshots for UI, rollback notes.
- Do not mix refactors with feature work.

## 9. Agent behaviour rules

- Stay inside the task and its FR ids. If a task seems to need something not in `docs/spec.md`, stop and ask.
- Do not invent business rules. If `docs/spec.md` or the SRS is silent or ambiguous, ask and note it as an open decision.
- Tests first, always. Show the failing test before implementation.
- Do not modify `docs/spec.md`, branch protection, CI config, or secrets handling unless the task explicitly says so.
- Do not touch unrelated files or reformat untouched code.
- Never fabricate library APIs; check docs/pubspec before using a package.
- When done, summarize: FR ids covered, tests added, files changed, open questions.

## 10. Definition of done

- [ ] FR ids from `docs/spec.md` implemented and referenced
- [ ] Tests written first, passing, coverage gate met
- [ ] `flutter analyze` and format clean
- [ ] Security checklist applied (Section 5)
- [ ] No secrets/PII in code or logs
- [ ] Verified on Android and iOS where applicable
- [ ] PR reviewed and merged into `develop`
- [ ] CI and review completed before promotion to `staging`
- [ ] Applicable phase exit criteria verified on `staging` before promotion to `production`
