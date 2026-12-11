Task 8: save this brief as backend/docs/tasks/task-08-identity-verifier.md, then
implement it exactly. Start only after PR #5 is merged.

=== BRIEF START ===

# Task 8: Firebase identity verification, fresh-auth policy and token replay guard

**FRs:** FR-001 (student mobile OTP), FR-110 (admin OTP or email/password, CR-001).
**Branch:** `feature/FR-001-identity-verifier` from up-to-date `develop`.
**Commit scope:** FR ids, e.g. `feat(FR-001,FR-110): ...`.
**Read first:** `AGENTS.md` (§4, §5 auth rules), `backend/docs/README.md`, `backend/docs/handoff.md`,
`docs/decisions/phase-0-client-decisions.md`, `docs/decisions/cr-001-admin-email-password-login.md`,
`backend/docs/backend-architecture.md` ("Login and playback authorisation").
**GitHub rules:** unchanged from the Task 6 brief (no pushes to protected branches, no force-push,
no merge, no settings, protection, secrets or variables changes). Never create or change Firebase,
Atlas or AWS resources.

## Goal

A verified, testable way to turn a Firebase ID token into a trusted identity, used later by
staff sign-in (Task 9) and student registration and sign-in (Task 13). This task adds **no HTTP
endpoints**.

1. `IdentityVerifier` port and a Firebase Admin adapter that return a `VerifiedIdentity`.
2. `FreshAuthPolicy`: the Firebase `auth_time` must be within 5 minutes (owner-approved).
3. `TokenReplayGuard`: an ID token can be exchanged at most once.
4. `IdentityService.verifyForExchange()` combining the three, for Tasks 9 and 13.

## Out of scope

Sessions, cookies, CSRF, staff or student accounts, rate limiting, any route, deciding which
sign-in providers each audience may use (Task 9 enforces password + verified email for staff;
Task 13 enforces phone-only for students). Retried sign-in behaviour stays an open decision;
don't implement anything for it.

## New dependency (its own commit, justified in the PR)

`firebase-admin`: the official SDK, needed to verify ID tokens and (from Task 16) delete users.
Use the latest stable major that supports Node 22, pinned exactly (`--save-exact`). Read its
typings in `node_modules/firebase-admin` before using any API; don't guess. Expected:
`initializeApp({ projectId, credential: cert(...) }, name)`, `getAuth(app).verifyIdToken(token,
checkRevoked)`, `DecodedIdToken` with `uid`, `auth_time`, `iat`, `exp`, `phone_number`, `email`,
`email_verified`, `firebase.sign_in_provider`. If the real API differs, follow the typings and
say so in the report. Run `npm audit --audit-level=high` after adding it; it must pass.

## Files

| File                                                      | Contents                                                                                      |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `src/modules/identity/verified-identity.ts`               | `VerifiedIdentity` type                                                                       |
| `src/modules/identity/identity-verifier.ts`               | `abstract class IdentityVerifier` (also the DI token)                                         |
| `src/modules/identity/fresh-auth.policy.ts`               | `FreshAuthPolicy`                                                                             |
| `src/modules/identity/token-replay.guard.ts`              | `TokenReplayGuard` repository                                                                 |
| `src/modules/identity/identity.service.ts`                | `IdentityService.verifyForExchange()`                                                         |
| `src/modules/identity/identity.module.ts`                 | Wiring; imported by `ApiModule`                                                               |
| `src/modules/identity/migrations/0002-token-exchanges.ts` | Migration, registered in the registry                                                         |
| `src/platform/firebase/firebase-auth-client.ts`           | Thin interface over firebase-admin `Auth` (only `verifyIdToken`) plus the real implementation |
| `src/platform/firebase/firebase-identity-verifier.ts`     | Adapter implementing `IdentityVerifier`                                                       |
| `test/support/fake-identity-verifier.ts`                  | Fake for later tasks: register tokens → identities, or throw a chosen error                   |

## Contracts

```ts
export interface VerifiedIdentity {
  uid: string;
  signInProvider: string; // from firebase.sign_in_provider, e.g. 'phone' | 'password'
  phoneNumber?: string; // E.164
  email?: string;
  emailVerified: boolean; // false when absent
  authTime: Date; // auth_time
  issuedAt: Date; // iat
  expiresAt: Date; // exp
}

export abstract class IdentityVerifier {
  abstract verify(idToken: string, options?: { checkRevoked?: boolean }): Promise<VerifiedIdentity>;
}
```

