# Task 16: OTP-confirmed account deletion, 30-day recovery and idempotent purge

**FRs:**

- **FR-007:** account deletion requires confirmation and OTP.
- **FR-008:** deleted accounts have a 30-day recovery period.
- **FR-009:** recovery works through mobile OTP and restoration confirmation.
- **FR-010:** subscription validity continues during the recovery period.
- **FR-011:** after the period, personal, chat and progress data is permanently deleted, and legally required financial records are kept.
- **FR-118:** audit events are kept.

**Branch:** `feature/FR-007-deletion-recovery`, from up-to-date `develop`.

## Approved rules

- **Deletion:** OTP-confirmed deletion puts the account in `pending_deletion` for **30 days**, measured as `purgeAfter = deletionRequestedAt + 30 × 24 h` with the injected Clock. Ordinary student access is blocked; the Task 14 guard already returns 403.
- **Recovery:** during the window, recovery uses a fresh OTP plus an explicit restoration confirmation.
- **Subscriptions** keep running during the window (FR-010). Subscriptions do not exist yet; leave `// TODO(Task 28): subscription periods are untouched by deletion and purge (FR-010)` and change nothing.
- **Purge:** remove name, phone, email, date of birth, gender, session, Firebase user, and later chat/progress data through the purger registry. Keep `policy_acceptances`, audit events, and later financial records, all referring to the anonymised account id.

## Data and migration 0009

Add `deletionRequestedAt?`, `purgeAfter?`, `purgedAt?`, status `purged`, and `firebaseDeletionPending?: boolean` to student accounts. Register migration `0009-deletion`.

Change the unique phone and Firebase UID indexes to partial unique indexes with `partialFilterExpression: { <field>: { $exists: true } }`, dropping and recreating them idempotently and restoring the originals in `down`. Add `{ status: 1, purgeAfter: 1 }`. This allows multiple purged accounts with no phone or Firebase UID while retaining uniqueness for live accounts.

## Endpoints

### `POST /v1/me/deletion`

Use `@StudentAuth()` and a rate limit of 5 per IP per 15 minutes. Body: `{ idToken, confirmation: 'DELETE MY ACCOUNT' }`; the exact confirmation is required. Inside one transaction, verify a fresh phone token with `verifyForExchange(idToken, 'student-sensitive', session)`, require the UID to match the principal and the account to be active, set `pending_deletion`, `deletionRequestedAt` and `purgeAfter`, filtered by `{ _id, status: 'active' }`, check `matchedCount === 1`, delete the session and check `deletedCount`. Return `200 { status: 'pending_deletion', purgeAfter }`.

### Sign-in and recovery

Sign-in during the window returns `403 STUDENT_PENDING_DELETION` with `details: { purgeAfter }`; token consumption must roll back so the same token can be sent to recovery.

Add `POST /v1/auth/student/recovery`, public and rate-limited to 5 per IP per 15 minutes. Body: `{ idToken, deviceId, deviceName?, confirmation: 'RESTORE MY ACCOUNT' }`. In one transaction verify a fresh phone token, find the account by UID, return the same `409 RECOVERY_NOT_AVAILABLE` body for an unknown or non-pending account, return `410 RECOVERY_WINDOW_CLOSED` when `now >= purgeAfter`, otherwise update pending to active with a status filter and matched-count check, then create the session exactly as sign-in does. Return the normal sign-in shape with 201.

### Admin visibility

Task 15 list and detail show `pending_deletion` and `purged`. A purged detail contains only `id`, `status`, `purgedAt` and `createdAt`. Admin suspend, block and unblock of pending or purged accounts return 409.

## Purge

Register daily IST schedule `student.purge-due` at 03:00. Query due pending accounts in batches and enqueue one `student.purge` job per account with `dedupeKey: student.purge:<accountId>`.

