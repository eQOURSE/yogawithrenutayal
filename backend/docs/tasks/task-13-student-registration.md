Task 13: save this brief as backend/docs/tasks/task-13-student-registration.md, then implement it exactly.

=== BRIEF START ===

# Task 13: student registration, single-device sign-in and policy acceptance

**FRs:**

- FR-001: mobile OTP through Firebase.
- FR-002: mandatory full name, mobile, email, age and gender.
- FR-003: one device. A new login logs out the previous device.
- FR-004: unlimited device switching.
- FR-006: no minimum age; parental consent under 18.
- FR-131: mandatory policy acceptance, with records kept.

**Branch:** `feature/FR-001-student-registration` from up-to-date `develop`.

**Read first:**

- `AGENTS.md` §5 (single student session, account states)
- `backend/docs/README.md`
- `backend/docs/handoff.md`
- `backend/docs/tasks/task-08-identity-verifier.md`
- `backend/docs/tasks/task-12-faqs-policies.md`
- `docs/decisions/phase-0-client-decisions.md`

**GitHub rules:** unchanged.

**Process rules:**

- Red tests first. Every new test must fail on a real assertion before the fix.
- Every read that a decision depends on happens inside the transaction, with the session. Check
  `matchedCount` and `deletedCount` on every write.
- Never remove a business rule to make tests pass.
- If something is unclear, stop and ask.

## Owner-approved decisions (record them first)

**Owner approval in chat, 16 December 2026:**

- Registration collects **date of birth**, not a number. Age is derived from it in IST using the
  injected Clock. This is how FR-002's "age" is met.
- Gender is one of `female`, `male` or `other`.

Add both to `docs/decisions/phase-0-client-decisions.md` under "Approved decisions", with that
source and date. Change nothing else in that file.

**Already approved:**

- Under 18: a mandatory parent or guardian consent checkbox. Store the `parental_consent` policy
  version.
- The student session never expires. It ends only on:
  - logout (Task 14);
  - sign-in on another device;
  - suspension or blocking (Task 15);
  - deletion (Task 16).
- OTP freshness is 5 minutes, through `verifyForExchange(..., 'student-session')`.

## Out of scope

- The student request guard (`Authorization` + `X-Firebase-Token`), `/v1/me`, profile edits,
  phone change and logout. These are Task 14.
- Suspension (Task 15) and deletion or recovery (Task 16).
- Push device tokens (Task 36).
- Playback revocation on transfer (Task 24). Leave `// TODO(Task 24): revoke playback sessions`
  at the session replacement.
- **Audit events.** Student self-service actions are not admin activities (FR-115), so write
  none.
- **Retried sign-in behaviour** is still open. Leave `// TODO(Phase0): retried sign-in` at the
  session exchange. Each successful exchange replaces the session, which satisfies FR-003.

## Data (migration `0007-students`, registered)

**`student_accounts`**

```
{ _id: ObjectId, firebaseUid, phoneNumber (E.164), fullName (2–100), email (lowercase),
  dateOfBirth: 'YYYY-MM-DD', gender: 'female' | 'male' | 'other',
  status: 'active' | 'suspended' | 'blocked' | 'pending_deletion',
  createdAt, updatedAt, lastSignInAt? }
```

- Unique `firebaseUid` and unique `phoneNumber`.
- `email` is not unique, because the SRS doesn't say it must be.
- `suspended`, `blocked` and `pending_deletion` are set by Tasks 15 and 16. In this task only
  `active` is written, but sign-in must already handle the other values.

**`student_sessions`**: exactly one per account

```
{ _id: accountId (ObjectId), tokenHash (sha256 hex), generation (int), deviceId, deviceName?,
  createdAt, lastSeenAt }
```

- Unique `tokenHash`.

**`policy_acceptances`**

```
{ _id, accountId, type, version, acceptedAt, source: 'registration' }
```

- Index `{ accountId: 1, type: 1, version: 1 }`, unique.
- These are legal evidence. No delete method exists. Task 16 anonymises the account but keeps
  these records.

`up` must be safe to re-run; `down` drops all three collections.

## Endpoints

All four are public routes under `/v1/auth/student`, not under `/v1/admin`. Rate limit both POST
routes at **10 per IP per 15 minutes**, with separate limiter names.

**`POST /v1/auth/student/sessions`**

Body: `{ idToken, deviceId, deviceName? }`

Run every step in **one transaction**:

1. `verifyForExchange(idToken, 'student-session', session)`.
2. The sign-in provider must be `phone`, with a phone number present. Otherwise 403
   `STUDENT_SIGN_IN_METHOD_NOT_ALLOWED`.
