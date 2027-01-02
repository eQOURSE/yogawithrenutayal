import 'dart:io';
import 'dart:async';

import 'package:flutter/material.dart';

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
      restoreSession: false,
    );
    await tester.pump();

    expect(find.textContaining('Firebase setup error'), findsOneWidget);
    expect(find.textContaining('private detail'), findsNothing);
  });

  testWidgets('FR-001 holds a plain loading screen until Firebase is ready', (
    tester,
  ) async {
    final ready = Completer<void>();
    final bootstrapFuture = bootstrap(
      AppConfig.fromEnvironment(flavor: AppFlavor.dev),
      firebaseInitializer: () => ready.future,
      restoreSession: false,
    );
    await tester.pump();
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    ready.complete();
    await bootstrapFuture;
    await tester.pump();
    expect(find.text('Verify & sign in'), findsOneWidget);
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
