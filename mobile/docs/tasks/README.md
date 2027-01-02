# Student app: connecting the Flutter app to the backend

The screens in `mobile/` exist, but every one reads local mock data (for example `kMockOtp` in
`auth_controller.dart`). These tasks replace the mocks with the real backend, one feature at a
time. Do them in order.

| #   | Task                                                                          | Backend ready?                  |
| --- | ----------------------------------------------------------------------------- | ------------------------------- |
| M0  | [Foundation: flavors, config, API client, secure storage, Firebase, CI](task-m0-foundation.md) | Yes                             |
| M1  | [Sign-in, registration and single-device session](task-m1-auth.md)            | Yes (Tasks 13–14)               |
| M2  | Profile, phone change, logout, account deletion and recovery                  | Yes (Tasks 14, 16)              |
| M3  | Free video library and YouTube player                                         | Yes (Task 25)                   |
| M4  | Today's premiere card (details only, no playback yet)                         | Yes (Task 22)                   |
| M5  | FAQs and policies                                                             | Yes (Task 12)                   |
| M6+ | Premiere playback, subscriptions and Paytm, progress, chat, notifications     | Waits for backend Tasks 23, 26+ |

Briefs for M2–M5 are written after M1 is reviewed, so they reuse what M0 and M1 establish.

## Read first, for every task

- `AGENTS.md`, especially §5 (security) and §6 (Flutter standards);
- `docs/decisions/mobile-architecture.md` (Riverpod, go_router, theme tokens);
- `docs/api/openapi.json` on `develop`: the only source for paths, fields, enums and error codes.
  Never guess a field name. If something you need isn't there, stop and ask;
- the backend brief for the feature, listed in each task.

## Shared rules

- **Architecture** (AGENTS.md §6): `presentation → domain ← data`. Domain has no Flutter or package
  imports. Each feature gets a `data/` folder with DTOs, a remote data source and a repository
  implementation. Controllers depend on repository interfaces, injected with Riverpod providers.
- **No mock data in the app.** Remove each mock as its feature is connected. Tests use fakes at the
  repository or HTTP boundary, never a mock mode inside the app.
- **Errors:** map the backend's `error.code` to a typed failure and a plain-English message kept
  in `AppStrings`. Never show the server's message text.
- **Every screen** keeps its loading, empty, error (with retry) and offline states.
- **Time:** use the injected `AppClock` and IST helpers. Never call `DateTime.now()` in business
  logic.
- **Security:**
  - tokens live only in `flutter_secure_storage`, never in SharedPreferences, logs or source;
  - no `print`, and no phone numbers, tokens or names in logs or crash output;
  - release builds keep `usesCleartextTraffic="false"` and iOS ATS on.
- **Config and secrets:** `google-services.json` and `GoogleService-Info.plist` are never committed.
  Each developer places them locally; they're listed in `.gitignore`.
- **Dependencies:** add a package only when the brief names it or you justify it in the PR. Pin
  versions and commit `pubspec.lock`. Check each package's docs before using its API.
- **No hard-coded OS paths,** and tests must pass the same on Windows, Linux and macOS.

## Process

1. Branch from up-to-date `develop` with the name in the brief.
2. Red tests first, committed as `test(FR-xxx): ... (red)`, with the failing summary pasted in the
   report. Test names include FR ids.
3. Implement, then refactor with the tests green.
4. Before pushing, run on a clean checkout (`git worktree add --detach <temp> HEAD`), from
   `mobile/`:
   - `dart format --output=none --set-exit-if-changed .`;
   - `flutter analyze` (zero issues);
   - `flutter test --coverage` (report the total, and the changed folders);
   - `flutter build apk --debug --flavor dev -t lib/main_dev.dart`.

   Then from the repo root run
   `.tools\gitleaks-8.30.1\gitleaks.exe git --redact --exit-code 1 --log-opts="--branches --remotes --tags" .`
5. Open the PR to **`develop`** (check the base), with the AGENTS.md §8 fields and screenshots. If
   GitHub returns 403, give the compare URL, title and full body. Don't merge.

## Report back with

Branch, commits, PR or compare URL, red and green test lines, coverage, screenshots, deviations
(including any file changed outside the task's folders), and open questions.
