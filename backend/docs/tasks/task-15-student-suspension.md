Task 15: save this brief as backend/docs/tasks/task-15-student-suspension.md, then implement it exactly.
Start only after the Task 14 PR is merged.

=== BRIEF START ===

# Task 15: admin student management, suspension and blocking

**FRs:**

- FR-112: admin can temporarily suspend or permanently block a student account, with a mandatory
  reason.
- FR-113: subscription validity during suspension is decided by the admin, case by case.
- FR-115: critical admin activities are audited.
- FR-003: a suspended or blocked student is logged out.

**Branch:** `feature/FR-112-student-suspension` from up-to-date `develop`.

**Read first:**

- `AGENTS.md` §5 (deny suspended and blocked accounts)
- `backend/docs/handoff.md`, especially the session-deletion rule for Tasks 15 and 16 and the
  access decorators
- `backend/docs/tasks/task-10-roles-permissions.md`
- `backend/docs/tasks/task-11-audit-log.md`
- `backend/docs/tasks/task-14-student-guard-profile.md`

**GitHub rules:** unchanged.

**Process rules:**

- Commit red tests first, and paste the failing summary in your report. Every new test must fail
  on a real assertion before the fix.
- Every read a decision depends on happens inside the transaction, with the session.
- Check matchedCount and deletedCount on every write.
- Never remove a business rule to make tests pass.
- If something is unclear, stop and ask.

## Decided rules

- **Suspension doesn't change subscriptions** (approved decision). The admin uses FR-047
  adjustments, which come in Task 28.
  - Leave `// TODO(Task 28): subscription adjustments are separate (FR-047)` on the suspend
    service.
  - Add `subscriptionNote` to the suspend body: optional, at most 500 characters. Store it on the
    account and in the audit reason, so the admin can record what they decided.
- **States and transitions.** Anything else returns 409 `INVALID_STATE` and writes no audit event:

  | Action          | Allowed from            | Result      |
  | --------------- | ----------------------- | ----------- |
  | suspend         | `active`                | `suspended` |
  | lift suspension | `suspended`             | `active`    |
  | block           | `active` or `suspended` | `blocked`   |
  - `pending_deletion` students can't be suspended or blocked here. Task 16 owns that flow.
  - **Derived rule (report it for the user to confirm):** FR-112 says "permanently block", so
    this task adds **no** unblock endpoint.

- **Same transaction for each status change:**
  1. update the account's status, `statusReason`, `statusChangedAt` and `statusChangedBy`
     (the staff id);
  2. **delete the student's session** (`student_sessions`), so their next request returns 401
     `STUDENT_SESSION_INVALID` (FR-003);
  3. write the audit event.
- **Reason:** mandatory, 5–500 characters after removing control characters and trimming.
  Otherwise 400 `VALIDATION_FAILED`.

## Endpoints

All of these are under `/v1/admin/students`. Use real response schemas and `@ApiErrorResponses`
everywhere, with no `z.any()`.

