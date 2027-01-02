# Local development with MongoDB Atlas

## Windows PowerShell

When an npm script takes `--flags`, quote the npm separator as `'--'` so PowerShell
passes it through: `npm run <script> '--' --flag value`. Alternatively, run the
command through `cmd /c "npm run <script> -- --flag value"`.

## What runs where

Local `start:api`, `start:jobs`, `migrate:*` and the diagnostic demo use MongoDB Atlas. `npm test`, `npm run test:e2e`, `npm run test:cov` and CI use the in-memory replica set and need no Atlas connection.

## One-time Atlas setup

Each developer or the project administrator completes this setup.

- Create an Atlas project named `yoga-local`, separate from the dev, staging and production projects.
- Create one free M0 cluster on AWS in Mumbai (`ap-south-1`).
- Use one database per developer, named `yoga_local_<name>`.
- Create one database user per developer with the built-in `readWrite` role on that developer's database only. Do not use `atlasAdmin` or an any-database role.
- Add only the developer's own IP address to Network Access. Never add `0.0.0.0/0`.
- M0 is a replica set, so transactions work. It is shared, small and has no backups. Use it for local development only.

## Configure

Copy `.env.example` to `.env`. Set `MONGODB_URI` to the developer's `mongodb+srv://` URI and `MONGODB_DB` to the developer's database. `.env` is git-ignored. Never commit it or paste the URI anywhere.

## Run

From `backend/`, run:

```text
npm ci
npm run migrate:up
npm run migrate:status
npm run start:api
curl.exe -s http://localhost:3000/v1/health/ready
npm run start:jobs
npm run jobs:enqueue-diagnostic
npm run jobs:enqueue-diagnostic
```

The jobs process logs `diagnostic job ran` once after the two diagnostic enqueue commands.

## Data rules

Use disposable test data only. Never copy production or staging data, and never use real student phone numbers, emails or names.

## Not covered yet

Task 19 provides local disk object storage for dev/test. Set `STORAGE_DRIVER=local`, an absolute
`LOCAL_STORAGE_ROOT` outside the repository, and a 32+ character `STORAGE_SIGNING_SECRET`.
The local adapter is refused in staging and production; the S3 adapter is a later task.

## Troubleshooting

- If the IP is not on the access list, the connection times out.
- If the database user has the wrong role, the operation is not authorized.
- If the network changes, update the IP access entry.

## Staff sign-in (Task 9)

Use a Firebase dev project. Put `FIREBASE_WEB_API_KEY` in `backend/.env`; the scripts read it from there. Keep `DEV_STAFF_PASSWORD` in the shell only. The bootstrap email must be a real inbox the owner controls because password-reset and verification links are sent there.

From `backend/`, use these PowerShell steps:

```powershell
npm run migrate:up
npm run staff:bootstrap '--' --phone +91XXXXXXXXXX --email <your inbox> --name "Owner"
npm run --silent dev:staff-token '--' --email <your inbox> --send-reset
# Set a password of at least 12 characters from the email link without putting it in shell history.
$env:DEV_STAFF_PASSWORD = Read-Host 'Staff password'
npm run --silent dev:staff-token '--' --email <your inbox> --send-verify
# Open the verification link in the email.
```

In another window, start the API, then run the demo. It reads `PORT` from `backend/.env` when `--base-url` is omitted, sends the Secure cookie explicitly, and captures the CSRF token from sign-in:

```powershell
npm run start:api

# In the first window:
npm run dev:staff-demo '--' --email <your inbox>
Remove-Item Env:DEV_STAFF_PASSWORD
```

Expected output is six `PASS` lines for sign-in, `/me`, CSRF rejection, CSRF-protected sign-out, post-sign-out `/me`, and the FR-111 two-session transfer check. If it fails at step 1 with `403 STAFF_EMAIL_NOT_VERIFIED`, the verification link was not opened yet.

Each demo run signs in three times. The sign-in limit is 10 requests per IP per 15 minutes, so a fourth demo run within 15 minutes fails at step 1 with `429 RATE_LIMITED`. Wait for the rate-limit window to reset before running it again.

