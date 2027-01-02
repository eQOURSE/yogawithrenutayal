# Task M0: app foundation for the backend connection

**FRs:** foundation for FR-001–FR-006 (no user-visible feature yet).
**Branch:** `chore/mobile-foundation` from up-to-date `develop`.
**Read first:** `mobile/docs/tasks/README.md`, `AGENTS.md` §5–§7,
`docs/decisions/mobile-architecture.md`, and the student paths in `docs/api/openapi.json`.
**Scope:** infrastructure only. Don't change any screen's behaviour and don't remove mocks yet
(M1 does that).

## 1. Flavors and entry points

- Three flavors, `dev`, `staging` and `prod`, on Android (product flavors) and iOS (schemes and
  build configurations), matching AGENTS.md §6.
- Entry points `lib/main_dev.dart`, `lib/main_staging.dart` and `lib/main_prod.dart`. Each builds an
  `AppConfig` and calls one shared `bootstrap(config)`. `lib/main.dart` points to dev.
- Android application id suffixes: `.dev` and `.staging`; prod has none. App names show the flavor
  for dev and staging.

## 2. `AppConfig` (`lib/core/config/`)

An immutable object with `flavor`, `apiBaseUrl`, and `firebaseOptions` source. It's provided with
a Riverpod provider.

| Flavor    | `apiBaseUrl`                                                                                  |
| --------- | --------------------------------------------------------------------------------------------- |
| `dev`     | from `--dart-define=API_BASE_URL=...`; default `http://10.0.2.2:8000` on the Android emulator |
| `staging` | `--dart-define` only; must be `https://`, otherwise startup fails                              |
| `prod`    | `--dart-define` only; must be `https://`, otherwise startup fails                              |

- A missing or invalid value shows a plain "configuration error" screen, never a crash.
- Document in `mobile/README.md`:
  - the Android emulator reaches the PC's backend at `10.0.2.2:8000`;
  - a real phone needs `adb reverse tcp:8000 tcp:8000`, then `http://127.0.0.1:8000`.

## 3. Cleartext only for local development (open decision, see end)

- Release builds keep `android:usesCleartextTraffic="false"` and iOS ATS fully on.
- **dev flavor, debug build only:** an Android `network_security_config` in the **`dev` debug
  source set only** that allows cleartext to `10.0.2.2`, `127.0.0.1` and `localhost` and nothing
  else. iOS dev debug: an ATS exception for `localhost` only.
- Add a test or script check that fails if the main or release manifest allows cleartext.

## 4. API client (`lib/core/network/`)

Use **`dio`** (justify in the PR: interceptors, cancellation, typed errors).

- Base URL from `AppConfig`, `/v1` prefix, JSON, 15-second connect and 30-second receive timeouts.
- `X-Request-Id` header on every request (a UUID from an injectable generator).
- **Auth interceptor:** when a session exists, adds `Authorization: Bearer <sessionToken>` and
  `X-Firebase-Token: <current Firebase ID token>`, both required by the backend's student guard.
  The Firebase token comes from an injectable `IdTokenProvider`, so tests don't need Firebase.
- **Error mapping:** turn responses into a sealed `ApiFailure`:
  - `network` (no connection or timeout);
  - `unauthorized` (401);
  - `forbidden` (403, carrying the code);
  - `notFound`;
  - `conflict`;
  - `validation`;
  - `rateLimited` (with `Retry-After` seconds);
  - `server`;
  - `unknown`.
  
  Each carries the backend `error.code` when present. Known codes are an enum; unknown codes map to
  `unknown`.
- **Session-ended codes:** `STUDENT_SESSION_REPLACED` (or whatever the backend uses, check
  OpenAPI and `backend/src/modules/students`), suspended, blocked and pending-deletion codes emit a
  `sessionEnded(reason)` event that M1 uses to sign out and route.
- **Never log** headers, bodies, tokens or phone numbers. A debug-only logger may print the method,
  path and status.

## 5. Secure storage (`lib/core/storage/`)

- Add **`flutter_secure_storage`**. Wrap it in a `SecureStore` interface with an in-memory fake for
  tests.
- It stores the session token and the device id only.
- **Device id:** generated once with secure randomness (`Random.secure`, 32 bytes, base64url) and
  kept in secure storage. The backend requires a device id on sign-in; check its format in
  OpenAPI.

## 6. Firebase

- Add **`firebase_core`** and **`firebase_auth`**. Initialise in `bootstrap` per flavor.
- `google-services.json` (Android, per flavor source set) and `GoogleService-Info.plist` (iOS)
  are **not committed**. Add them to `mobile/.gitignore` and document in `mobile/README.md` where
  each developer downloads them (Firebase project `yogawithrenutayal`, the dev apps).
- If a config file is missing, show a clear setup error in debug, not a crash.
- Wrap Firebase behind an `AuthGateway` interface (`sendOtp`, `verifyOtp`, `currentIdToken`,
  `signOut`), so app code and tests never touch the Firebase SDK directly. M1 implements the flows.

## 7. CI (`.github/workflows/mobile.yml`)

Follow the pattern of `backend.yml` and `admin.yml`:

- a `changes` job for `mobile/**` and the workflow file;
- a `checks` job with pinned Flutter 3.50.1 stable:
  - `flutter pub get`;
  - `dart format --output=none --set-exit-if-changed .`;
  - `flutter analyze`;
  - `flutter test --coverage`, with an **80% coverage gate** on changed code;
  - `flutter build apk --debug --flavor dev -t lib/main_dev.dart`;
- an always-running aggregate job named **`mobile-ci`**.

CI has no Firebase config files, so the build must work without them (use a CI-only placeholder
file written in the workflow, clearly fake, or guard initialisation). This workflow is the only CI
change allowed. iOS builds are left for a later task; note it in the README.

## Required tests (names include FR ids)

1. `AppConfig`: dev default, staging and prod rejecting `http://`, missing values.
2. API client with a fake HTTP adapter:
   - the headers are attached only when a session exists;
   - `X-Request-Id` is always present;
   - each status and code maps to the right `ApiFailure`;
   - `Retry-After` is parsed;
   - timeouts map to `network`;
   - session-ended codes emit the event;
   - nothing sensitive is logged (capture the logger).
3. `SecureStore`: the device id is generated once and reused; the token is saved and cleared.
4. Manifest check: cleartext is allowed only in the dev debug config.
5. Existing widget tests still pass.

## Commits

1. `docs(FR-001): mobile task briefs` (this folder)
2. `test(FR-001): mobile config, API client and secure storage (red)`
3. `feat(FR-001): mobile flavors, config and API client`
4. `feat(FR-001): secure storage, device id and Firebase gateway`
5. `ci: mobile workflow with mobile-ci check`

## PR

Title: `chore(FR-001): mobile foundation for the backend connection (Task M0)`.
Security impact: medium (token storage, network config, cleartext scope). Include a checklist:

- tokens in secure storage only;
- cleartext only in the dev debug build, only to local addresses;
- no Firebase config committed;
- no sensitive logging.

## Open decision (ask before section 3 if it's not settled)

Local testing from an emulator or phone needs plain HTTP to the PC's backend, but AGENTS.md says
no cleartext. This brief proposes a narrow exception: **dev flavor, debug build only, to
`10.0.2.2`, `127.0.0.1` and `localhost` only**. If the user hasn't confirmed it, stop at section 3
and ask.
