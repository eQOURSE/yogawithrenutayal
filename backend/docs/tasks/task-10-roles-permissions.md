Task 10: save this brief as backend/docs/tasks/task-10-roles-permissions.md, then implement it exactly.

=== BRIEF START ===

# Task 10: custom roles, permission catalogue, deny-by-default guard, staff management

**FRs:** FR-109 (Super Admin creates custom roles and assigns permissions), FR-114 (staff work
through the admin panel), FR-110 (staff accounts), FR-116 (audit access only for Super Admin
and specifically authorised users; enforced here through a permission, logged in Task 11).
**Branch:** `feature/FR-109-roles-permissions` from up-to-date `develop`.
**Commits:** FR ids, e.g. `feat(FR-109,FR-114): ...`.
**Read first:** `AGENTS.md` (§4, §5 authorisation), `backend/docs/README.md`, `backend/docs/handoff.md`,
`backend/docs/tasks/task-09-staff-sessions.md`, `docs/decisions/phase-0-client-decisions.md`.
**GitHub rules:** unchanged. Never create or change Firebase, Atlas or AWS resources yourself,
except what the staff-invite endpoint does at runtime against the configured project.

## Owner-approved rules (don't change)

- One Super Admin at launch, who is also the owner. The full custom-role system is still built,
  so more roles can be created later without code changes.
- `isSuperAdmin` and `isOwner` are set only by `staff:bootstrap`. No API can grant, remove or
  transfer them.
- **Deny by default:** an admin route without an explicit access declaration must not boot.
- Sensitive staff actions need fresh authentication within 5 minutes: role changes and adding,
  removing, disabling or re-enabling staff.

## Out of scope

- Audit events. Task 11 adds them for every mutation here; leave a single
  `// TODO(Task 11): audit <action>` at each mutation point, and nothing else.
- Owner-only billing actions (Task 26 uses `isOwner`).
- Student accounts. Sending emails from the backend.
- The admin web panel.

## Permission catalogue (`src/modules/access/permissions.ts`)

A typed constant. Each entry has a key, a group and a one-line description. Exactly these keys:

| Key                             | Used from                                                    |
| ------------------------------- | ------------------------------------------------------------ |
| `staff.manage`                  | Task 10: invite, edit, disable or enable staff, assign roles |
| `roles.manage`                  | Task 10: create, edit or archive roles; read the catalogue   |
| `audit.read`                    | Task 11                                                      |
| `content.manage`                | Task 12: FAQs and policies                                   |
| `students.read`                 | Task 14 onward                                               |
| `students.suspend`              | Task 15                                                      |
| `students.subscriptions.adjust` | Task 28                                                      |
| `media.manage`                  | Task 18 onward                                               |
| `premieres.schedule`            | Task 22                                                      |
| `free-videos.manage`            | Task 25                                                      |
| `refunds.decide`                | Task 33                                                      |
| `payments.read`                 | Task 31                                                      |
| `notifications.send`            | Task 38                                                      |
| `system.manage`                 | Task 39                                                      |
| `chat.instructor`               | Task 41                                                      |
| `chat.support`                  | Task 41                                                      |
| `reports.read`                  | Task 44                                                      |
| `reports.export`                | Task 45                                                      |

Plan prices and promo codes are owner-only (`isOwner`), not permissions. Note this in the file.

## Data (migration `0004-roles`, registered)

`roles`:

```
{ _id, name, nameKey (lowercase, trimmed), description, permissions: string[],
  status: 'active' | 'archived', createdAt, updatedAt }
```

- Unique index on `nameKey`.
- Permissions are validated against the catalogue on every write.

`staff_accounts`: add an index on `roleIds`. `up` must be safe to re-run; `down` reverses it.

## Effective permissions (`AccessService`)

- `effectivePermissions(staff)`:
  - Super Admin → every catalogue key.
  - Otherwise → the union of permissions from the staff member's **active** roles.
  - Archived roles and unknown keys grant nothing.
- Computed per request from the database. No cache, so a role change applies on the next request.
- `GET /v1/admin/me` adds `permissions: string[]`, sorted.

## Guards and decorators (`src/modules/access/`)

- `@RequirePermission(...keys)`: runs the staff session check (Task 9 `StaffAuthGuard`), then
  checks that the staff member has **all** the listed keys. Otherwise `PERMISSION_DENIED` (403).
  The body never says which permission was missing.
- `@StaffSelf()`: a staff session is enough. Use it for `/me` and sign-out.
- `@PublicAdminRoute()`: no session. Use it only for staff sign-in.
- `@SensitiveStaffAction()`: also requires header `X-Reauth-Token`, a fresh Firebase ID token.
  - Verify it with `IdentityService.verifyForExchange(token, 'staff-sensitive')` (5-minute
    freshness, revocation, replay).
  - Its `uid` must equal the session staff member's `firebaseUid`.
  - Missing or stale: `REAUTH_REQUIRED` (401). Wrong user: `PERMISSION_DENIED` (403).
  - Runs after the permission check and the CSRF check.
