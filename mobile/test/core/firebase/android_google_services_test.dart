import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/config/app_config.dart';
import 'package:yoga_with_renu_tayal/main.dart';

void main() {
  test('FR-001 mobile CI rejects tracked Firebase configuration files', () {
    final workflow = File('../.github/workflows/mobile.yml').readAsStringSync();
    expect(workflow, contains('git ls-files'));
    expect(workflow, contains(r'google-services\.json'));
    expect(workflow, contains(r'GoogleService-Info\.plist'));
  });

  testWidgets('FR-001 non-Firebase initialization failure shows setup error', (
    tester,
  ) async {
    await bootstrap(
      AppConfig.fromEnvironment(flavor: AppFlavor.dev),
      firebaseInitializer: () async => throw StateError('private detail'),
    );
    await tester.pump();

    expect(find.textContaining('Firebase setup error'), findsOneWidget);
    expect(find.textContaining('private detail'), findsNothing);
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