For a manual `curl.exe` reference, pass the cookie and CSRF token explicitly; do not rely on a cookie jar because the cookie is `Secure`:

```powershell
curl.exe -s -D sign-in.headers -H "Content-Type: application/json" -d "{\"idToken\":\"<id token>\"}" http://127.0.0.1:<PORT from backend/.env>/v1/admin/auth/sessions
# Copy __Host-staff_sid from Set-Cookie and csrfToken from the JSON response.
curl.exe -i -H "Cookie: __Host-staff_sid=<cookie>" http://127.0.0.1:<PORT from backend/.env>/v1/admin/me
curl.exe -i -X DELETE -H "Cookie: __Host-staff_sid=<cookie>" -H "X-CSRF-Token: <csrfToken>" http://127.0.0.1:<PORT from backend/.env>/v1/admin/auth/sessions/current
```

Password guessing is handled and rate-limited by Firebase; this API only applies its fixed-window request limiter.

Never paste passwords into chats, tickets or files.

## Audit log (Task 11)

Run migrations, exercise the staff demo, inspect the read API, and verify the immutable hash chain:

```powershell
npm run migrate:up
npm run migrate:status
npm run dev:staff-demo '--' --email <your inbox>
npm run audit:verify
```

The verifier reads the chain only and prints `OK: <n> events verified`. For an admin read, sign in as a Super Admin or a staff role with `audit.read`, then use the returned cookie and CSRF token:

```powershell
curl.exe -i -H "Cookie: __Host-staff_sid=<cookie>" http://127.0.0.1:<PORT>/v1/admin/audit-events?limit=50
curl.exe -i -H "Cookie: __Host-staff_sid=<cookie>" "http://127.0.0.1:<PORT>/v1/admin/audit-events?action=role.create&limit=20"
```

Manual demo checklist:

1. Run `staff:bootstrap` once with a Firebase test user and confirm one `staff.bootstrap` event.
2. Sign in to the admin session, create/update/archive/restore a test role, and invite/update/disable/enable a test staff account. Confirm each event has only ids, flags and counts in metadata.
3. Sign out and confirm the `staff.sign_out` event; repeat idempotent archive/disable/enable actions and confirm no duplicate no-op events.
4. Run `npm run audit:verify` and expect `OK: <n> events verified`.
5. In a disposable test database, change one character in an `audit_events.metadata` value, a hash, a sequence, delete an event, or change the chain head. Run the verifier and expect `BROKEN at seq <n>` without event metadata in the output; restore the test database afterward.

Audit events are retained permanently and become anonymised when referenced account data is purged.

## FAQs and policies (Task 12)

Use a disposable dev or test database. The seed refuses to run in other environments and is safe to repeat; it creates placeholder text only, not legal policy copy:

```powershell
npm run migrate:up
npm run dev:seed-content
```

Start the API and check the public content routes:

```powershell
npm run start:api
curl.exe -i http://127.0.0.1:<PORT>/v1/faqs
curl.exe -i http://127.0.0.1:<PORT>/v1/policies/current
curl.exe -i http://127.0.0.1:<PORT>/v1/policies/terms/current
```

For admin changes, sign in as a Super Admin or a staff role with `content.manage`, and send the Secure session cookie plus the CSRF token. Mutating routes also require the fresh re-authentication token:

```powershell
curl.exe -i -H "Cookie: __Host-staff_sid=<cookie>" http://127.0.0.1:<PORT>/v1/admin/faq-categories
curl.exe -i -X POST -H "Cookie: __Host-staff_sid=<cookie>" -H "X-CSRF-Token: <csrfToken>" -H "X-Reauth-Token: <reauthToken>" -H "Content-Type: application/json" -d '{"name":"Practice","order":1}' http://127.0.0.1:<PORT>/v1/admin/faq-categories
curl.exe -i -H "Cookie: __Host-staff_sid=<cookie>" http://127.0.0.1:<PORT>/v1/admin/policies
```

