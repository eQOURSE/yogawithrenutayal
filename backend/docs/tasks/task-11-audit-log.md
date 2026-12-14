Task 11: save this brief as backend/docs/tasks/task-11-audit-log.md, then implement it exactly.

=== BRIEF START ===

# Task 11: immutable audit log with a hash chain, written inside business transactions

**FRs:** FR-115 (critical admin activities are recorded), FR-116 (only the Super Admin and
specifically authorised staff can read them), FR-117 (immutable, including for the Super Admin),
FR-118 (permanent retention, subject to data-protection rules).
**Branch:** `feature/FR-115-audit-log` from up-to-date `develop`.
**Commits:** FR ids, e.g. `feat(FR-115,FR-117): ...`.
**Read first:** `AGENTS.md` (§4, §5 "Audit log is immutable…"), `backend/docs/README.md`,
`backend/docs/handoff.md`, `backend/docs/tasks/task-09-staff-sessions.md`,
`backend/docs/tasks/task-10-roles-permissions.md`, `docs/decisions/phase-0-client-decisions.md`
(retention: audit events are kept, with anonymised account ids after purge).
**GitHub rules:** unchanged. Never create or change Atlas, Firebase or AWS resources.

## Goal

1. An `AuditService.record(event, session)` that writes one audit event **inside the caller's
   transaction**, so the audit row and the business change commit or roll back together.
2. Tamper evidence: every event stores `prevHash` and `hash`, forming one chain.
3. A read API for staff with `audit.read`, and no way to change or delete events through the
   application.
4. Audit writes for every `// TODO(Task 11)` left in Tasks 9 and 10, plus staff sign-in, sign-out
   and bootstrap.
5. A CLI that verifies the chain.

## Out of scope

- Audit events for later tasks. Those tasks add their own `record` calls.
- Atlas role setup. Document it in the handoff; the user sets it up for each environment in Task 7.
- Exporting audit events.
- Logging failed sign-ins. That's rate limiting and Firebase's job; log only successful
  security-relevant actions.

## Data (migration `0005-audit`, registered)

`audit_events`

```
{ _id: ObjectId, seq: number (1, 2, 3 …), at: Date,
  actor: { type: 'staff' | 'system' | 'cli', staffId?: ObjectId },
  action: string,                      // from the AuditAction union below
  target: { type: string, id: string },
  reason?: string,                     // max 500 chars; later tasks make it mandatory for some actions
  metadata: Record<string, string | number | boolean | null>,  // ids and flags only, never PII
  prevHash: string,                    // 64 hex chars; the genesis value is 64 zeros
  hash: string }
```

- Indexes: unique `seq`; `{ action: 1, seq: -1 }`; `{ 'actor.staffId': 1, seq: -1 }`;
  `{ 'target.type': 1, 'target.id': 1, seq: -1 }`.

`audit_chain`: a single document `{ _id: 'head', seq, hash }`.

- `up` creates both collections and inserts the head `{ seq: 0, hash: '0'.repeat(64) }` if it is
  missing. It must be safe to re-run.
- `down` drops both collections.

## Hashing (`src/modules/audit/audit-hash.ts`, pure)

- `canonicalize(value)`: deterministic JSON with sorted object keys, `Date` → ISO string,
  `ObjectId` → hex string, `undefined` keys dropped. Arrays keep their order.
- `computeHash(event without hash) = sha256(prevHash + '\n' + canonicalize(event))`, as hex.
- These are unit-tested pure functions, with no Mongo.

## AuditService.record(input, session)

- `session` is **required**. Calling it without a transaction is a programming error; throw.
- Steps, all inside the given session:
  1. Read `audit_chain.head`.
  2. Build the event with `seq = head.seq + 1`, `prevHash = head.hash`, `at = clock.now()`.
  3. Compute `hash` and insert the event.
  4. `updateOne({ _id: 'head', seq: head.seq }, { $set: { seq, hash } })`. If `matchedCount` is 0,
     throw a retryable error (concurrent writer).
- Concurrent transactions conflict on the head document. The driver's `withTransaction` retries
  transient write conflicts. Tests must prove that concurrent `record` calls still produce a
  gap-free, valid chain.
- Validate the input with zod:
  - `action` must be one of the `AuditAction` union;
  - `metadata` values must be primitives;
  - `metadata` keys must not be any of the log redaction's sensitive key names (phone, email,
    token and so on). Reuse that list from `redaction.ts`; don't copy it.
  - Invalid input throws `AUDIT_EVENT_INVALID` (500).
