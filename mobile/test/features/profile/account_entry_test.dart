import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/data/account_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/domain/account_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/account_settings_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_screen.dart';

void main() {
  testWidgets(
    'FR-007 cancel deletion makes no verification or backend request',
    (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            accountRepositoryProvider.overrideWith(
              (ref) => throw StateError('Unexpected request'),
            ),
          ],
          child: MaterialApp(
            home: Builder(
              builder: (context) => TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => const AccountOtpScreen(deletion: true),
                  ),
                ),
                child: const Text('Open deletion'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open deletion'));
      await tester.pumpAndSettle();
      expect(find.textContaining('30 days'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(find.text('Open deletion'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('FR-005 profile loading and offline retry', (tester) async {
    final account = _ProfileRepository();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [accountRepositoryProvider.overrideWithValue(account)],
        child: const MaterialApp(home: EditAccountScreen()),
      ),
    );
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    account.pending.completeError(
      const AccountFailure(AccountFailureKind.offline),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('offline'), findsOneWidget);
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(TextField, 'Test Student'), findsOneWidget);
    final save = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Save changes'),
    );
    expect(save.onPressed, isNull);
  });

  testWidgets('FR-005 profile exposes editing and phone change', (
    tester,
  ) async {
    await tester.pumpWidget(
      const ProviderScope(
        child: MaterialApp(home: Scaffold(body: ProfileScreen())),
      ),
    );
    expect(find.text('Edit profile'), findsOneWidget);
    expect(find.text('Change phone number'), findsOneWidget);
  });
}

class _ProfileRepository implements AccountRepository {
  final pending = Completer<StudentProfile>();
  int loads = 0;

  @override
  Future<StudentProfile> profile() async {
    if (loads++ == 0) return pending.future;
    return StudentProfile(
      id: 'test',
      phoneNumber: '+910000000001',
      fullName: 'Test Student',
      email: 'student@example.test',
      dateOfBirth: '1990-01-01',
      gender: 'female',
      status: 'active',
      createdAt: DateTime.utc(2027),
    );
  }

  @override
  Future<RegistrationRequirements> requirements() async =>
      const RegistrationRequirements(
        policies: [],
        parentalConsent: PolicyRequirement(
          type: 'parental_consent',
          version: 1,
          title: 'Parental consent',
        ),
        genders: ['female', 'male', 'other'],
        minimumAgeWithoutConsent: 18,
      );

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
