Task 9: save this brief as backend/docs/tasks/task-09-staff-sessions.md, then
implement it exactly.

=== BRIEF START ===

# Task 9: staff accounts, bootstrap, cookie sessions with CSRF, rate limits, CR-001 login

**FRs:** FR-110 (admin OTP or email/password, CR-001), FR-111 (multiple simultaneous admin
devices), FR-114 (staff work through the admin panel).
**Branch:** `feature/FR-110-staff-sessions` from up-to-date `develop`.
**Commits:** FR ids, e.g. `feat(FR-110,FR-111,FR-114): ...`.
**Read first:** `AGENTS.md` (§4, §5), `backend/docs/README.md`, `backend/docs/handoff.md`,
`backend/docs/tasks/task-08-identity-verifier.md`, `docs/decisions/phase-0-client-decisions.md`,
`docs/decisions/cr-001-admin-email-password-login.md`.
**GitHub rules:** unchanged (no pushes to protected branches, no force-push, no merge, no
settings, protection, secrets or variables). Never create or change Firebase, Atlas or AWS
resources yourself, except what the bootstrap CLI does when the user runs it.

## Goal

Staff can sign in to the admin API with a fresh Firebase ID token from **mobile OTP or email
and password**, get an HttpOnly cookie session, and call protected admin routes with CSRF
protection. Several sessions per staff member are allowed. The first Super Admin is created by
a CLI.

## Out of scope

- Roles, permissions and the permission guard (Task 10). This task stores `isSuperAdmin`,
  `isOwner` and an empty `roleIds`, nothing more.
- Audit events (Task 11 adds audit writes for staff sign-in, sign-out and bootstrap).
- Staff invite or management endpoints (Task 10).
- Student anything (Tasks 13–16).
- The admin web panel itself.

## Owner-approved rules (don't change)

- **Sign-in methods:** Firebase `sign_in_provider` must be `phone` or `password`. Reject all
  others (`custom`, `anonymous`, social) with `STAFF_SIGN_IN_METHOD_NOT_ALLOWED` (403).
- **Password sign-ins:** require `email_verified === true`, otherwise `STAFF_EMAIL_NOT_VERIFIED`
  (403).
- **Freshness:** token exchange uses `IdentityService.verifyForExchange(idToken, 'staff-session')`
  (5-minute `auth_time`, revocation, replay guard).
- **Session lifetimes:** sliding **7 days idle**, **30 days absolute**, then a new sign-in.
- **Multiple sessions:** unlimited simultaneous sessions per staff member (FR-111).
- **Owner:** the bootstrapped Super Admin has `isSuperAdmin = true` and `isOwner = true`.

## Data (migration `0003-staff`, registered in the registry)

`staff_accounts`

```
{ _id: ObjectId, firebaseUid: string, phoneNumber: string (E.164), email?: string (lowercase),
  displayName: string, status: 'active' | 'disabled', isSuperAdmin: boolean, isOwner: boolean,
  roleIds: ObjectId[], createdAt, updatedAt, lastSignInAt? }
```

Indexes: unique `firebaseUid`, unique `phoneNumber`, unique sparse `email`.

`staff_sessions`

```
{ _id: string (sha256 hex of the session token), staffId: ObjectId, createdAt, lastSeenAt,
  idleExpiresAt, absoluteExpiresAt, revokedAt? }
```

Indexes: `staffId`; TTL on `absoluteExpiresAt` (`expireAfterSeconds: 0`). Never store the raw
token.

`rate_limits`

```
{ _id: string (key), count: number, windowStartsAt, expiresAt }
```

TTL on `expiresAt`.

`up` must be safe to re-run; `down` drops the three collections.

## Session token and cookie

- **Token:** 32 random bytes (`crypto.randomBytes`), base64url. Store only `sha256(token)`.
- **Cookie:** `__Host-staff_sid=<token>`; `HttpOnly; Secure; SameSite=Strict; Path=/`; no
  `Domain`; `Max-Age` = seconds until `absoluteExpiresAt`.
- **Sign-out:** clears the cookie with the same attributes and `Max-Age=0`.

## CSRF (deviation from the plan; record it in the handoff)