**Errors** (all `AppError`, status 401 unless stated, messages never contain the token):

| Code                | When                                                                    |
| ------------------- | ----------------------------------------------------------------------- |
| `ID_TOKEN_MISSING`  | Empty or non-string token, or longer than 4096 characters               |
| `ID_TOKEN_INVALID`  | Bad signature, audience, issuer, format, or any unmapped Firebase error |
| `ID_TOKEN_EXPIRED`  | Firebase `auth/id-token-expired`                                        |
| `ID_TOKEN_REVOKED`  | Firebase `auth/id-token-revoked`, or `auth/user-disabled`               |
| `REAUTH_REQUIRED`   | `FreshAuthPolicy` rejects `auth_time`                                   |
| `ID_TOKEN_REPLAYED` | 409. The token was already exchanged                                    |

Map Firebase error codes in one table inside the adapter. Check the real code strings in the
installed SDK. Never log the token, the decoded claims, phone numbers or emails; log only the
error code.

## FreshAuthPolicy

- `assertFresh(identity, now)`: reject with `REAUTH_REQUIRED` when
  `now - authTime > AUTH_FRESHNESS_SECONDS`, or when `authTime` is more than 60 seconds in the
  future (clock skew).
- New config key `AUTH_FRESHNESS_SECONDS`, default **300** (owner-approved 5 minutes),
  range 60–600.
- Uses the injected `Clock`.

## TokenReplayGuard

- Collection `token_exchanges`: `{ _id: <sha256 hex of the raw token>, uid, purpose, createdAt,
expiresAt }`. Store only the hash, never the token.
- `consume(idToken, identity, purpose, session?)`: inserts with `expiresAt = identity.expiresAt`.
  Duplicate `_id` → `ID_TOKEN_REPLAYED` (409). One token can be consumed once in total, whatever
  the purpose. Works inside a caller's transaction (optional `session`).
- `purpose`: string union `'staff-session' | 'student-session' | 'student-sensitive' |
'staff-sensitive'`.
- Migration `0002` (`token-exchanges`): create the collection if missing; TTL index
  `{ expiresAt: 1 }` with `expireAfterSeconds: 0`, named `expires_ttl`. `down` drops it.
- Only session exchanges and sensitive actions call `consume`. Ordinary protected requests (the
  per-request `X-Firebase-Token` check in Task 14) verify but never consume. Write this rule in
  the handoff.

## IdentityService

`verifyForExchange(idToken, purpose, session?)`:

1. `verify(idToken, { checkRevoked: true })`,
2. `FreshAuthPolicy.assertFresh(identity, clock.now())`,
3. `TokenReplayGuard.consume(idToken, identity, purpose, session)`,
4. return the identity.

## Firebase app and config

New config keys (zod, in `config.schema.ts`, `.env.example` with placeholders, `testConfig()`):