Published policy versions cannot be edited. Create or update a draft, then publish it; public reads expose the published body and version only. Check the resulting immutable audit entries with `npm run audit:verify`. Do not put phone numbers, email addresses, display names, tokens, or policy/FAQ text in audit metadata.

## Student registration (Task 13)

Use the Firebase Authentication Emulator for this manual demo; it keeps test phone identities local and avoids production credentials. Firebase documents connecting applications to the Auth Emulator at [Connect your app to the Authentication Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth). Configure the Android/iOS development build to use the emulator, and set the backend's Firebase emulator/project settings in `backend/.env`.

```powershell
firebase emulators:start --only auth
npm run migrate:up
npm run start:api
```

In the app, create an emulator phone user, then open registration requirements and confirm the five current policy versions, the three allowed genders and the minimum age. Register an adult with a valid device id and all current required policy versions; confirm the response contains an opaque session token and that one `student_sessions` document exists. Sign in again with a second device id and confirm the same account still has one session document with an incremented generation. Register a minor once without parental consent (expect 400), then with the current parental-consent version (expect 201). Try a stale policy version, password-provider token, suspended account, and malformed device id; each must fail without echoing the token or personal fields.

This demo uses emulator credentials only. Production Firebase credentials, phone numbers and policy text must not be committed or pasted into logs, tickets or chat.

## Secret scanning

Run the same ref-scoped command used by CI from the repository root:

```powershell
gitleaks git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .
```

A plain `gitleaks git .` also scans editor-tool checkpoint refs, such as Cline's `refs/cline/*`, and can report example or test values that CI never sees because CI clones branch history only.

## Student guard and profile (Task 14)

Use the Firebase Authentication Emulator for the student flow. Start the emulator, apply migrations, and run the API:

```powershell
firebase emulators:start --only auth
npm run migrate:up
npm run start:api
```

Register a phone user and sign in from two emulated devices. Send the Firebase ID token in `X-Firebase-Token` and retain each opaque session token as `Authorization: Bearer <session-token>`. Confirm that the first device receives `401 SESSION_REPLACED` after the second device signs in, while the second device can call:

```powershell
curl.exe -i -H "Authorization: Bearer <session-token>" -H "X-Firebase-Token: <firebase-id-token>" http://127.0.0.1:<PORT>/v1/me
curl.exe -i -X PATCH -H "Authorization: Bearer <session-token>" -H "X-Firebase-Token: <firebase-id-token>" -H "Content-Type: application/json" -d '{"fullName":"Updated Name"}' http://127.0.0.1:<PORT>/v1/me
curl.exe -i -X DELETE -H "Authorization: Bearer <session-token>" -H "X-Firebase-Token: <firebase-id-token>" http://127.0.0.1:<PORT>/v1/auth/student/sessions/current
```

For a phone change, send a fresh Firebase phone ID token to `POST /v1/me/phone`; the token must belong to the same Firebase uid and a different phone number. For a date-of-birth change that makes the student a minor, include the current parental-consent version; the acceptance and profile update are committed together. Missing or malformed session headers, invalid Firebase tokens, suspended/blocked accounts and deleted sessions fail closed. The API never returns or logs session tokens, phone numbers, email addresses or display names in error details.

## Student suspension (Task 15)

Use a staff session with the appropriate permissions, a CSRF token, and a fresh `X-Reauth-Token` for each state-changing request. List students, inspect a detail record, suspend, lift, or permanently block:

