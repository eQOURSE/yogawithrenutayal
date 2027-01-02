# Yoga With Renu Tayal mobile app

Student app for Android 10 (API 29) and later and iOS 15 and later. The project was generated with Flutter 3.50.1 and Dart 3.14.0.

From this directory, connect a test device or start a simulator and run the app.

```sh
flutter pub get
flutter run
```

Run a flavor explicitly when connecting to an environment:

```sh
flutter run --flavor dev -t lib/main_dev.dart
flutter run --flavor staging -t lib/main_staging.dart --dart-define=API_BASE_URL=https://staging.example
flutter run --flavor prod -t lib/main_prod.dart --dart-define=API_BASE_URL=https://api.example
```

The Android emulator reaches the PC's backend at `10.0.2.2:8000`. A real phone can use
`adb reverse tcp:8000 tcp:8000`, then `http://127.0.0.1:8000` for the dev flavor.

### Firebase setup (dev)

Firebase setup is local-only. In Firebase project `yogawithrenutayal`, add the Android app with
package `com.yogawithrenutayal.app.dev`. Add the devDebug SHA-1 and SHA-256 from
`android/gradlew.bat signingReport`, download `google-services.json`, and place it at
`android/app/src/dev/google-services.json`. In Firebase Authentication, enable the Phone
provider and add a test phone number.

Run the dev flavor with:

```sh
flutter run --flavor dev -t lib/main_dev.dart
```

The emulator reaches the backend at `http://10.0.2.2:8000`. A real phone needs
`adb reverse tcp:8000 tcp:8000` and `API_BASE_URL=http://127.0.0.1:8000`.

Staging, prod and iOS apps are registered later with their own local configuration files.
For reference, the Android files will be placed at:

- `android/app/src/dev/google-services.json` for `com.yogawithrenutayal.app.dev`;
- `android/app/src/staging/google-services.json` for `com.yogawithrenutayal.app.staging`;
- `android/app/src/prod/google-services.json` for `com.yogawithrenutayal.app`.

For iOS, download the matching `GoogleService-Info.plist` for each flavor and use the local
scheme/configuration setup. The Android Google Services Gradle plugin is applied for all flavors;
the task for a flavor without a local file is disabled, so CI and staging/prod builds still work.
If a runtime configuration is missing, the app shows the setup error screen. These files are
gitignored and must never be committed.

### Firebase authentication smoke check (M1)

With the backend running, use a Firebase test phone number to register a student, sign out,
and sign in again. Start a second dev emulator and sign in with the same number; the first
emulator must show “You signed in on another device.” The app obtains fresh Firebase ID tokens
for session and registration exchanges, and stores only the backend session token in secure
storage. Do not print or commit phone numbers, OTPs, tokens, or Firebase configuration files.

Run the smoke test, Dart formatting check, and static analysis locally.

```sh
flutter test
dart format --output=none --set-exit-if-changed lib test
flutter analyze
```

For the M1 pre-push check, run `flutter test --coverage`, the dev APK build, and
`dart run tool/check_manifests.dart`; the latter also proves a staging build succeeds without
a staging Firebase file.

iOS development requires a Mac with Xcode. The generated `com.example` identifiers are for local development. Set the production application IDs and signing configuration before registering the apps for store distribution.

The iOS dev debug ATS exception is limited to `localhost`; release builds keep ATS fully enabled.
The CI workflow checks Android and debug builds; iOS builds are left for a later task.
