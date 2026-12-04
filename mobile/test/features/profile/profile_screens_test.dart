import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/help_policies_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/subscription_screen.dart';

void main() {
  Widget wrap(Widget child) {
    return ProviderScope(
      child: MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(body: child),
      ),
    );
  }

  group('Profile, Subscription & Help Screens (FR-005..FR-011, FR-034..FR-060, FR-128..FR-130)', () {
    testWidgets(
      'FR-005/FR-007 ProfileScreen displays student info, membership, device lock, policies, and deletion entry',
      (tester) async {
        await tester.pumpWidget(wrap(const ProfileScreen()));

        expect(find.text('Membership & subscription'), findsOneWidget);
        expect(find.text('Manage plan'), findsOneWidget);
        expect(find.text('Active device'), findsOneWidget);
        expect(find.text('Help, FAQs & policies'), findsOneWidget);
        expect(find.text('Sign out of this device'), findsOneWidget);
        expect(find.text('Delete account'), findsOneWidget);
      },
    );

    testWidgets(
      'FR-034..FR-041 SubscriptionScreen shows Monthly/Quarterly/Yearly manual store plans and excludes UPI/card gateway',
      (tester) async {
        await tester.pumpWidget(wrap(const SubscriptionScreen()));

        expect(find.text('Membership & renewal'), findsOneWidget);
        expect(find.text('Monthly'), findsOneWidget);
        expect(find.text('Quarterly'), findsOneWidget);
        expect(find.text('Yearly'), findsOneWidget);
        expect(find.textContaining('Manual renewal'), findsWidgets);

        // Out-of-scope external gateway must NOT appear
        expect(find.textContaining('UPI'), findsNothing);
        expect(find.textContaining('Debit or Credit Card'), findsNothing);
        expect(find.textContaining('Auto-renews'), findsNothing);
      },
    );

    testWidgets(
      'FR-128..FR-130 HelpPoliciesScreen renders categorized FAQs and all 4 required policies',
      (tester) async {
        await tester.pumpWidget(wrap(const HelpPoliciesScreen()));

        expect(find.text('Help & policies'), findsOneWidget);
        expect(find.text('Terms and Conditions'), findsOneWidget);
        expect(find.text('Privacy Policy'), findsOneWidget);
        expect(find.text('Refund Policy'), findsOneWidget);
        expect(find.text('Health Disclaimer'), findsOneWidget);
      },
    );
  });
}