3. Find the account by `firebaseUid`.
   - None → 404 `STUDENT_NOT_REGISTERED`. The throw rolls back the token consumption, so the
     app can send the **same** token to registration within 5 minutes.
   - `pending_deletion` → 403 `STUDENT_PENDING_DELETION`. Task 16 adds recovery.
   - `suspended` or `blocked` → 403 `STUDENT_ACCESS_DENIED`.
4. **Atomically replace the session.** Use one `findOneAndUpdate({ _id: accountId }, ...)` with
   upsert that sets a new `tokenHash`, increments `generation`, and sets `deviceId`,
   `deviceName`, `createdAt` and `lastSeenAt`. The old token stops working immediately.
5. Update `lastSignInAt`.

Response: `201 { sessionToken, student: { id, fullName, status }, sessionGeneration }`.

- `sessionToken` is 32 random bytes, base64url. It is returned once and never stored raw.
- The mobile app keeps it in secure storage.

**`POST /v1/auth/student/registrations`**

Body:

```
{ idToken, deviceId, deviceName?, fullName, email, dateOfBirth, gender,
  acceptedPolicies: [{ type, version }], parentalConsent?: { version, accepted: true } }
```

Run every step in **one transaction**:

1. Verify the token as for sessions (`student-session` purpose) and check the provider.
2. If an account already exists for this uid or phone → 409 `STUDENT_ALREADY_REGISTERED`. The
   message is the same for both cases.
3. Validate the input:

   | Field         | Rule                                                                 |
   | ------------- | -------------------------------------------------------------------- |
   | `fullName`    | Control characters removed, trimmed, 2–100 characters                |
   | `email`       | Valid format, at most 254 characters, stored lowercase               |
   | `dateOfBirth` | A real calendar date, not in the future (IST), not before 1900-01-01 |
   | `gender`      | One of the three values                                              |
   | `deviceId`    | Matches `^[A-Za-z0-9._-]{8,128}$`                                    |
   | `deviceName`  | At most 80 characters, control characters removed                    |

4. Check the policies.
   - `acceptedPolicies` must contain exactly the **current published versions** of `terms`,
     `privacy`, `refund` and `health_disclaimer`, with no duplicates and nothing else.
   - If any is missing or stale → 409 `POLICY_VERSION_STALE`, with
     `details: { current: [{ type, version }] }` (no text).
   - If a required type has no published version → 503 `POLICIES_UNAVAILABLE`.
5. Check the age. Compute it from `dateOfBirth` on today's IST date using `IstCalendar` and the
   Clock. A birthday on today's date counts as reached.
   - **Under 18:** `parentalConsent` must be present with `accepted: true` and the current
     `parental_consent` version. Otherwise 400 `PARENTAL_CONSENT_REQUIRED`, or 409
     `POLICY_VERSION_STALE` if the version is old.
   - **18 or older:** `parentalConsent` must be absent. Otherwise 400 `VALIDATION_FAILED`.
6. Insert the account (`active`), the policy acceptances (with `parental_consent` when given) and
   the session, exactly as for sign-in.

Response: `201`, the same shape as sign-in.

**`GET /v1/auth/student/registration-requirements`** (public, `Cache-Control: max-age=300`)

Response:

```
{ policies: [{ type, version, title }], parentalConsent: { version, title },
  genders: ['female','male','other'], minimumAgeWithoutConsent: 18 }
```

The app uses this to build the registration form.

**Response schemas:** real zod schemas, `@ApiErrorResponses` everywhere, no `z.any()`.

## Security and privacy

- **Log redaction:** add `fullName`, `dateOfBirth`, `deviceName`, `deviceId` and `sessionToken`
  to the sensitive keys, with a test.
- **Error bodies** never echo input values.
- **The raw session token** appears only in the 201 body. It is never logged and never stored.
- **Student routes** use no cookies and no CSRF, because they are bearer-token APIs for the
  mobile app.
- **Coverage:** add a 90% threshold for `src/modules/students/`.

## Carried fix

Every CLI and dev script prints the error **name** on failure, never the message or values, for
example `Content seed failed (MongoServerSelectionError)`. Apply this to:

- `dev:seed-content`
- `migrate`
- `audit:verify`
- `staff:bootstrap`
- `dev:staff-token`
- `dev:staff-demo`

Add one test per script.

## Required tests (names include FR ids)

1. **FR-001:** a phone-provider token for a registered active student → 201 with a session token.
   Only the hash is stored.
2. **FR-001:** an unregistered uid → 404. The same token then succeeds at registration, which
   proves the consumption was rolled back.