| Key                           | Rule                                                                                                                                                                                                                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FIREBASE_PROJECT_ID`         | Required in every environment. `testConfig()` uses `yoga-test`.                                                                                                                                                                                                                  |
| `FIREBASE_CREDENTIALS_JSON`   | Secret. Service-account JSON as one string. Optional in `dev` and `test`; **required in `staging` and `prod`**. Must parse as JSON with `project_id`, `client_email` and `private_key`, and `project_id` must equal `FIREBASE_PROJECT_ID`. Errors name the key, never the value. |
| `FIREBASE_AUTH_EMULATOR_HOST` | Optional, `host:port`. **Rejected in `staging` and `prod`** (emulator tokens are unsigned). firebase-admin reads this variable from `process.env` itself, so the config check must reject it there too.                                                                          |
| `AUTH_FRESHNESS_SECONDS`      | Above                                                                                                                                                                                                                                                                            |

- Create the firebase-admin app lazily, once per process, with a dedicated app name, so
  `ApiModule` boots in tests without Firebase.
- Without `FIREBASE_CREDENTIALS_JSON` (dev or test only), `checkRevoked` can't run. In that case
  skip the revocation check and log one warning at startup, without values. In staging and prod
  credentials are always present, so revocation is always checked.
- Add `private_key`, `client_email` and `FIREBASE_CREDENTIALS_JSON` to the log redaction keys,
  with a test.

## Coverage

`src/modules/identity` is an identity folder: add its **90%** threshold (statements, branches,
functions, lines) to `jest.cov.config.js`, as the handoff requires. Do the same for
`src/platform/firebase`.

## Required tests (red first; each test name includes FR-001 or FR-110)

Unit, with a fake `FirebaseAuthClient` (no network) and `FixedClock`:

1. Adapter maps a phone-provider decoded token to `VerifiedIdentity` (FR-001).
2. Adapter maps a password-provider token with `email_verified` true and false (FR-110).
3. Error table: each mapped Firebase code → the right `AppError` code; an unknown error →
   `ID_TOKEN_INVALID`.
4. The token, phone and email never appear in thrown messages or in captured log output.
5. Missing, empty and oversized tokens → `ID_TOKEN_MISSING` without calling Firebase.
6. `checkRevoked` is passed through when credentials exist and skipped without them.
7. `FreshAuthPolicy`: exactly 300 s passes; 300 s + 1 ms fails; 61 s in the future fails;
   59 s in the future passes; the config value is respected.
8. Replay guard: the first consume succeeds; the second gives 409; ten concurrent consumes of one
   token give exactly one success; only the hash is stored; `expiresAt` equals the token expiry;
   consume inside an aborted transaction leaves no record.
9. Migration 0002 creates the TTL index; the registry up/down test covers it.
10. `verifyForExchange` calls the steps in order and stops at the first failure (a stale
    `auth_time` is never consumed, so the user can retry with a fresh token).
11. Config: credentials required in staging and prod; mismatched project id rejected; emulator
    host rejected in staging and prod; values never echoed.
12. `ApiModule` still boots in tests with `IdentityVerifier` overridden by the fake.

## Manual demo (optional, only if the user has set up the Firebase dev project)

With the user's own `FIREBASE_PROJECT_ID` and `FIREBASE_CREDENTIALS_JSON` in their local
`backend/.env` (never ask for or print them), sign in a test user in the Firebase console or the
emulator, get an ID token, and run a small throwaway script outside `src/` that calls
`verifyForExchange` twice: first succeeds, second gives `ID_TOKEN_REPLAYED`. Don't commit the
script. If the Firebase project isn't ready, say so and skip.

## Docs

- `handoff.md`: identity module, new config keys, the "consume only on exchange and sensitive
  actions" rule, the emulator ban outside dev and test, the 90% thresholds.
- `implementation-plan.md`: Task 8 → ✅.

## Commit sequence

1. `docs(FR-001,FR-110): Task 8 brief` (this file).
2. `chore(FR-001,FR-110): add firebase-admin`.
3. `test(FR-001,FR-110): identity verifier, fresh-auth policy and token replay guard (red)`.
   Paste the failing summary.
4. `feat(FR-001,FR-110): verify Firebase ID tokens with freshness and replay protection`.
5. `docs(FR-001,FR-110): Task 8 handoff and plan`.

Before each commit: prettier on changed files, then lint, typecheck, `npm test`,
`npm run test:e2e`, `npm run test:cov`.

## PR

Title `feat(FR-001,FR-110): Firebase identity verification (Task 8)`, `AGENTS.md` §8 fields,
security impact **yes**, plus a **security review checklist** (`AGENTS.md` §5): token never
logged or stored raw; revocation checked in staging and prod; emulator impossible outside dev and
test; credentials only from config, never committed; freshness enforced with the injected clock;
replay protection atomic. If GitHub returns 403, give the compare URL, title and body.
Wait for `backend-ci` and `scan`. Don't merge.

## Acceptance

All tests above pass; coverage gates pass, including the new 90% thresholds; no route added;
no token, claim, phone or email in logs or errors; `docs/api/openapi.json` unchanged; lint,
typecheck, format pass; `backend-ci` and `scan` green.

## Report back with

Branch, commit hashes, PR URL, the firebase-admin version and audit result, red and green
`Tests:` lines, the coverage summary (global and identity folders), CI run links, the manual demo
output or why it was skipped, deviations, and open questions.
=== BRIEF END ===
