# Task M2: student profile, phone change, account deletion and recovery

**Branch:** `feature/FR-005-mobile-account` from up-to-date `develop` (M1 merged).
**Read first:** `mobile/docs/tasks/README.md`. The OpenAPI document at
`docs/api/openapi.json` is the source of truth for every request and response shape.

## FRs

FR-005 (profile and phone change), FR-007–FR-010 (OTP-confirmed deletion, 30-day recovery),
FR-011 (after the window, recovery is unavailable), and FR-131 (parental consent when a
profile change makes the student a minor).

## Backend contract

- `GET /v1/me` → `ProfileResponseDto` (`id`, `phoneNumber`, `fullName`, `email`, `dateOfBirth`,
  `gender`, `status`, `createdAt`).
- `PATCH /v1/me` → `ProfileUpdateDto`: optional `fullName`, `email`, `dateOfBirth`, `gender`,
  `parentalConsent {version, accepted}`. Send only changed fields.
- `POST /v1/me/phone` → `PhoneChangeDto {idToken}`: a fresh Firebase token whose uid is the
  same account and whose phone is the new number.
- `POST /v1/me/deletion` → `DeletionDto {idToken, confirmation: "DELETE MY ACCOUNT"}`: a
  fresh token from re-verifying the current phone. Response `{status: pending_deletion,
  purgeAfter}`. The backend deletes the session.
- `POST /v1/auth/student/recovery` → `RecoveryDto {idToken, deviceId, deviceName?,
  confirmation: "RESTORE MY ACCOUNT"}` → 201 `SessionDto`. `410` means the 30-day window
  closed. Sign-in returns `403 STUDENT_PENDING_DELETION` with `details.purgeAfter`.

## Flows

1. **Profile:** load `/me`; edit name, email, date of birth (IST date picker), and gender
   (`female`, `male`, `other`). If the new date of birth makes the student a minor by the
   IST clock, using `minimumAgeWithoutConsent` from registration requirements, require the
   parental-consent checkbox with the current version and send `parentalConsent`. Saving
   with no changes is disabled. Map `VALIDATION_FAILED` field errors onto fields.
2. **Phone change:** the student stays signed in. Enter the new number, use Firebase
   `verifyPhoneNumber`, verify the OTP, call `currentUser.updatePhoneNumber` with the
   credential, call `getIdToken(true)`, then `POST /v1/me/phone` and reload `/me`. Map
   Firebase credential errors to plain messages. If the backend fails after Firebase has
   updated the phone, retry only the backend call.
3. **Delete account:** explain the 30-day recovery window; re-verify the current phone,
   require the exact phrase `DELETE MY ACCOUNT`, use `getIdToken(true)`, and post
   `/v1/me/deletion`. On success clear the session token, sign out Firebase, and show
   `Deletion requested — you can recover until <purgeAfter in IST>`.
4. **Recovery:** when sign-in returns `STUDENT_PENDING_DELETION`, show the recovery screen
   with the purge date. The student ticks “Restore my account” and taps Restore. Send a
   fresh token, device id, and `RESTORE MY ACCOUNT`. A 201 saves the session and goes Home;
   `410` shows “The recovery window has ended” and returns to sign-in. The old placeholder
   is removed.
5. Logout remains the M1 flow.

## Rules

Data layer (DTOs, remote data source, repository) → domain interfaces → controllers. No Dio
or Firebase imports in presentation or domain. `AuthGateway` gains only methods required by
these flows. Never log phone numbers, OTPs, or tokens. Dates shown in IST use the injected
clock.

## Required tests

Test names include the FR ids. Write red tests first for:

- profile load, each editable field, only changed fields, minor-by-DOB consent at a birthday
  boundary, and field errors;
- phone change happy path, Firebase errors, backend failure after Firebase update retrying
  only the backend call, and fresh-token use;
- deletion re-verification, exact phrase, successful local cleanup and IST purge date, and
  cancellation with no request;
- recovery success/session save, 410, and fresh-token use;
- exact OpenAPI contract response shapes;
- loading, error, offline, and no-sensitive-logging widget states.

## Verification

On a clean checkout run exactly the CI commands: `dart format --output=none --set-exit-if-changed .`,
`flutter analyze`, `flutter test --coverage`, the dev APK build, and
`dart run tool/check_manifests.dart`. Run gitleaks from `.tools`. Push the branch and open the
PR to `develop`; do not merge.