- **Boot-time check** (`AdminRouteAccessCheck`, on module init):
  - Use Nest's `DiscoveryService` and `MetadataScanner`. Check their real APIs in node_modules.
  - Every route whose path starts with `/v1/admin` must carry exactly one of `RequirePermission`,
    `StaffSelf` or `PublicAdminRoute`. Otherwise throw at startup, naming the controller and
    method.
  - `PublicAdminRoute` is allowed only on `POST /v1/admin/auth/sessions`; anywhere else, also
    throw.
- Move the existing Task 9 routes onto these decorators without changing their behaviour.
- Add the `X-Reauth-Token` header to the CORS `allowedHeaders` and to the log redaction keys,
  each with a test.
- OpenAPI: add a security scheme `reauth-token` (apiKey, header `X-Reauth-Token`) and use it on
  sensitive routes.

## Endpoints

All of these are documented with `@ZodResponse` and `@ApiErrorResponses`. All mutations need
CSRF. Ids are validated with `parseObjectId`, and an invalid id returns `NOT_FOUND`.

| Method and path                    | Access                     | Behaviour                                                                                                                                                                                                    |
| ---------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/admin/permissions`        | `roles.manage`             | The catalogue: key, group, description                                                                                                                                                                       |
| `GET /v1/admin/roles`              | `roles.manage`             | All roles, active first, then by name; filter `?status=`                                                                                                                                                     |
| `POST /v1/admin/roles`             | `roles.manage` + sensitive | Create. Name 2–60 characters, unique case-insensitively (`ROLE_NAME_TAKEN` 409). Description up to 200 characters. Permissions: a non-empty list of catalogue keys with no duplicates (`VALIDATION_FAILED`). |
| `PATCH /v1/admin/roles/:id`        | `roles.manage` + sensitive | Change name, description or permissions. Archived roles can't be edited (`ROLE_ARCHIVED` 409).                                                                                                               |
| `POST /v1/admin/roles/:id/archive` | `roles.manage` + sensitive | Archive. Staff keep the `roleId`, but it grants nothing. Idempotent.                                                                                                                                         |
| `POST /v1/admin/roles/:id/restore` | `roles.manage` + sensitive | Restore. Idempotent.                                                                                                                                                                                         |
| `GET /v1/admin/staff`              | `staff.manage`             | Cursor-paginated list: id, displayName, status, isSuperAdmin, isOwner, roleIds, lastSignInAt. **No phone or email in the list.**                                                                             |
| `GET /v1/admin/staff/:id`          | `staff.manage`             | Detail, including phone and email                                                                                                                                                                            |
| `POST /v1/admin/staff`             | `staff.manage` + sensitive | Invite: `{ displayName, phoneNumber (E.164), email, roleIds }`. Creates or links the Firebase user (see below), then inserts a staff account (`status: active`, `isSuperAdmin: false`, `isOwner: false`).    |
| `PATCH /v1/admin/staff/:id`        | `staff.manage` + sensitive | Change `displayName` and `roleIds` only                                                                                                                                                                      |
| `POST /v1/admin/staff/:id/disable` | `staff.manage` + sensitive | `status: disabled`, and **revoke all of that staff member's sessions** in the same transaction. Idempotent.                                                                                                  |
| `POST /v1/admin/staff/:id/enable`  | `staff.manage` + sensitive | `status: active`. Idempotent.                                                                                                                                                                                |

**Staff management rules**

- Nobody can disable, edit the roles of, or otherwise change the Super Admin through these
  endpoints: `STAFF_PROTECTED` (403).
- A staff member can't disable themselves: `STAFF_PROTECTED`.
- `roleIds` must all refer to existing **active** roles (`ROLE_NOT_FOUND` 422), with no
  duplicates and at most 20.
- Duplicate phone, email or Firebase user: `STAFF_ALREADY_EXISTS` (409), with the same message
  for each case.

## Staff invite and Firebase

- Move the Firebase Admin user calls used by `staff:bootstrap` behind one port,
  `FirebaseUserAdmin`, in `src/platform/firebase/`: `getUserByEmail`, `getUserByPhoneNumber`,
  `createUser` and `updateUser`, with `user-not-found` mapped to `undefined`. Use it from both the
  bootstrap CLI and the invite endpoint. The bootstrap behaviour must not change; its tests must
  still pass.
- Invite uses the same rules as bootstrap:
  - If email and phone belong to different Firebase users, refuse with `STAFF_ALREADY_EXISTS`.
  - Otherwise create the user, or link both identifiers to the existing one.
  - Never set a password, and never set `emailVerified: true`.
- Order: validate input and roles → check the database for duplicates → Firebase → insert the
  staff account. If the insert fails after Firebase work, the Firebase user stays. A retry must
  link to it without creating a duplicate.
- The invited staff member signs in with phone OTP on the admin panel, or sets a password
  through Firebase's "forgot password" flow on the panel. The backend sends no emails.
  Document this in the handoff.

## Carried fix from the Task 9a review

In `scripts/dev/staff-demo.ts`, step 6 should print the status of every sub-request (first
sign-in, second sign-in, sign-out, `/me`), not just the final `/me`. Update the test.

## Coverage

Add a 90% threshold for `src/modules/access/` in `jest.cov.config.js`.

## Required tests (red first; every new test must fail before the fix; names include the FR id)

1. **FR-109:** catalogue endpoint lists exactly the keys above.
2. **FR-109:** create a role, list it, edit it, archive it, restore it. Archived roles can't be
   edited. Duplicate names are rejected case-insensitively. Unknown, duplicate and empty
   permissions are rejected.
3. **FR-109:** a staff member with a role that has `roles.manage` can call role routes; after the
   role is archived, or the permission removed, the next request returns 403.
4. **FR-109:** the Super Admin has every permission. A staff member with no roles gets 403 on
   every permission route, and `/me` still works for them.
5. **Deny by default:** a test-only module with an undecorated `/v1/admin` route fails
   `app.init()` with a message naming it. A `PublicAdminRoute` on any other path also fails.
   Every route in `ApiModule` passes the check.
6. **Sensitive:** a mutation without `X-Reauth-Token` → 401 `REAUTH_REQUIRED`; with a token for
   another uid → 403; with a stale token → 401; with a replayed token → 409; with a fresh token →
   success.
7. **CSRF** still applies on every new mutation.
8. **FR-114:** invite creates the Firebase user (fake `FirebaseUserAdmin`) and the staff account
   without the Super Admin or owner flags. Duplicates → 409. Different-users conflict → 409 and
   no writes. Retry after an insert failure links without duplicates.
9. **FR-114:** disable revokes every session of that staff member, and their next request → 401.
   Enable lets them sign in again. Disabling self or the Super Admin → 403. Editing the Super
   Admin's roles → 403.
10. The staff list never contains phone or email. Detail does, and only with `staff.manage`.
11. `/me` returns sorted effective permissions.
12. Logs and error bodies never contain the reauth token, phone or email.
13. Migration 0004 indexes, and the registry up/down test.
14. OpenAPI: all routes, the `reauth-token` scheme and error responses. No drift.
15. Bootstrap tests still pass through `FirebaseUserAdmin`.
16. The staff-demo step 6 output fix.

## Docs

- `handoff.md`:
  - access module, catalogue, decorators, boot check, sensitive actions with `X-Reauth-Token`,
    staff-management rules and how invited staff sign in;
  - update "What exists", test counts and coverage.
- `implementation-plan.md`: Task 10 → ✅.

## Commit sequence

1. `docs(FR-109,FR-114): Task 10 brief`
2. `test(FR-109,FR-114,FR-116): roles, permissions, deny-by-default and staff management (red)`.
   Paste the failing summary.
3. `refactor(FR-110): FirebaseUserAdmin port shared by bootstrap and invite`. Bootstrap tests
   stay green in this commit.
4. `feat(FR-109,FR-114,FR-116): roles, permission guard, boot check and staff management`
5. `fix(FR-110,FR-111): staff demo step 6 shows every sub-request`
6. `docs(FR-109,FR-114): Task 10 handoff and plan`

Before each commit: prettier on the changed files, then lint, typecheck, `npm test`,
`npm run test:e2e`, `npm run test:cov`, `npm run openapi:export` with no drift, and gitleaks on
the full history.

## PR

Title: `feat(FR-109,FR-114,FR-116): roles, permissions and staff management (Task 10)`.

Include the `AGENTS.md` §8 fields, security impact **yes**, and a security checklist:

- deny by default enforced at boot;
- permissions computed server-side on every request;
- Super Admin and owner can't be granted or changed through the API;
- sensitive actions need a fresh, same-user, single-use token;
- disabling staff revokes their sessions;
- no phone or email in lists or logs;
- CSRF on every mutation;
- no permission names leaked in 403 bodies.

If GitHub returns 403, give the compare URL, title and body. Wait for `backend-ci` and `scan`
to be green. Don't merge.

## Report back with

- branch, commit hashes and PR URL;
- red and green `Tests:` lines;
- coverage (global and access);
- CI links;
- the Nest discovery APIs you used;
- deviations;
- open questions.
  === BRIEF END ===
