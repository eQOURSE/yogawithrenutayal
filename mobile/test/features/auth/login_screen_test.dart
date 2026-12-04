import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/onboarding_screen.dart';
import 'package:yoga_with_renu_tayal/main.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_text_field.dart';

void main() {
  final phone = find.byKey(const Key('phone_input'));
  final otp = find.byKey(const Key('otp_input'));
  final verify = find.text('Verify & sign in');

  testWidgets('FR-001 uses the off-white surface behind the sign-in form', (
    tester,
  ) async {
    await tester.pumpWidget(const ProviderScope(child: YogaApp()));

    final scaffold = tester.widget<Scaffold>(find.byType(Scaffold).last);
    expect(scaffold.backgroundColor, AppColors.surfaceAlt);
  });

  testWidgets('FR-001 offers a full-size OTP input on a compact phone', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320, 640);
    tester.view.viewInsets = const FakeViewPadding(bottom: 240);
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

    await tester.pumpWidget(const ProviderScope(child: YogaApp()));
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(otp, findsOneWidget);
    await tester.ensureVisible(otp);
    await tester.pumpAndSettle();
    expect(tester.getSize(otp).width, greaterThanOrEqualTo(AppSizes.touchMin));
    expect(tester.getSize(otp).height, greaterThanOrEqualTo(AppSizes.touchMin));
    await tester.ensureVisible(verify);
    await tester.pumpAndSettle();
    expect(verify.hitTestable(), findsOneWidget);
  });

  testWidgets('FR-001 puts phone and incorrect-code errors by their fields', (
    tester,
  ) async {
    await tester.pumpWidget(const ProviderScope(child: YogaApp()));

    await tester.ensureVisible(verify);
    await tester.tap(verify);
    await tester.pumpAndSettle();
    final phoneField = find.ancestor(
      of: phone,
      matching: find.byType(AppTextField),
    );
    expect(
      find.descendant(
        of: phoneField,
        matching: find.text('Enter a valid 10-digit mobile number.'),
      ),
      findsOneWidget,
    );

    await tester.enterText(phone, '0000000001');
    await tester.enterText(otp, '000000');
    await tester.ensureVisible(verify);
    await tester.tap(verify);
    await tester.pumpAndSettle();

    final otpField = find.ancestor(
      of: otp,
      matching: find.byType(AppTextField),
    );
    expect(
      find.descendant(
        of: otpField,
        matching: find.text('That code is incorrect. Check it and try again.'),
      ),
      findsOneWidget,
    );
    expect(find.text('Enter a valid 10-digit mobile number.'), findsNothing);
  });

  testWidgets('FR-001 submits a pasted OTP from the keyboard', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: YogaApp()));

    expect(tester.getSemantics(phone).label, contains('Mobile number'));
    expect(tester.getSemantics(otp).label, contains('6-digit OTP'));
    expect(tester.widget<TextField>(otp).autofillHints, [
      AutofillHints.oneTimeCode,
    ]);
    await tester.enterText(phone, '0000000002');
    await tester.enterText(otp, '123 456');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();

    expect(find.byType(OnboardingScreen), findsOneWidget);
  });

  testWidgets('FR-001 does not offer resend without a delivery service', (
    tester,
  ) async {
    await tester.pumpWidget(const ProviderScope(child: YogaApp()));

    expect(find.textContaining('Resend'), findsNothing);
    expect(find.textContaining('Secured with Firebase'), findsNothing);
  });
}