The idempotent handler re-reads the account inside a transaction. A completed purged account stops; recovered or otherwise-not-due accounts stop without writes. A due account runs every registered `PersonalDataPurger` with the session, unsets PII, sets `purged`, `purgedAt` and `firebaseDeletionPending: true`, keeps Firebase UID temporarily, deletes the session, checks write counts, and records `student.purge` with actor `system`, the student target and `{ purgerCount }`.

Outside the transaction call `FirebaseUserAdmin.deleteUser(uid)`; `user-not-found` succeeds and other errors retry. Then use a transaction to unset Firebase UID and set `firebaseDeletionPending: false`. Re-running is safe, Firebase failure retains the pending flag, and a recovered account is never purged.

`PersonalDataPurger` is `{ name: string; purge(accountId, session): Promise<void> }`. This task registers the student purger; later chat and attendance tasks add theirs. `policy_acceptances`, `audit_events` and financial collections must never receive a purger.

After purge, the same phone can register as a new account with a new Firebase UID. Self-deletion and recovery write no audit events; add `student.purge` to `AuditAction`. Backups may retain purged data for up to 180 days; Task 46 restore procedures must re-run purge for accounts purged after the backup date.

## Required tests

- **FR-007:** exact confirmation, fresh OTP, session deletion, 401 on `/me`; wrong/missing/stale/replayed/other-user tokens and non-active accounts fail without changes.
- **FR-008 / FR-009:** pending sign-in includes `purgeAfter`; the same token recovers; recovery works at `purgeAfter - 1 ms` and returns 410 at `purgeAfter`; recovery restores active and creates a session.
- **FR-009:** wrong recovery confirmation is 400; active/unknown recovery has identical 409 bodies; non-phone provider is 403.
- **FR-011:** purge removes PII, session and Firebase user while keeping policy acceptances and audit events; account retains only id, status, purgedAt and createdAt.
- **FR-011 idempotency:** second run is unchanged; Firebase failure is retryable; recovered accounts are never purged.
- Scheduler tests cover 02:59:59, 03:00 IST, due filtering and duplicate-free enqueueing.
- Migration tests cover 0009 up, rerun, down, partial unique indexes and multiple purged accounts.
- Add re-registration, admin visibility/state, TODO/no-subscription-change, log redaction, OpenAPI and no-PII tests.

Keep the 90% threshold for `src/modules/students/` and add a 90% threshold for any new folder.

## Manual demo

1. Register, delete with OTP and exact confirmation, verify `/me` is 401 and sign-in is 403 with `purgeAfter`.
2. Recover and verify sign-in works.
3. Delete again, then run `npm run dev:purge-now '--' --account <id>`; this dev/test-only helper refuses non-dev/test environments.
4. Verify the account has no PII, policy acceptances remain, and `npm run audit:verify` prints OK.

Document the demo under `Account deletion and recovery (Task 16)` in `local-development.md`.

## Commits

1. `docs(FR-007,FR-008,FR-009,FR-010,FR-011): Task 16 brief`
2. `test(FR-007,FR-008,FR-009,FR-011): deletion, recovery window, purge job and indexes (red)`
3. `feat(FR-007,FR-008,FR-009,FR-011): OTP-confirmed deletion, 30-day recovery and idempotent purge`
4. `feat(FR-011): dev purge-now helper`
5. `docs(FR-007,FR-011): Task 16 handoff, local guide and plan`

Before each commit run whole-backend Prettier, lint, typecheck, `npm test`, `npm run test:e2e`, `npm run test:cov`, OpenAPI export with no drift, and scoped full-ref Gitleaks.

## PR

**Title:** `feat(FR-007,FR-008,FR-009,FR-010,FR-011): account deletion, 30-day recovery and purge (Task 16)`

Include the AGENTS.md §8 fields, security impact yes, and the data-deletion checklist: fresh single-use OTP and exact confirmation; pending accounts cannot use ordinary APIs; strict recovery boundary; idempotent purge and retry safety; Firebase deletion outside the transaction with retry; legal records and audit events kept under an anonymised id; partial unique indexes for re-registration; no PII in logs; and the backup restore note. Wait for `backend-ci` and `scan`; do not merge.