```powershell
curl.exe -i -H "Cookie: __Host-staff_sid=<staff-cookie>" http://127.0.0.1:<PORT>/v1/admin/students?status=active&limit=25
curl.exe -i -H "Cookie: __Host-staff_sid=<staff-cookie>" http://127.0.0.1:<PORT>/v1/admin/students/<student-id>
curl.exe -i -X POST -H "Cookie: __Host-staff_sid=<staff-cookie>" -H "X-CSRF-Token: <csrf-token>" -H "X-Reauth-Token: <fresh-token>" -H "Content-Type: application/json" -d '{"reason":"Repeated policy violations","subscriptionNote":"Subscription remains unchanged"}' http://127.0.0.1:<PORT>/v1/admin/students/<student-id>/suspend
curl.exe -i -X POST -H "Cookie: __Host-staff_sid=<staff-cookie>" -H "X-CSRF-Token: <csrf-token>" -H "X-Reauth-Token: <fresh-token>" -H "Content-Type: application/json" -d '{"reason":"Suspension review completed"}' http://127.0.0.1:<PORT>/v1/admin/students/<student-id>/lift-suspension
curl.exe -i -X POST -H "Cookie: __Host-staff_sid=<staff-cookie>" -H "X-CSRF-Token: <csrf-token>" -H "X-Reauth-Token: <fresh-token>" -H "Content-Type: application/json" -d '{"reason":"Permanent block required"}' http://127.0.0.1:<PORT>/v1/admin/students/<student-id>/block
curl.exe -i -X POST -H "Cookie: __Host-staff_sid=<staff-cookie>" -H "X-CSRF-Token: <csrf-token>" -H "X-Reauth-Token: <fresh-token>" -H "Content-Type: application/json" -d '{"reason":"Mistaken block reviewed"}' http://127.0.0.1:<PORT>/v1/admin/students/<student-id>/unblock
```

Suspension and blocking revoke the student's active session and write an immutable audit event in the same transaction. A Super Admin may unblock a blocked student with fresh re-authentication and a mandatory reason; the action is audited and does not modify subscription data. The subscription note is informational. Do not use real phone numbers, email addresses, tokens or production credentials in this demo.

## Admin student screen seed

On a disposable dev or test database, after running migrations and bootstrapping the staff owner,
seed four clearly marked placeholder students for the admin screens:

```powershell
npm run migrate:up
npm run dev:seed-students
```

The command creates two active students, one suspended student with reason `DEV PLACEHOLDER`, and
one pending-deletion student. It uses fake Firebase UIDs and phone numbers, accepts the current
required policies, writes the suspension audit event with the CLI actor, and is safe to repeat.
The second run reports zero new students. It refuses to run when `APP_ENV` is not `dev` or `test`.

## Account deletion and recovery (Task 16)

Use the Firebase Authentication Emulator and a disposable dev/test database. Apply migration 0009, start the API and jobs processes, and register a test student:

```powershell
firebase emulators:start --only auth
npm run migrate:up
npm run start:api
npm run start:jobs
```

With the student session and a fresh Firebase ID token, request deletion. The body must contain the exact confirmation shown below; the response includes the recovery deadline and the current session is invalidated:

```powershell
curl.exe -i -X POST -H "Authorization: Bearer <session-token>" -H "X-Firebase-Token: <firebase-id-token>" -H "X-Reauth-Token: <fresh-token>" -H "Content-Type: application/json" -d '{"idToken":"<firebase-id-token>","confirmation":"DELETE MY ACCOUNT"}' http://127.0.0.1:<PORT>/v1/me/deletion
```

Before `purgeAfter`, use the public recovery endpoint with the exact confirmation `RESTORE MY ACCOUNT` and a new device id. At or after the deadline, recovery returns `410 RECOVERY_WINDOW_CLOSED`; register again instead. The daily purge dispatcher runs at 03:00 IST. To run one due account immediately in dev/test, use:

```powershell
npm run dev:purge-now '--' --account <student-account-id>
```

The helper is rejected outside `APP_ENV=dev|test`. Purging removes student personal data and sessions, retains audit/legal/financial records, deletes the Firebase user with retry-safe state, and exposes only the anonymised `purged` admin detail. Never use real phone numbers, email addresses, display names, tokens or production credentials in this demo.

## Media library (Task 18)

Use `APP_ENV=dev` or `APP_ENV=test` with a bootstrapped owner. Follow the staff bootstrap steps above if the database is new. The seed records the owner's staff ID as creator and audits with the CLI actor. It creates three categories, three difficulty levels, and three assets titled `DEV PLACEHOLDER` on the first run against an empty library. A repeat reports zero new items.