- Never log the event body.

`AuditAction` (`src/modules/audit/audit-actions.ts`), exactly these values for now:

```
staff.bootstrap        staff.sign_in          staff.sign_out
role.create            role.update            role.archive           role.restore
staff.invite           staff.update           staff.disable          staff.enable
```

## Wiring the existing actions (replace every `TODO(Task 11)`)

Each call goes inside the **same transaction** as the change. Where a change doesn't use a
transaction yet, wrap it in `TransactionRunner.run`.

| Action                                                       | Where                                                 | actor | target   | metadata                                                                          |
| ------------------------------------------------------------ | ----------------------------------------------------- | ----- | -------- | --------------------------------------------------------------------------------- |
| `staff.bootstrap`                                            | `staff:bootstrap` CLI, with the staff upsert          | `cli` | staff id | `{ isSuperAdmin: true, isOwner: true }`                                           |
| `staff.sign_in`                                              | `StaffService.signIn`, with the session insert        | staff | staff id | `{ provider: 'phone' \| 'password' }`                                             |
| `staff.sign_out`                                             | `StaffService.signOut`, with the revoke               | staff | staff id | `{}`                                                                              |
| `role.create`, `role.update`, `role.archive`, `role.restore` | `RolesService`                                        | staff | role id  | `{ permissionCount }`; `update` also has `changedFields` as a comma-joined string |
| `staff.invite`, `staff.update`                               | `StaffManagementService`                              | staff | staff id | `{ roleCount }`; `update` also has `changedFields`                                |
| `staff.disable`, `staff.enable`                              | `StaffManagementService`, with the session revocation | staff | staff id | `{ revokedSessions }` for disable                                                 |

- Never put a phone number, email, display name or token in metadata.
- Idempotent no-ops write **no** event. For example, archiving an already archived role, or
  disabling an already disabled staff member.
- The session id hash must not go into audit events.

## Read API

`GET /v1/admin/audit-events`, with `@RequirePermission('audit.read')`:

- Query: `action?`, `actorStaffId?`, `targetType?`, `targetId?`, `from?` and `to?` (ISO), `limit`
  (1–100, default 50), and `cursor` (opaque, encoding the last `seq`).
- Newest first, by `seq` descending.
- Response:
  `{ items: [{ id, seq, at, actor, action, target, reason?, metadata, hash, prevHash }], nextCursor? }`,
  with a real zod schema. Document the error responses (400, 401, 403).
- **No** `POST`, `PATCH`, `PUT` or `DELETE` route on audit events, and no method on the
  repository that updates or deletes them. Write a test that asserts both.

## Immutability and retention

- The repository exposes only `insert` (used by `AuditService`) and `find`/`page` (used by the read
  API and the verifier).
- **Handoff, for Task 7:** create an Atlas custom role for the API and jobs users with `insert` and
  `find` on `audit_events`, and `find` and `update` on `audit_chain`, but **no** `update`,
  `remove` or `dropCollection` on `audit_events`. Migrations run as the separate `migrator` user.
- **Retention:** events are permanent (FR-118). The Task 16 purge must not touch `audit_events`.
  Events reference staff and student ids only, so purging personal data leaves the log
  anonymised. Write this in the handoff for Task 16.

## Verify CLI (`src/cli/audit-verify.ts`, `npm run audit:verify`)