| Method and path                               | Access                                         | Behaviour                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/admin/students`                      | `students.read`                                | Cursor-paginated (limit 1–100, default 25), newest first. Filters: `status`, `phone` (exact E.164), `q`. `q` is a case-insensitive prefix match on `fullName`, 2–50 characters, with the regex escaped and anchored. Items: id, fullName, phoneNumber, status, createdAt, lastSignInAt. No email or date of birth in the list. |
| `GET /v1/admin/students/:id`                  | `students.read`                                | Full profile plus status, statusReason, statusChangedAt, statusChangedBy and subscriptionNote. Policy acceptances (type, version, acceptedAt, source) are included **only** for staff who also have `audit.read`.                                                                                                              |
| `POST /v1/admin/students/:id/suspend`         | `students.suspend` + `@SensitiveStaffAction()` | Body `{ reason, subscriptionNote? }`                                                                                                                                                                                                                                                                                           |
| `POST /v1/admin/students/:id/lift-suspension` | `students.suspend` + sensitive                 | Body `{ reason }`                                                                                                                                                                                                                                                                                                              |
| `POST /v1/admin/students/:id/block`           | `students.suspend` + sensitive                 | Body `{ reason }`                                                                                                                                                                                                                                                                                                              |

- **Invalid id:** 404 `NOT_FOUND`.
- **Repeating the same state** (for example suspending an already suspended student) returns 409
  `INVALID_STATE`, not a silent no-op. The reason must be recorded for every real change.
- **Indexes:** add `{ status: 1, createdAt: -1 }` and `{ fullName: 1 }` (collation strength 2 if
  you use a collation; otherwise document the regex approach) on `student_accounts` in migration
  `0008-student-admin`. Register it, and make sure `up` is safe to re-run.

## Audit actions (add them to `AuditAction`)

```
student.suspend   student.lift_suspension   student.block
```

- **Target:** `{ type: 'student', id }`.
- **Reason:** the admin's reason. For suspension, add the subscription note after it, separated
  by `| subscription:`. The total must stay within 500 characters, so validate the combined
  length.
- **Metadata:** `{ fromStatus, toStatus, sessionRevoked: boolean }`. Never include the phone
  number, name or email.

## Out of scope

- An unblock endpoint (see the derived rule above).
- Subscription changes (Task 28).
- Notifying the student (Task 36 and later).
- Deletion and recovery (Task 16).

## Required tests (names include FR ids)

1. **FR-112:**
   - suspend → `suspended`, the session is deleted, and the student's next `GET /v1/me` returns
     401;
   - signing in again returns 403 `STUDENT_ACCESS_DENIED`;
   - lift suspension → `active`, and the student can sign in again.
2. **FR-112:** block from `active` and from `suspended` → `blocked`, the session is deleted, and
   sign-in returns 403. There is no unblock route.
3. **FR-112:** every rejected transition, including from `pending_deletion` and repeated states,
   returns 409 with no audit event and no change.
4. **FR-112:** a missing reason, a reason of 4 characters, 501 characters, or only control
   characters returns 400. A combined reason and subscription note over 500 characters returns 400.
5. **FR-115:** each change writes exactly one audit event with the right metadata and the reason.
   A failure after the session delete leaves the status, session and event all unchanged.
6. **FR-113:** suspend stores `subscriptionNote` and changes no subscription data.
7. **Access:**
   - no session → 401;
   - no `students.read` → 403 on the list and detail;
   - no `students.suspend` → 403 on mutations;
   - a mutation without CSRF → 403;
   - without `X-Reauth-Token` → 401.
   - Acceptances appear in the detail only with `audit.read`.
8. **List:**
   - the filters work;
   - the `q` prefix match is case-insensitive;
   - regex metacharacters in `q` (`.*`, `(`, `$`) are treated as literal text;
   - cursor paging has no gaps or duplicates;
   - limit bounds;
   - no email or date of birth appears in list items.
9. **Concurrency:** two concurrent suspends of the same active student produce exactly one
   success and one 409, and one audit event.
10. **Logs:** no phone, email, name or token in logs. The reason text never appears in logs; it
    is stored only in the audit event and on the account.
11. **Migration 0008:** the indexes exist, `up` re-runs cleanly, and the registry up/down test
    passes.
12. **OpenAPI:** the routes, schemas and errors are documented, with no drift.

**Coverage:** keep the 90% thresholds for `src/modules/students/` and `src/modules/access/`. If
you add a new folder (for example `src/modules/student-admin/`), add a 90% threshold for it too.

## Manual demo (user)

1. Register a student (Task 13 emulator flow) and sign in.
2. As the Super Admin, use the dev staff session to call suspend with a reason and a fresh re-auth
   token. Add a small `npm run dev:staff-call` helper only if needed; otherwise document a
   `curl.exe` sequence.
3. The student's `GET /v1/me` returns 401, and student sign-in returns 403.
4. Lift the suspension; student sign-in works again.
5. `npm run audit:verify` prints OK.

Write these steps into `local-development.md` under "Student suspension (Task 15)".

## Docs

- `handoff.md`:
  - the student admin endpoints;
  - the state machine;
  - the no-unblock derived rule;
  - the new audit actions;
  - updated "What exists", test counts and coverage.
- `implementation-plan.md`: Task 15 → ✅.

## Commits

1. `docs(FR-112,FR-113): Task 15 brief`
2. `test(FR-112,FR-113,FR-115): student suspension, blocking, admin list and audit (red)`. Paste
   the failing summary.
3. `feat(FR-112,FR-113,FR-115): admin student management with suspension and blocking`
4. `docs(FR-112,FR-113): Task 15 handoff, local guide and plan`

Before each commit, run exactly what CI runs:

- prettier on the whole backend;
- lint and typecheck;
- `npm test` and `npm run test:e2e`;
- `npm run test:cov` (report global, students and access);
- `npm run openapi:export` with no drift;
- `gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`

## PR

Title: `feat(FR-112,FR-113,FR-115): student suspension and blocking (Task 15)`.

Include the `AGENTS.md` §8 fields, security impact **yes**, and this checklist:

- the status change, session deletion and audit event happen in one transaction;
- a suspended or blocked student is logged out immediately and can't sign in;
- a mandatory reason is recorded;
- only allowed transitions are possible, with no unblock;
- re-auth is required;
- the list exposes no email or date of birth;
- `q` is regex-safe;
- subscriptions are untouched.

If GitHub returns 403, give the compare URL, title and full body. Wait for `backend-ci` and
`scan` to be green. Don't merge.

## Report back with

- branch, commit hashes and PR URL;
- red and green `Tests:` lines;
- coverage (global, students and access);
- CI links;
- confirmation of the no-unblock derived rule;
- deviations;
- open questions.
  === BRIEF END ===