The plan said "synchronizer token stored hashed on the session". A stored-hash token can't be
returned again after a page reload, so use a **session-bound HMAC token** instead:

- `csrfToken = base64url(HMAC-SHA256(STAFF_CSRF_SECRET, sessionIdHash))`.
- It is returned in the sign-in response and by `GET /v1/admin/me`.
- Every state-changing request (`POST`, `PUT`, `PATCH`, `DELETE`) to `/v1/admin/**`, except
  sign-in itself, must send `X-CSRF-Token`. Compare with `crypto.timingSafeEqual`. Missing or
  wrong token: `CSRF_INVALID` (403).
- Defence in depth: on those requests, if an `Origin` header is present it must be in
  `ADMIN_ORIGINS`; otherwise `CSRF_INVALID`.
- New config `STAFF_CSRF_SECRET`: required in every environment, at least 32 characters, never
  logged (add it to the redaction keys with a test).

## Endpoints (all documented with `@ZodResponse` and `@ApiErrorResponses`, using the

`staff-session` and `csrf-token` security schemes)

| Method and path                          | Auth                 | Behaviour                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/admin/auth/sessions`           | none, rate-limited   | Body `{ idToken }`. Steps: `verifyForExchange` → provider check → email-verified check → find staff by `firebaseUid` → status `active` → create session → set cookie → `201 { staff: { id, displayName, isSuperAdmin, isOwner }, csrfToken, expiresAt }`. Update `lastSignInAt`. Unknown or disabled staff: `STAFF_ACCESS_DENIED` (403), same message for both (no enumeration). |
| `GET /v1/admin/me`                       | staff session        | `200 { staff, csrfToken, session: { idleExpiresAt, absoluteExpiresAt } }`                                                                                                                                                                                                                                                                                                        |
| `DELETE /v1/admin/auth/sessions/current` | staff session + CSRF | Revokes this session only (sets `revokedAt`), clears the cookie, `204`. Other sessions stay valid (FR-111).                                                                                                                                                                                                                                                                      |

The sign-in `idToken` is consumed by the replay guard inside the same transaction that creates
the session. A failure later in the sign-in steps must roll back the consumption, so the user can
retry with a fresh token.

## StaffAuthGuard (`@StaffAuth()` decorator)

1. Read the `__Host-staff_sid` cookie and hash it.
2. Load the session. Reject with `STAFF_SESSION_INVALID` (401) when it is missing or revoked,
   when `now >= idleExpiresAt`, or when `now >= absoluteExpiresAt`.
3. Load the staff account. It must be `active`, otherwise `STAFF_SESSION_INVALID`.
4. **Slide** the session: if `lastSeenAt` is more than 5 minutes old, update `lastSeenAt = now`
   and `idleExpiresAt = min(now + 7 days, absoluteExpiresAt)`. The 5-minute throttle avoids a
   write on every request.
5. Attach a typed `StaffPrincipal { staffId, sessionId, isSuperAdmin, isOwner }` to the request.
6. For state-changing methods, run the CSRF check.

Use the injected `Clock` everywhere. Make the 7-day, 30-day and 5-minute values constants in one
file.

## Rate limiting (`src/core/http/rate-limit/`, no new dependency)

- Mongo fixed-window limiter using one atomic `findOneAndUpdate` with `$inc` and upsert, plus
  the TTL. Safe across API instances.
- `@RateLimit({ name, limit, windowSeconds })` guard. The key is `name + ':' + sha256(req.ip)`;
  never store a raw IP.
- Apply to `POST /v1/admin/auth/sessions`: **10 requests per IP per 15 minutes**. When exceeded,
  return `429 RATE_LIMITED` with a `Retry-After` header. Successful and failed attempts both
  count.
- Password guessing itself happens against Firebase, not this API. Write that in the handoff.
- Reusable later for OTP-backed student endpoints and chat sends.

## Bootstrap CLI (`src/cli/staff-bootstrap.ts`, `npm run staff:bootstrap -- --phone <E.164> --email <email> --name <name>`)

- Validate the phone (`^\+[1-9]\d{7,14}$`) and the email.
- Refuse (exit 2) if any `isSuperAdmin` staff account already exists. Bootstrap creates only the
  first owner.
- Requires `FIREBASE_CREDENTIALS_JSON`.
- Firebase (firebase-admin; read the typings first, don't guess):
  - Look the user up by email and by phone.
  - If both lookups find **different** users: exit 2 with a clear message and change nothing.
  - If neither exists: create a user with `{ email, phoneNumber, displayName, emailVerified: false }`.
  - If one exists: make sure both email and phone are set on that same user.
  - Never set a password and never set `emailVerified` to true.
- Insert the staff account (`isSuperAdmin = true`, `isOwner = true`, `status = 'active'`,
  `roleIds = []`).
- Idempotent: re-running after a partial failure completes the job without duplicates.
- Print only "Super Admin created: <staffId>" and next steps. Never print tokens or links.
- Works in every environment. Later it runs as `node dist/cli/staff-bootstrap.js`.

## Dev helper for manual tests (`scripts/dev/staff-token.ts`, `npm run dev:staff-token`)

- Refuses unless `APP_ENV` is `dev` or `test`.
- Reads `FIREBASE_WEB_API_KEY` from env, and the password from `DEV_STAFF_PASSWORD` (a shell
  variable for that one command; never in a committed file).
- Uses the Firebase Identity Toolkit REST API. Check the exact endpoints in Google's docs; don't
  guess.
  - `--email <e> --send-reset`: sends Firebase's password-reset email.
  - `--email <e> --send-verify`: signs in with the password, then sends the verification email.
  - `--email <e>` (default): signs in with the password and prints only the ID token, with a
    note that it expires in 1 hour and is for dev only.
- Phone sign-in is covered by unit tests. Manual phone testing waits for the admin panel.
- `FIREBASE_WEB_API_KEY` is read by this script only. Don't add it to the app config schema.

## Fixes carried into this task

1. **JobRunner shutdown:** `stop()` must wait for an in-progress `tick()` (bounded by
   `JOBS_SHUTDOWN_GRACE_MS`) before returning, so the Mongo client is never used after close.
   Add a regression test: start a tick, call `stop()` mid-tick, and assert no "tick failed" error
   is logged and no queue call happens after `stop()` resolves. The user saw
   `MongoClientClosedError` on Ctrl+C.
2. **Firebase outages:** in `firebase-identity-verifier.ts`, map infrastructure failures
   (network, timeout, internal errors; check the real code strings in the SDK) to
   `IDENTITY_UNAVAILABLE` (503). Bad-token codes stay `ID_TOKEN_INVALID`. Unknown errors stay
   `ID_TOKEN_INVALID` (fail closed). Add tests.
3. **OpenAPI export:** on failure, also print the error's `name` (never the message or values).
4. **Required-config rule:** every new required config key must also be added to
   `testConfig()`, `scripts/export-openapi.ts`, the Docker smoke test in
   `.github/workflows/backend.yml` and `.env.example`. Do this for `STAFF_CSRF_SECRET`, and
   write the rule in the handoff.

## Coverage

Add a 90% threshold for `src/modules/staff/` and `src/core/http/rate-limit/` in
`jest.cov.config.js`.

## Required tests (red first; names include the FR id)

Unit and API tests (Supertest), with `FakeIdentityVerifier`, `FixedClock` and the in-memory
replica set:

1. **FR-110:** phone-provider token for an active staff → 201, cookie with all attributes,
   `csrfToken` in the body, session stored hashed.
2. **FR-110 / CR-001:** password-provider token with `email_verified` → 201; with
   `email_verified` false → 403 `STAFF_EMAIL_NOT_VERIFIED`.
3. **FR-110:** `custom` and `anonymous` providers → 403 `STAFF_SIGN_IN_METHOD_NOT_ALLOWED`.
4. **FR-110:** unknown and disabled staff → identical 403 `STAFF_ACCESS_DENIED` bodies.
5. **FR-110:** stale `auth_time` → 401 `REAUTH_REQUIRED`; replayed token → 409.
6. **FR-110:** a failure after `consume` (e.g. disabled staff) rolls back the consumption: the
   same token can be retried successfully after the staff is re-enabled.
7. **FR-111:** two sign-ins give two valid sessions. Signing out one leaves the other valid.
8. **FR-111:** idle expiry at exactly 7 days → 401. Activity slides the expiry, but never beyond
   30 days absolute. At exactly 30 days → 401 even with constant activity.
9. Sliding writes happen at most once per 5 minutes.
10. **CSRF:** `DELETE` without the token, with a wrong token, or with a token from another
    session → 403. With the right token → 204. A foreign `Origin` → 403. `GET` needs no token.
11. Rate limit: the 11th sign-in from one IP within 15 minutes → 429 with `Retry-After`. A
    different IP is unaffected. The window resets after 15 minutes (`FixedClock`). Concurrent
    requests never let more than 10 through.
12. Logs and error bodies contain no ID token, session token, CSRF token, phone or email.
13. Bootstrap: creates the Firebase user and the staff record (fake Firebase admin client);
    refuses when a Super Admin exists; refuses when the email and phone belong to different
    Firebase users; a re-run after a partial failure finishes without duplicates.
14. Migration 0003 indexes exist. The registry up/down test passes.
15. OpenAPI: the three routes are present with their error responses and security schemes. The
    drift test passes.
16. The three fixes above, each with its own test.

## Manual demo (the user runs it; give exact commands)

1. `npm run migrate:up`
2. `npm run staff:bootstrap -- --phone +91XXXXXXXXXX --email <owner email> --name "Owner"`
3. `npm run dev:staff-token -- --email <owner email> --send-reset`. The user sets the password
   from the email.
4. Check whether `email_verified` is now true. If not:
   `DEV_STAFF_PASSWORD=... npm run dev:staff-token -- --email <e> --send-verify`, then click the
   link.
5. Get a token with `dev:staff-token`, then use `curl.exe` with a cookie jar:
   - sign in → 201;
   - `GET /v1/admin/me` → 200;
   - `DELETE` without CSRF → 403;
   - `DELETE` with CSRF → 204;
   - `GET /v1/admin/me` again → 401.
6. Sign in from two terminals, sign out one, and check the other still works (FR-111).

Write these steps into `backend/docs/local-development.md` under "Staff sign-in (Task 9)".
PowerShell syntax, port taken from `PORT`.

## Docs

- `handoff.md`: staff module, routes, cookie and CSRF design (and why it differs from the plan),
  rate limiter, bootstrap, dev helper, the required-config rule, the "password guessing is
  Firebase's job" note.
- `implementation-plan.md`: Task 9 → ✅.

## Commit sequence

1. `docs(FR-110,FR-111,FR-114): Task 9 brief`
2. `test(FR-110,FR-111,FR-114): staff sessions, CSRF, rate limit, bootstrap and fixes (red)`.
   Paste the failing summary.
3. `feat(FR-110,FR-111,FR-114): staff sign-in with OTP or email and password, cookie sessions and CSRF`
4. `feat(FR-110): staff bootstrap CLI and dev token helper`
5. `fix(FR-110): job runner shutdown, Firebase outage mapping, OpenAPI export error name`
6. `docs(FR-110,FR-111,FR-114): Task 9 handoff, local guide and plan`

Before each commit: prettier on the changed files, then lint, typecheck, `npm test`,
`npm run test:e2e`, `npm run test:cov`, and `npm run openapi:export` with no drift.

## PR

Title `feat(FR-110,FR-111,FR-114): staff sessions with OTP or email and password (Task 9)`.
Include the `AGENTS.md` §8 fields, security impact **yes**, and a security checklist:

- tokens hashed and never logged;
- cookie attributes;
- CSRF on every state-changing admin route;
- Origin check;
- rate limit with hashed IPs;
- sign-in providers restricted and email verified;
- no account enumeration;
- replay and freshness enforced;
- bootstrap can't create a second owner.

If GitHub returns 403, give the compare URL, title and body. Wait for `backend-ci` and `scan`
to be green. Don't merge.

## Report back with

- branch, commit hashes and PR URL;
- red and green `Tests:` lines;
- coverage (global and the new folders);
- CI links;
- the Firebase REST endpoints and SDK error codes you verified, with doc links;
- whether a password reset marks the email verified;
- deviations;
- open questions.
  === BRIEF END ===
