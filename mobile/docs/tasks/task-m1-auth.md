# Task M1: sign-in, registration and single-device session

**FRs:** FR-001 (phone OTP sign-in), FR-002 (registration details), FR-003 and FR-004 (one active
device; a new sign-in replaces the old one), FR-006 and FR-131 (policy acceptance, parental
consent for minors).
**Branch:** `feature/FR-001-mobile-auth` from up-to-date `develop` (M0 merged).
**Read first:** `mobile/docs/tasks/README.md`, `backend/docs/tasks/task-13-student-registration.md`,
`backend/docs/tasks/task-14-student-guard-profile.md`, the `Task 13` and `Task 14` sections of
`backend/docs/handoff.md`, and these OpenAPI paths:

- `GET /v1/auth/student/registration-requirements`
- `POST /v1/auth/student/sessions`
- `POST /v1/auth/student/registrations`
- `GET /v1/me`
- `DELETE /v1/auth/student/sessions/current`

## Flow

1. **Phone entry:** the student enters a mobile number. Validate E.164 with India as the default
   country code, shown as `+91`. Send the OTP through `AuthGateway.sendOtp`.
2. **OTP entry:** 6 digits. `AuthGateway.verifyOtp` returns a fresh Firebase ID token.
   - Resend is available after a 30-second countdown from the injected clock.
   - Firebase errors map to plain messages: wrong code, expired code, too many attempts.
3. **Sign in:** `POST /v1/auth/student/sessions` with the ID token and the device id from secure
   storage.
   - **201:** save the session token in secure storage, load `GET /v1/me`, go to Home.
   - **404 `STUDENT_NOT_REGISTERED`:** go to registration, keeping the verified Firebase user.
   - **403 `STUDENT_PENDING_DELETION`:** go to the recovery entry screen (M2 builds the flow;
     here just route to it with `purgeAfter`).
   - **403 `STUDENT_ACCESS_DENIED` (suspended or blocked):** show one plain "Access restricted"
     message and stay signed out. The backend intentionally does not distinguish those states.
   - **429 `RATE_LIMITED`:** show the wait time from `Retry-After`.
4. **Registration:**
   - load `registration-requirements` (current policy versions, allowed genders, minimum age);
   - form: full name, email, date of birth (date picker, IST), and gender (female, male or other,
     from the response, never hard-coded);
   - one checkbox per required policy, each opening the policy text (`GET /v1/policies/{type}/current`);
   - when the date of birth makes the student a minor by the IST clock, the parental-consent policy
     checkbox is also required;
   - submit `POST /v1/auth/student/registrations` with a **fresh** ID token (get a new one before
     submitting; the backend consumes tokens once) and the device id;
   - 201 saves the session and goes to Home;
   - field errors from 400 are shown on their fields; a stale policy version reloads the
     requirements and asks again.
5. **Session restore at app start:** if a session token exists, call `GET /v1/me`. Success goes
   to Home; `unauthorized` or a session-ended code clears the token and goes to sign-in.
6. **Single device (FR-003/FR-004):** when any request returns the session-replaced code (from the
   M0 `sessionEnded` event), clear the session, sign out of Firebase, and show the Single-Device
   Security screen with "You signed in on another device."
7. **Logout:** `DELETE /v1/auth/student/sessions/current`, then clear the token and sign out of
   Firebase. A network failure still clears local state.

### Backend error codes used by M1

The mobile client uses only these backend codes: `STUDENT_SESSION_INVALID`,
`STUDENT_ACCESS_DENIED`, `STUDENT_PENDING_DELETION`, `STUDENT_NOT_REGISTERED`,
`STUDENT_ALREADY_REGISTERED`, `VALIDATION_FAILED`, `RATE_LIMITED`, and `INVALID_STATE`.
Suspended and blocked accounts both use `STUDENT_ACCESS_DENIED` and show one plain
"Access restricted" message.

## Rules

- Remove `kMockOtp` and every mock path in `auth_controller.dart`.
- `auth_controller` depends on an `AuthRepository` interface (data layer: remote data source plus
  repository implementation). No Dio or Firebase imports in presentation or domain.
- go_router guard: protected routes need a signed-in state; the sign-in routes redirect to Home
  when already signed in.
- Never log the phone number, OTP, ID token or session token. The phone number appears only on
  screen.
- Tokens only in secure storage.

## Required tests (names include FR ids)

1. **FR-001:** phone validation; send OTP; wrong and expired OTP messages; resend countdown with a
   fake clock.
2. **FR-001/FR-003:** sign-in success saves the token, loads `/me` and routes Home; no account
   routes to registration; `STUDENT_ACCESS_DENIED` shows one access-restricted message for
   suspended or blocked accounts; pending deletion routes to recovery; `RATE_LIMITED` shows the
   wait time.
3. **FR-002/FR-006/FR-131:** registration renders genders and policies from the response; adult
   without consent submits; a minor (by the IST clock, tested at a birthday boundary) must accept
   parental consent; field errors map to fields; a stale policy version reloads; a fresh ID token
   is requested before submit.
4. **FR-004:** a session-replaced response on any request clears the token, signs out and shows
   the single-device screen.
5. Session restore: valid token goes Home; invalid token goes to sign-in.
6. Logout clears local state even when the request fails.
7. Router guard behaviour.
8. No phone number, OTP or token in any log output across the full flow.
9. Widget tests for the phone, OTP and registration screens, including loading, error and offline
   states.

**Integration test** (`integration_test/`), run manually against the local backend and the
Firebase test phone numbers, documented in `mobile/README.md`: register, sign out, sign in again,
then sign in on a second emulator and see the first one signed out.

## Manual check (user)

1. Backend running; `DEV_ENTITLE_ALL_STUDENTS` doesn't matter here.
2. In the Firebase console, add a test phone number and code (Authentication → Sign-in method →
   Phone → Phone numbers for testing).
3. Run the dev flavor on the Android emulator, register with that number, and see Home.
4. Check the admin panel's Students screen shows the new student.
5. Suspend them from the admin panel. The app's next request shows the access-restricted message.

## Commits

1. `test(FR-001,FR-002,FR-003,FR-004,FR-006): mobile sign-in and registration (red)`
2. `feat(FR-001,FR-003,FR-004): mobile phone OTP sign-in and single-device session`
3. `feat(FR-002,FR-006,FR-131): mobile registration with policies and parental consent`
4. `docs(FR-001): mobile auth setup and manual check`

## PR

Title: `feat(FR-001,FR-002,FR-003,FR-004,FR-006): mobile sign-in and registration (Task M1)`.
Security impact: high (authentication, tokens, personal data). Include the AGENTS.md security
checklist: tokens in secure storage, no sensitive logging, backend-enforced session rules, fresh
ID tokens per exchange.