From `backend/`:

```powershell
npm run migrate:up
npm run dev:seed-media
# In another window, from backend:
npm run start:api
```

Sign in as the owner or with a staff account that has `media.manage`. Set `$staffEmail` to that account's email and replace `<PORT>` with the API port. The sign-in sequence captures the cookie and CSRF token in PowerShell variables.

```powershell
$baseUrl = 'http://127.0.0.1:<PORT>'
$env:DEV_STAFF_PASSWORD = Read-Host 'Staff password'
try {
  $idToken = npm run --silent dev:staff-token '--' --email $staffEmail
  $requestBody = @{ idToken = $idToken } | ConvertTo-Json -Compress
  $signIn = $requestBody | curl.exe -fsS -i -H 'Content-Type: application/json' --data-binary '@-' "$baseUrl/v1/admin/auth/sessions"
  $cookieHeader = $signIn | Select-String '^Set-Cookie:\s*(__Host-staff_sid=[^;]+)' | Select-Object -First 1
  $cookie = $cookieHeader.Matches[0].Groups[1].Value
  $csrf = ($signIn | Select-Object -Last 1 | ConvertFrom-Json).csrfToken
  curl.exe -fsS -H "Cookie: $cookie" -H "X-CSRF-Token: $csrf" "$baseUrl/v1/admin/media"
} finally {
  Remove-Item Env:DEV_STAFF_PASSWORD -ErrorAction SilentlyContinue
  Remove-Variable idToken, requestBody, signIn, cookieHeader, cookie, csrf -ErrorAction SilentlyContinue
}

npm run audit:verify
```

On a clean dev library, the list returns three items with `processingStatus: awaiting_upload`. The audit verifier prints the number of verified events.

## HLS encoding (Task 20)

Install FFmpeg on Windows if it is not already available:

```powershell
winget install Gyan.FFmpeg
```

With `APP_ENV=dev`, a media asset that has a completed source upload can be encoded without changing
its database status:

```powershell
npm run dev:encode-sample '--' --media <24-hex-media-id>
```

The command prints the encode summary and master key. Open the resulting local file in VLC at
`<LOCAL_STORAGE_ROOT>\hls\<mediaId>\<encodeId>\master.m3u8`. The helper is read-only with respect
to media status; Task 21 owns processing transitions and retries.

## Premieres (Task 22)

