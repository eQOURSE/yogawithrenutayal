Task 14: save this brief as backend/docs/tasks/task-14-student-guard-profile.md, then implement it exactly.
Start only after the Task 13 PR is merged.

=== BRIEF START ===

# Task 14: student request guard, profile, phone change and logout

**FRs:**

- **FR-003:** single device. The old device's next request fails.
- **FR-005:** students can update their profile; a mobile number change needs OTP verification.
- **FR-006:** consent stays enforced after a date-of-birth edit.
- **FR-131:** acceptance records.

**Branch:** `feature/FR-005-student-guard-profile`, from up-to-date `develop`.

**Read first:**

- `AGENTS.md` §5: verify Firebase ID tokens on every request; reject the old device's next
  protected request; deny suspended, blocked and pending-deletion accounts.
- `backend/docs/handoff.md`
- `backend/docs/tasks/task-10-roles-permissions.md` (global guards, boot check)
- `backend/docs/tasks/task-13-student-registration.md`

**GitHub rules:** unchanged.

**Process rules:**

- Write the red tests first. Each must fail on a real assertion before the fix.
- Every read that a decision depends on happens inside the transaction, using the session.
- Check `matchedCount` and `deletedCount` on every write.
- Never remove a business rule to make tests pass.
- If something is unclear, stop and ask.

## Goal

1. Every protected student route checks three things on every request:
   - the bearer session token;
   - a valid Firebase ID token belonging to the same user;
   - the account state.
2. Profile read and edit, phone change with OTP, and logout.
3. **Deny by default for the whole API.** Every route must declare its access type, or the app
   won't boot.

## 1. Deny-by-default for every route (extends Task 10)

Add these decorators next to the admin ones in `src/modules/access/access.decorators.ts`:

| Decorator        | Use                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| `@PublicRoute()` | No authentication. Health, FAQs, policies, `registration-requirements`, and student sign-in and registration. |
| `@StudentAuth()` | A student session is required.                                                                                |

Rules:

- Extend `AccessRouteCheck` so that **every** route in `ApiModule` has exactly one access
  declaration from `PublicRoute`, `StudentAuth`, `StaffSelf`, `RequirePermission` or
  `PublicAdminRoute`. A missing declaration, or more than one, fails boot with the controller
  and method named.
- Admin routes (decided by route metadata, as in Task 10) may only use the admin declarations.
  `StudentAuth` and `PublicRoute` are not allowed under `/v1/admin`, and the admin declarations
  are not allowed outside it. Either mistake fails boot.
- Add `@PublicRoute()` to every existing public route. Behaviour must not change.

## 2. StudentAuthGuard (global, `APP_GUARD`)

It acts only on `@StudentAuth()` routes, so it never runs on admin routes. On every request:

1. **Session token.** Read `Authorization: Bearer <sessionToken>` and hash it. A missing or
   malformed header gives `401 STUDENT_SESSION_INVALID`.
2. **Firebase token.** Read `X-Firebase-Token`. A missing header gives `401 ID_TOKEN_MISSING`.
   - Verify the token with `IdentityVerifier.verify(token, { checkRevoked: false })`. Never
     **consume** it, because ordinary requests don't burn tokens (handoff rule).
   - Revocation for ordinary requests comes from our own session record, which saves a
     Firebase network call per request. Write this in the handoff.
3. **Match the account to the Firebase user.** Find the account by the token's `uid`.
   - No account: `401 STUDENT_SESSION_INVALID`.
4. **Check the session.** Load that account's single session.
   - No session: `401 STUDENT_SESSION_INVALID`.
   - A session whose `tokenHash` differs from ours: **`401 SESSION_REPLACED`**. This is the
     FR-003 "old device" response; the app shows "signed in on another device".
   - Compare hashes with `timingSafeEqual`.
5. **Account state.**
   - `pending_deletion`: `403 STUDENT_PENDING_DELETION`.
   - `suspended` or `blocked`: `403 STUDENT_ACCESS_DENIED`.
