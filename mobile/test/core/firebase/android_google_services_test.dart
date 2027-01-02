import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/main.dart';

void main() {
  test('FR-001 Android Google Services is declared and conditional for CI', () {
    final settings = File('android/settings.gradle.kts').readAsStringSync();
    final app = File('android/app/build.gradle.kts').readAsStringSync();
    expect(settings, contains('com.google.gms.google-services'));
    expect(app, contains('google-services.json'));
    expect(app, contains('apply(plugin = "com.google.gms.google-services")'));
    expect(app, contains('tasks.configureEach'));
    expect(app, contains('enabled = false'));
    expect(app, contains('src/\$flavor/google-services.json'));
  });

  test('FR-001 mobile CI rejects tracked Firebase configuration files', () {
    final workflow = File('../.github/workflows/mobile.yml').readAsStringSync();
    expect(workflow, contains('git ls-files'));
    expect(workflow, contains('google-services.json'));
    expect(workflow, contains('GoogleService-Info.plist'));
  });

  testWidgets('FR-001 missing Firebase configuration shows setup error', (
    tester,
  ) async {
    await tester.pumpWidget(
      const ConfigurationErrorScreen(message: 'Firebase setup error'),
    );
    expect(find.textContaining('Configuration error'), findsOneWidget);
    expect(find.textContaining('Firebase setup error'), findsOneWidget);
  });
}