Use a disposable dev database, a bootstrapped staff owner and a registered test student. The staff session needs `premieres.schedule` for the calendar and `media.manage` for deletion. Follow [Media library (Task 18)](#media-library-task-18) for the staff account setup and [Student guard and profile (Task 14)](#student-guard-and-profile-task-14) for test student sessions.

From `backend/`, with `APP_ENV=dev` and `DEV_ENTITLE_ALL_STUDENTS=false` in `.env`:

```powershell
npm run migrate:up
npm run dev:seed-media
npm run dev:seed-premiere
# In a second window from backend:
npm run start:api
```

Replace `<PORT>` with the API port. Set `$staffEmail` to the test staff account's email and obtain a fresh test student Firebase ID token through phone OTP. Capture the staff cookie and CSRF token and exchange the student ID token for the app session:

```powershell
$baseUrl = 'http://127.0.0.1:<PORT>'
$env:DEV_STAFF_PASSWORD = Read-Host 'Test staff password' -MaskInput
$staffToken = npm run --silent dev:staff-token '--' --email $staffEmail
$staffSignIn = @{ idToken = $staffToken } | ConvertTo-Json -Compress |
  curl.exe -fsS -i -H 'Content-Type: application/json' --data-binary '@-' "$baseUrl/v1/admin/auth/sessions"
$staffCookieLine = $staffSignIn | Select-String '^Set-Cookie:\s*(__Host-staff_sid=[^;]+)' | Select-Object -First 1
$staffCookie = $staffCookieLine.Matches[0].Groups[1].Value
$csrf = ($staffSignIn | Select-Object -Last 1 | ConvertFrom-Json).csrfToken

$studentIdToken = Read-Host 'Fresh test student Firebase ID token' -MaskInput
$studentSignIn = @{ idToken = $studentIdToken; deviceId = 'premiere-task-22-demo' } |
  ConvertTo-Json -Compress |
  curl.exe -fsS -H 'Content-Type: application/json' --data-binary '@-' "$baseUrl/v1/auth/student/sessions"
$studentSession = ($studentSignIn | ConvertFrom-Json).sessionToken
curl.exe -si -H "Authorization: Bearer $studentSession" -H "X-Firebase-Token: $studentIdToken" "$baseUrl/v1/premiere/today"
# Expect 403 SUBSCRIPTION_REQUIRED.
```

Set `DEV_ENTITLE_ALL_STUDENTS=true` in the local `.env` and restart the API. The two staff reads should show tomorrow and the following day scheduled, and three fallback items. With the same student session, confirm the two reads return the same media ID and `source: fallback`.

```powershell
curl.exe -fsS -H "Cookie: $staffCookie" "$baseUrl/v1/admin/premieres"
$fallback = curl.exe -fsS -H "Cookie: $staffCookie" "$baseUrl/v1/admin/premieres/fallback" | ConvertFrom-Json
$fallback.items
1..2 | ForEach-Object {
  curl.exe -fsS -H "Authorization: Bearer $studentSession" -H "X-Firebase-Token: $studentIdToken" "$baseUrl/v1/premiere/today"
}
```

Schedule the first seeded media item for the current IST day. The student read should now return `source: scheduled` and a higher `revision`. A delete for another member of the fallback list should return `409 MEDIA_IN_FALLBACK_LIST`. Obtain a fresh, single-use Firebase ID token for the deleting staff account.

```powershell
$istDay = [DateTimeOffset]::UtcNow.ToOffset([TimeSpan]::FromMinutes(330)).ToString('yyyy-MM-dd')
@{ istDay = $istDay; mediaId = $fallback.items[0].id } | ConvertTo-Json -Compress |
  curl.exe -si -H "Cookie: $staffCookie" -H "X-CSRF-Token: $csrf" -H 'Content-Type: application/json' --data-binary '@-' "$baseUrl/v1/admin/premieres"

curl.exe -fsS -H "Authorization: Bearer $studentSession" -H "X-Firebase-Token: $studentIdToken" "$baseUrl/v1/premiere/today"
$reauth = npm run --silent dev:staff-token '--' --email $staffEmail
$fallbackMediaId = $fallback.items[2].id
curl.exe -si -X DELETE -H "Cookie: $staffCookie" -H "X-CSRF-Token: $csrf" -H "X-Reauth-Token: $reauth" "$baseUrl/v1/admin/media/$fallbackMediaId"
npm run audit:verify
Remove-Item Env:DEV_STAFF_PASSWORD
Remove-Variable staffToken, staffSignIn, staffCookieLine, staffCookie, csrf, studentIdToken, studentSignIn, studentSession, reauth
```

Set `DEV_ENTITLE_ALL_STUDENTS=false` again and restart the API. The override is restricted to `dev` and `test`. Use a fresh dev database if today's premiere has already been scheduled during an earlier demo.

## Free videos (Task 25)

Use a disposable dev database, a bootstrapped staff owner with `free-videos.manage`, and a registered test student. The three seeded entries have placeholder YouTube IDs for API demos. Use a public or unlisted YouTube video for any separate playback demo. The student can use the catalogue with the default entitlement setting.

From `backend/`, with `APP_ENV=dev` in `.env`:

```powershell
npm run migrate:up
npm run dev:seed-media
npm run dev:seed-free-videos
# In a second window from backend:
npm run start:api
```

Replace `<PORT>` and set `$staffEmail` to the test staff account's email. Sign in and capture the staff cookie and CSRF token. Use phone OTP to obtain a fresh test student Firebase ID token and exchange it for an app session.

```powershell
$baseUrl = 'http://127.0.0.1:<PORT>'
$staffEmail = Read-Host 'Test staff email'
$env:DEV_STAFF_PASSWORD = Read-Host 'Test staff password' -MaskInput
$staffToken = npm run --silent dev:staff-token '--' --email $staffEmail
$staffSignIn = @{ idToken = $staffToken } | ConvertTo-Json -Compress |
  curl.exe -fsS -i -H 'Content-Type: application/json' --data-binary '@-' "$baseUrl/v1/admin/auth/sessions"
$staffCookieLine = $staffSignIn | Select-String '^Set-Cookie:\s*(__Host-staff_sid=[^;]+)' | Select-Object -First 1
$staffCookie = $staffCookieLine.Matches[0].Groups[1].Value
$csrf = ($staffSignIn | Select-Object -Last 1 | ConvertFrom-Json).csrfToken

$studentIdToken = Read-Host 'Fresh test student Firebase ID token' -MaskInput
$studentSignIn = @{ idToken = $studentIdToken; deviceId = 'free-video-task-25-demo' } |
  ConvertTo-Json -Compress |
  curl.exe -fsS -H 'Content-Type: application/json' --data-binary '@-' "$baseUrl/v1/auth/student/sessions"
$studentSession = ($studentSignIn | ConvertFrom-Json).sessionToken
```

The student list should show three items in newest-first order. Searching for `placeholder` should return all three, and the categories endpoint should return three options. Unpublish an item as staff and verify the student list then contains two items.

```powershell
$catalogue = curl.exe -fsS -H "Authorization: Bearer $studentSession" -H "X-Firebase-Token: $studentIdToken" "$baseUrl/v1/free-videos" | ConvertFrom-Json
$catalogue.items
curl.exe -fsS -H "Authorization: Bearer $studentSession" -H "X-Firebase-Token: $studentIdToken" "$baseUrl/v1/free-videos?q=placeholder"
curl.exe -fsS -H "Authorization: Bearer $studentSession" -H "X-Firebase-Token: $studentIdToken" "$baseUrl/v1/free-videos/categories"

$freeVideoId = $catalogue.items[0].id
curl.exe -fsS -X POST -H "Cookie: $staffCookie" -H "X-CSRF-Token: $csrf" "$baseUrl/v1/admin/free-videos/$freeVideoId/unpublish"
curl.exe -fsS -H "Authorization: Bearer $studentSession" -H "X-Firebase-Token: $studentIdToken" "$baseUrl/v1/free-videos"
```

If the API started with `YOUTUBE_API_KEY` set, preview a public YouTube video as staff. The response includes the video ID, title, description and duration in seconds when available.

```powershell
$youtubeUrl = Read-Host 'Public YouTube video URL'
@{ youtubeUrl = $youtubeUrl } | ConvertTo-Json -Compress |
  curl.exe -fsS -H "Cookie: $staffCookie" -H "X-CSRF-Token: $csrf" -H 'Content-Type: application/json' --data-binary '@-' "$baseUrl/v1/admin/free-videos/lookup"
```

To verify permanent deletion, obtain a fresh single-use staff Firebase ID token and delete the unpublished placeholder. Expect HTTP 204. Verify the audit chain and clear the credentials from the shell.

```powershell
$reauth = npm run --silent dev:staff-token '--' --email $staffEmail
curl.exe -si -X DELETE -H "Cookie: $staffCookie" -H "X-CSRF-Token: $csrf" -H "X-Reauth-Token: $reauth" "$baseUrl/v1/admin/free-videos/$freeVideoId"
npm run audit:verify
Remove-Item Env:DEV_STAFF_PASSWORD
Remove-Variable staffToken, staffSignIn, staffCookieLine, staffCookie, csrf, studentIdToken, studentSignIn, studentSession, reauth
```

### YouTube API key (optional)

1. In Google Cloud Console, open the Firebase project `yogawithrenutayal`.
2. Enable YouTube Data API v3.
3. Under Credentials, create an API key restricted to YouTube Data API v3.
4. Put the key in `backend/.env` as `YOUTUBE_API_KEY` and restart the local API. Keep the key out of Git. Staging and production keys come from the secret manager in Task 7.