6. **Last seen.** Update `lastSeenAt` at most once every 5 minutes. Use an `updateOne` filtered on
   `{ _id, tokenHash }`, so a replaced session is never written.
7. **Principal.** Attach `StudentPrincipal { accountId, sessionGeneration, firebaseUid }`.

Both tokens travel in headers. `Authorization` and `X-Firebase-Token` are already redacted from
logs; check that, with a test.

## 3. Endpoints

| Method and path                            | Access                                            | Behaviour                                                                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/me`                               | StudentAuth                                       | `200 { id, phoneNumber, fullName, email, dateOfBirth, gender, status, createdAt }`. Real schema.                                                                               |
| `PATCH /v1/me`                             | StudentAuth                                       | Change `fullName`, `email`, `dateOfBirth` and `gender` only, with the same validation as registration. See the consent rule below. A no-op returns 200 without writing.        |
| `POST /v1/me/phone`                        | StudentAuth, rate-limited 5 per IP per 15 minutes | Body `{ idToken }`. See the phone rule below.                                                                                                                                  |
| `DELETE /v1/auth/student/sessions/current` | StudentAuth                                       | Delete this account's session document, filtered on `{ _id: accountId, tokenHash }`, then `204`. A second call gives `401`. Leave `// TODO(Task 36): remove push device` here. |

**Consent rule (FR-006).** This applies when a `dateOfBirth` change makes the student **under 18**
(IST, injected clock) and the account has no `parental_consent` acceptance:

- The request must include `parentalConsent: { version, accepted: true }` with the current
  version. Otherwise `400 PARENTAL_CONSENT_REQUIRED`, or `409 POLICY_VERSION_STALE` for an old
  version.
- Store the acceptance with `source: 'profile_update'` in the **same transaction** as the update.
- If a valid `parental_consent` acceptance already exists, the request needs nothing extra.
- This rule is derived from FR-006 and the approved decision. List it in your report so the user
  can confirm it.

**Phone rule (FR-005).** The app first changes the number on the same Firebase user with the
client SDK, which needs OTP on the new number. It then sends a fresh ID token.

- Verify it with `verifyForExchange(idToken, 'student-sensitive', session)`: 5-minute freshness,
  revocation check, and single use.
- The provider must be `phone`. The token's `uid` must equal the account's `firebaseUid`,
  otherwise `403 STUDENT_ACCESS_DENIED`.
- The token's `phone_number` must differ from the stored number, otherwise
  `409 PHONE_UNCHANGED`.
- The new number must not belong to another account, otherwise `409 PHONE_IN_USE`. The unique
  index also enforces this under concurrency.
- Update `phoneNumber` in one transaction and return the updated profile.

## 4. Data

- Add `'profile_update'` to the allowed `source` values of `policy_acceptances`. This needs no
  migration if `source` is only validated in code. If it does need one, add migration `0008` and
  make it reversible.
- **Session invalidation.** Write the rule in the handoff: Tasks 15 and 16 must delete the
  student's session in the same transaction as the status change.

## Required tests (names include the FR ids)

1. **FR-003.** Sign in on device A, then on device B. A's next `GET /v1/me` returns 401
   `SESSION_REPLACED`, and B's returns 200.
2. **Guard failures**, each with its exact status and code:
   - a missing bearer token;
   - a malformed bearer token;
   - an unknown session;
   - a missing Firebase token;
   - an invalid Firebase token;
   - a Firebase token for a different user than the session;
   - a revoked or expired Firebase token.
3. **Account state.** `pending_deletion`, `suspended` and `blocked` each get 403, using accounts
   inserted directly.
4. **Last seen.** `lastSeenAt` is written at most once per 5 minutes, and never to a session that
   has been replaced.
5. **FR-005 profile edit.** Each field's validation is enforced. A no-op writes nothing. Phone
   number and status can't be changed through `PATCH`; sending them gives 400.