3. **FR-001:** a password or custom provider, or a missing phone → 403. A stale `auth_time` → 401.
   A replayed token → 409.
4. **FR-002:** every validation rule above, including a future date of birth, 1899, 31 February,
   a bad gender and a bad `deviceId`.
5. **FR-003 / FR-004:**
   - sign in on device A, then device B: A's token hash is gone and `generation` incremented;
   - ten concurrent sign-ins leave exactly one session document;
   - unlimited switches work.
6. **FR-006:**
   - age 17 years 364 days needs consent; exactly 18 today doesn't;
   - consent sent by an adult → 400;
   - missing or stale consent for a minor → 400 or 409;
   - the IST date boundary: at 18:29:59Z and 18:30:00Z on the day before an 18th birthday, test
     with FixedClock.
7. **FR-131:**
   - missing, stale, duplicate and extra policy types → 409 with current versions;
   - a successful registration stores one acceptance per type (plus `parental_consent` for a
     minor) in the same transaction;
   - a failure after the account insert leaves no account, acceptances or session.
8. Duplicate registration (same uid, or same phone with a different uid) → 409, identical bodies.
9. Pending-deletion, suspended and blocked accounts can't sign in (insert them directly).
10. `registration-requirements` returns the current versions and genders, with the cache header.
11. Rate limits on both POST routes → 429 after 10.
12. No phone, email, name, date of birth, device id or token in logs or error bodies.
13. Migration 0007 indexes; `up` re-runs cleanly; registry up/down.
14. The CLI error-name fix.
15. OpenAPI: routes, schemas and errors; no drift.

## Manual demo

Getting a real phone-OTP ID token outside the mobile app needs reCAPTCHA or the Firebase Auth
emulator. **Research the real options in Google's docs; don't guess.** Then choose one of these:

1. If the Identity Toolkit REST API allows Firebase **test phone numbers** without reCAPTCHA from
   a server script, add `npm run dev:student-token '--' --phone <test number> --code <test code>`
   (dev and test only, printing only the token). Then write the demo: `registration-requirements`
   → sessions (404) → registrations (201) → sessions from a second device id (201), where the
   first token is replaced.
2. Otherwise, document the steps using the Firebase Auth emulator (dev only,
   `FIREBASE_AUTH_EMULATOR_HOST`). Say clearly that the full end-to-end check happens when the
   mobile app integrates.

Report which option you chose and why, with doc links. Write the steps into
`local-development.md` under "Student registration (Task 13)".

## Docs

- `handoff.md`:
  - the students module and endpoints;
  - the session model (one per account, `generation`, raw token once);
  - registration rules (date of birth to age in IST, consent, policy versions);
  - the open retried sign-in decision and the TODO for Task 24;
  - updated "What exists", test counts and coverage.
- `implementation-plan.md`: Task 13 → ✅.

## Commits

1. `docs(FR-002,FR-006): record date of birth and gender decisions; Task 13 brief`
2. `test(FR-001,FR-002,FR-003,FR-004,FR-006,FR-131): student registration and single-device sign-in (red)`.
   Paste the failing summary.
3. `feat(FR-001,FR-002,FR-003,FR-004,FR-006,FR-131): student registration, sign-in and policy acceptance`
4. `fix: CLI scripts report the error name on failure`
5. `docs(FR-001,FR-131): Task 13 handoff, local guide and plan`

Before each commit, run exactly what CI runs:

- prettier on the **whole** backend;
- lint, typecheck, `npm test`, `npm run test:e2e`;
- `npm run test:cov`, reporting global and students coverage;
- `npm run openapi:export` with no drift;
- gitleaks on the full history.

## PR

Title: `feat(FR-001,FR-002,FR-003,FR-004,FR-006,FR-131): student registration and single-device sign-in (Task 13)`.

Include the `AGENTS.md` §8 fields, security impact **yes**, and a checklist:

- one session per account, replaced atomically;
- the old device's token is invalid immediately;
- the raw token is never stored or logged;
- phone provider only, with freshness and replay checks;
- consent is enforced for minors, using the IST date;
- current policy versions are required and acceptances are recorded in the same transaction;
- no PII in logs or errors;
- rate-limited.

If GitHub returns 403, give the compare URL, title and full body. Wait for `backend-ci` and
`scan` to be green. Don't merge.

## Report back with

- branch, commit hashes and PR URL;
- red and green `Tests:` lines;
- coverage (global and students);
- CI links;
- the manual-demo option you chose, with doc links;
- deviations;
- open questions.
  === BRIEF END ===