- Read events in `seq` ascending order, in batches (don't load everything at once).
- For each event, check that `seq` is previous + 1, `prevHash` equals the previous hash, and the
  recomputed `hash` equals the stored one. Also check that the head matches the last event.
- Print `OK: <n> events verified` (exit 0), or `BROKEN at seq <n>: <reason>` (exit 1). Never print
  metadata.
- Works in every environment and runs read-only. Built version: `node dist/cli/audit-verify.js`.

## Carried items

1. **Boot check:** reject any admin controller or handler with more than one path
   (`@Controller(['a', 'admin/x'])` or multiple paths on a handler). The error names the
   controller and method. Add a test.
2. **Staff demo:**
   - On a connection failure, print
     `API not reachable at <base url>. Is "npm run start:api" running?` and exit 1.
   - Default the base URL to `http://127.0.0.1:<PORT>` instead of `localhost`.
   - Add a test.
3. **Local guide:** in "Staff sign-in", set the password with
   `$env:DEV_STAFF_PASSWORD = Read-Host 'Staff password'` so it never lands in shell history, and
   add: "never paste passwords into chats, tickets or files".

## Coverage

Add a 90% threshold for `src/modules/audit/`.

## Required tests (red first; each must fail on a real assertion before the fix; names include FR ids)

1. **FR-117:** `canonicalize` is key-order independent and handles `Date` and `ObjectId`;
   `computeHash` changes when any field changes.
2. **FR-115:** `record` inside a transaction writes `seq` 1, 2, 3 with linked hashes. A
   transaction that throws after `record` leaves no event, and the head is unchanged.
3. **FR-115:** ten concurrent transactions that each record one event produce `seq` 1–10 with no
   gaps or duplicates, and the verifier passes.
4. `record` without a session throws. Invalid action, non-primitive metadata or a sensitive
   metadata key → `AUDIT_EVENT_INVALID`.
5. **FR-115:** each wired action writes exactly one event with the right actor, target and
   metadata. A failed business change writes none. Idempotent no-ops write none.
6. **FR-115:** sign-in audit and session commit together. If the sign-in transaction fails, there
   is neither a session nor an event.
7. **FR-116:** `GET /v1/admin/audit-events` returns 403 without `audit.read` and 200 for the Super
   Admin and for a role with `audit.read`. Filters, `limit` and cursor paging work; the order is
   newest first; an invalid cursor → 400.
8. **FR-117:** no write route exists for audit events (check the Nest router or the OpenAPI
   document), and the repository has no update or delete method.
9. **FR-117:** `audit:verify` passes on a clean chain. If an event's metadata, hash or `seq` is
   changed directly in Mongo, or an event is deleted, it reports `BROKEN at seq <n>` and exits 1.
10. No phone, email, display name or token in any audit event, log line or response.
11. Migration 0005 creates the collections, indexes and head; re-running `up` changes nothing; the
    registry up/down test passes.
12. The three carried items, each with its own test.
13. OpenAPI: the route, schemas and error responses; no drift.

## Manual demo (the user runs it)

1. `npm run migrate:up`, then `migrate:status` shows `0005 audit`.
2. Run the staff demo (`dev:staff-demo`). Sign-ins and sign-outs create audit events.
3. `npm run audit:verify` prints `OK: <n> events verified`.
4. In Atlas, change one character in any `audit_events` document's `metadata`. `audit:verify` must
   print `BROKEN at seq <n>`. Then change it back, and the verifier prints `OK` again.

Write these steps into `local-development.md` under "Audit log (Task 11)".

## Docs

- `handoff.md`:
  - the audit module, the "record inside the caller's transaction" rule, the `AuditAction` list
    and how later tasks add actions;
  - the metadata rules (ids and flags only);
  - the Atlas role for Task 7 and the retention note for Task 16;
  - the verify CLI;
  - updated "What exists", test counts and coverage.
- `implementation-plan.md`: Task 11 → ✅.

## Commit sequence

1. `docs(FR-115,FR-116,FR-117,FR-118): Task 11 brief`
2. `test(FR-115,FR-116,FR-117): audit hash chain, transactional writes, read API and verifier (red)`.
   Paste the failing summary.
3. `feat(FR-115,FR-117): audit events with a hash chain recorded inside business transactions`
4. `feat(FR-116): audit read API for audit.read`
5. `feat(FR-117): audit chain verify CLI`
6. `fix(FR-109,FR-110): boot check rejects multi-path admin routes; staff demo connection message`
7. `docs(FR-115,FR-116,FR-117,FR-118): Task 11 handoff, local guide and plan`

Before each commit: prettier, lint, typecheck, `npm test`, `npm run test:e2e`, `npm run test:cov`
(report the audit folder), `npm run openapi:export` with no drift, and gitleaks on the full
history.

## PR

Title: `feat(FR-115,FR-116,FR-117,FR-118): immutable audit log with hash chain (Task 11)`.

Include the `AGENTS.md` §8 fields, security impact **yes**, and a security checklist:

- events are written in the same transaction as the change;
- the hash chain is gap-free under concurrency;
- no update or delete path in code or API;
- reads need `audit.read`;
- no PII in events;
- the verifier detects tampering;
- the Atlas least-privilege role is documented.

If GitHub returns 403, give the compare URL, title and body. Wait for `backend-ci` and `scan` to
be green. Don't merge.

## Report back with

- branch, commit hashes and PR URL;
- red and green `Tests:` lines;
- coverage (global and audit);
- CI links;
- how concurrent writes are serialised, and the retry behaviour you saw;
- deviations;
- open questions.
  === BRIEF END ===