6. **FR-006.**
   - A date-of-birth edit that makes the student a minor needs consent.
   - With consent, the acceptance is stored in the same transaction.
   - If a consent acceptance already exists, nothing extra is needed.
   - A failure leaves neither the profile change nor an acceptance.
   - The IST boundary is checked with `FixedClock`.
7. **FR-005 phone change.** Each of these is tested:
   - success;
   - a stale token;
   - a replayed token;
   - a token for another uid;
   - an unchanged number;
   - a number in use;
   - two concurrent changes to the same new number, where exactly one succeeds.
8. **Logout.** Logout returns 204. After it, `GET /v1/me` returns 401 and a second logout
   returns 401. Logout by an old, replaced device returns 401 and doesn't delete the new device's
   session.
9. **Deny by default.**
   - A test-only route with no declaration fails boot.
   - A route with two declarations fails boot.
   - `StudentAuth` under `/v1/admin` fails boot.
   - `RequirePermission` outside `/v1/admin` fails boot.
   - Every route in `ApiModule` passes.
10. **No leaks.** No ID token, session token, phone number, email or name appears in logs or error
    bodies.
11. **OpenAPI.** All routes appear with schemas and error responses, plus a `student-session`
    security reference on `@StudentAuth` routes. No drift.

**Coverage:** keep the 90% threshold for `src/modules/students/` and `src/modules/access/`.

## Manual demo

Use the same Firebase Auth emulator flow as Task 13:

1. Register, then call `GET /v1/me` and get 200.
2. Sign in from a second device id; the first token gets 401 `SESSION_REPLACED`.
3. Log out and get 204; `/me` then returns 401.

Write these steps into `local-development.md` under "Student profile and logout (Task 14)".

## Docs

- `handoff.md`:
  - the student guard, the per-request Firebase verification and why `checkRevoked` is off for
    ordinary requests;
  - the `SESSION_REPLACED` contract for the mobile app;
  - deny-by-default for every route;
  - the session-deletion rule for Tasks 15 and 16;
  - updated "What exists", test counts and coverage.
- `implementation-plan.md`: Task 14 is ✅.

## Commits

1. `docs(FR-003,FR-005): Task 14 brief`
2. `test(FR-003,FR-005,FR-006): student guard, profile, phone change, logout and deny-by-default (red)`.
   Paste the failing summary.
3. `feat(FR-003,FR-005,FR-006): global student guard with per-request Firebase verification and profile endpoints`
4. `docs(FR-003,FR-005): Task 14 handoff, local guide and plan`

Before each commit, run exactly what CI runs:

- prettier on the whole backend;
- lint and typecheck;
- `npm test`, `npm run test:e2e` and `npm run test:cov`, reporting global, students and access
  coverage;
- `npm run openapi:export`, with no drift;
- gitleaks on the full history.

## PR

**Title:** `feat(FR-003,FR-005,FR-006): student guard, profile, phone change and logout (Task 14)`.

Include the `AGENTS.md` §8 fields, security impact **yes**, and this checklist:

- [ ] Firebase ID token verified on every student request, and its uid matches the session
- [ ] The old device's next request gets `SESSION_REPLACED`
- [ ] Suspended, blocked and pending-deletion accounts are denied
- [ ] Phone change needs a fresh, single-use token for the same uid
- [ ] Consent is enforced after a date-of-birth edit
- [ ] Every route declares access, or the app won't boot
- [ ] No tokens or PII in logs or errors
- [ ] Rate-limited phone change

If GitHub returns 403, give me the compare URL, the title and the full body. Wait for
`backend-ci` and `scan` to pass. Don't merge.

## Report back with

- the branch, the commit hashes and the PR URL;
- the red and green `Tests:` lines;
- coverage for global, students and access;
- the CI links;
- confirmation of the derived consent rule;
- any deviations;
- open questions.
  === BRIEF END ===
