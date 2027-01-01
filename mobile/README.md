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

Firebase setup is local-only. Download the dev Android app configuration for Firebase project
`yoga-app-4106` into `android/app/src/dev/google-services.json`, and the dev iOS
`GoogleService-Info.plist` into `ios/Runner/GoogleService-Info.plist`. Staging and production
developers use their corresponding flavor app configurations in the same local-only locations.
These files are ignored and must never be committed. CI builds do not require Firebase config.

Run the smoke test, Dart formatting check, and static analysis locally.

```sh
flutter test
dart format --output=none --set-exit-if-changed lib test
flutter analyze
```

iOS development requires a Mac with Xcode. The generated `com.example` identifiers are for local development. Set the production application IDs and signing configuration before registering the apps for store distribution.

The iOS dev debug ATS exception is limited to `localhost`; release builds keep ATS fully enabled.
The CI workflow checks Android and debug builds; iOS builds are left for a later task.
