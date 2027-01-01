import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/main.dart';

void main() {
  test('FR-001 Android Google Services is declared and conditional for CI', () {
    final settings = File('android/settings.gradle.kts').readAsStringSync();
    final app = File('android/app/build.gradle.kts').readAsStringSync();
    expect(settings, contains('com.google.gms.google-services'));
    expect(app, contains('google-services.json'));
    expect(app, contains('apply(plugin = "com.google.gms.google-services")'));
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
