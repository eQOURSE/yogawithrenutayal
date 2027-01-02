import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/login_screen.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_state.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/onboarding_screen.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/single_device_security_screen.dart';

void main() {
  Widget wrap(Widget child) {
    return ProviderScope(
      overrides: child is OnboardingScreen
          ? [authControllerProvider.overrideWith(_RegistrationAuthNotifier.new)]
          : const [],
      child: MaterialApp(theme: AppTheme.light(), home: child),
    );
  }

  group('Auth & Account Screens (FR-001 to FR-006, FR-015, FR-131)', () {
    testWidgets(
      'FR-001/FR-003 LoginScreen validates phone & OTP and shows single-device notice',
      (tester) async {
        await tester.pumpWidget(wrap(const LoginScreen()));

        expect(find.text('Yoga with Renu'), findsOneWidget);
        expect(find.text('Mobile number'), findsOneWidget);
        expect(find.text('6-digit OTP'), findsOneWidget);
        expect(find.text('Single-device protection'), findsOneWidget);
        expect(find.text('Verify & sign in'), findsOneWidget);

        // Invalid phone triggers inline error when verifying
        await tester.enterText(find.byKey(const Key('phone_input')), '123');
        await tester.tap(find.text('Verify & sign in'));
        await tester.pump();

        expect(
          find.text('Enter a valid 10-digit mobile number.'),
          findsOneWidget,
        );
      },
    );

    testWidgets(
      'FR-002/FR-131 OnboardingScreen enforces mandatory registration fields and policy consent',
      (tester) async {
        await tester.pumpWidget(wrap(const OnboardingScreen()));

        expect(find.text('Complete your profile'), findsOneWidget);
        expect(find.text('Full name'), findsOneWidget);
        expect(find.text('Email address'), findsOneWidget);
        expect(find.text('Date of birth'), findsOneWidget);
        expect(find.text('Gender'), findsOneWidget);
        expect(find.text('Terms'), findsOneWidget);

        // Out-of-scope batch booking should NOT appear
        expect(find.text('Preferred live batch'), findsNothing);

        // Submitting without accepting policy shows error
        await tester.ensureVisible(find.text('Save & continue'));
        await tester.tap(find.text('Save & continue'));
        await tester.pump();
        expect(
          find.text('Please accept each required policy to continue.'),
          findsOneWidget,
        );
      },
    );

    testWidgets(
      'FR-003/FR-004/FR-015 SingleDeviceSecurityScreen explains single active student session',
      (tester) async {
        await tester.pumpWidget(wrap(const SingleDeviceSecurityScreen()));

        expect(find.text('Single-device login'), findsOneWidget);
        expect(find.text('Active now'), findsOneWidget);
        expect(
          find.textContaining('one active device at a time'),
          findsOneWidget,
        );
        expect(find.text('Keep this device active'), findsOneWidget);
        expect(find.text('Sign out of this device'), findsOneWidget);
      },
    );
  });
}

final class _RegistrationAuthNotifier extends AuthController {
  @override
  AuthState build() => const AuthState(
    status: AuthStatus.needsOnboarding,
    requirements: RegistrationRequirements(
      policies: [PolicyRequirement(type: 'terms', version: 1, title: 'Terms')],
      parentalConsent: PolicyRequirement(
        type: 'parental_consent',
        version: 1,
        title: 'Parental consent',
      ),
      genders: ['female', 'male'],
      minimumAgeWithoutConsent: 18,
    ),
  );
}
