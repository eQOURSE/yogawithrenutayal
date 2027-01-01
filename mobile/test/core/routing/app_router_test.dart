import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/routing/app_router.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_state.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/features/chat/presentation/chat_controller.dart';
import 'package:yoga_with_renu_tayal/features/chat/presentation/chat_screen.dart';
import 'package:yoga_with_renu_tayal/features/notifications/presentation/notifications_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/domain/profile_models.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/help_policies_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_controller.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/subscription_screen.dart';
import 'package:yoga_with_renu_tayal/features/progress/presentation/history_screen.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/video_player_screen.dart';
import 'package:yoga_with_renu_tayal/main.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_bottom_navigation.dart';

void main() {
  Future<ProviderContainer> openAsStudent(
    WidgetTester tester, {
    bool expired = false,
  }) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authControllerProvider.overrideWith(
            AuthenticatedTestAuthNotifier.new,
          ),
          if (expired)
            profileControllerProvider.overrideWith(_ExpiredProfile.new),
        ],
        child: const YogaApp(),
      ),
    );
    await tester.pumpAndSettle();
    return ProviderScope.containerOf(tester.element(find.byType(YogaApp)));
  }

  Future<void> tap(WidgetTester tester, Finder target) async {
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  Finder tab(String label) => find.descendant(
    of: find.byType(AppBottomNavigation),
    matching: find.text(label),
  );

  testWidgets('FR-001 FR-002 FR-131 opens Home after local onboarding', (
    tester,
  ) async {
    await tester.pumpWidget(const ProviderScope(child: YogaApp()));
    await tester.enterText(find.byKey(const Key('phone_input')), '0000000010');
    await tester.enterText(find.byKey(const Key('otp_input')), kMockOtp);
    await tap(tester, find.text('Verify & sign in'));
    await tester.enterText(
      find.byKey(const Key('onboarding_name_input')),
      'Test Student',
    );
    await tester.enterText(
      find.byKey(const Key('onboarding_email_input')),
      'test@example.invalid',
    );
    await tester.enterText(find.byKey(const Key('onboarding_age_input')), '25');
    await tap(tester, find.text('Female'));
    await tap(tester, find.byType(CheckboxListTile));
    await tap(tester, find.text('Save & continue'));

    expect(find.text('Namaste, Test'), findsOneWidget);
    expect(tab('Home'), findsOneWidget);
  });

  testWidgets(
    'FR-012 FR-026 FR-030 opens the premiere preview and the selected free video',
    (tester) async {
      await openAsStudent(tester);
      await tap(tester, find.text('Watch today'));
      expect(find.byType(VideoPlayerScreen), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tap(tester, find.text('Library'));
      expect(find.text('Free video library'), findsOneWidget);

      final selectedVideo = find.text('Nadi Shodhana Breathwork');
      final player = find.byType(VideoPlayerScreen);
      final speed = find.byKey(const Key('playback_speed_button'));
      final seek = find.byKey(const Key('free_seek_slider'));
      await tap(tester, selectedVideo);
      expect(
        find.descendant(of: player, matching: selectedVideo),
        findsOneWidget,
      );
      expect(tester.widget<Slider>(seek).value, 0);
      expect(tester.widget<Slider>(seek).max, 900);
      await tap(tester, speed);
      expect(find.text('1.25x'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tap(tester, selectedVideo);
      expect(find.text('1.0x'), findsOneWidget);
    },
  );

  testWidgets(
    'FR-069 FR-071 FR-090 Home opens progress, chat, and notifications',
    (tester) async {
      await openAsStudent(tester);
      await tap(tester, find.byIcon(Icons.notifications_outlined));
      expect(find.byType(NotificationsScreen), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tap(tester, find.text('Chat'));
      expect(find.byType(ChatScreen), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tap(tester, find.text('Analytics'));
      await tap(tester, find.text('12-month history'));
      expect(find.byType(HistoryScreen), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Monthly analytics'), findsOneWidget);
    },
  );

  testWidgets(
    'FR-003 FR-054 FR-128 Profile opens membership, support, help, and security',
    (tester) async {
      final container = await openAsStudent(tester);
      await tap(tester, tab('Profile'));
      await tap(tester, find.text('Manage plan'));
      expect(find.byType(SubscriptionScreen), findsOneWidget);
      await tap(tester, find.text('Request refund / billing help'));
      expect(find.text('Support Team'), findsOneWidget);
      final chat = container.read(chatControllerProvider.notifier);
      chat.sendMessage('Test-only billing question');
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.byType(SubscriptionScreen), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tap(tester, find.text('Help, FAQs & policies'));
      expect(find.byType(HelpPoliciesScreen), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tap(tester, find.text('Active device'));
      expect(find.text('Single-device login'), findsOneWidget);
      await tap(tester, find.text('Sign out of this device'));
      expect(find.text('Verify & sign in'), findsOneWidget);
      expect(
        container
            .read(chatControllerProvider)
            .messages
            .any((message) => message.body == 'Test-only billing question'),
        isFalse,
      );
    },
  );

  testWidgets(
    'FR-026 FR-046 an expired student can browse free videos and goes to membership for the premiere',
    (tester) async {
      final container = await openAsStudent(tester, expired: true);
      await tap(tester, find.text('Renew to watch'));
      expect(find.byType(SubscriptionScreen), findsOneWidget);
      await tap(tester, find.text('Continue to store checkout'));
      expect(
        find.text('Store checkout is currently unavailable.'),
        findsOneWidget,
      );

      final router = container.read(appRouterProvider).router;
      router.go('/home/premiere');
      await tester.pumpAndSettle();
      expect(find.byType(SubscriptionScreen), findsOneWidget);
      router.go('/videos/unknown-video');
      await tester.pumpAndSettle();
      expect(find.text('Free video library'), findsOneWidget);
      await tap(tester, find.text('Morning Sun Salutations'));
      expect(find.byType(VideoPlayerScreen), findsOneWidget);
    },
  );

  testWidgets(
    'FR-007 FR-008 FR-009 protects deep links and reacts to pending deletion',
    (tester) async {
      final container = await openAsStudent(tester);
      final router = container.read(appRouterProvider).router;
      final auth = container.read(authControllerProvider.notifier);
      await tap(tester, tab('Profile'));
      await tap(tester, find.text('Delete account'));
      expect(
        container.read(authControllerProvider).status,
        AuthStatus.authenticated,
      );
      router.go('/profile/membership');
      await tester.pumpAndSettle();
      expect(find.byType(SubscriptionScreen), findsOneWidget);

      auth.requestDeletion();
      await tester.pumpAndSettle();
      expect(find.text('Account recovery'), findsOneWidget);
      router.go('/home/chat');
      await tester.pumpAndSettle();
      expect(find.text('Account recovery'), findsOneWidget);
      await tap(tester, find.text('Confirm account recovery'));
      expect(
        container.read(authControllerProvider).status,
        AuthStatus.pendingDeletion,
      );
      await tap(tester, find.text('Sign out of this device'));
      router.go('/videos/free-3');
      await tester.pumpAndSettle();
      expect(find.text('Verify & sign in'), findsOneWidget);
    },
  );

  group('AppRouter & Auth Guard (FR-001..FR-009)', () {
    testWidgets('redirects unauthenticated users to LoginScreen', (
      tester,
    ) async {
      await tester.pumpWidget(const ProviderScope(child: YogaApp()));
      await tester.pumpAndSettle();

      expect(find.text('Verify & sign in'), findsOneWidget);
    });

    testWidgets(
      'authenticated student lands on HomeScreen with 4 bottom nav tabs',
      (tester) async {
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authControllerProvider.overrideWith(
                AuthenticatedTestAuthNotifier.new,
              ),
            ],
            child: const YogaApp(),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('Morning Vinyasa Flow'), findsOneWidget);
        expect(find.text('Home'), findsOneWidget);
        expect(find.text('Videos'), findsOneWidget);
        expect(
          find.widgetWithText(AppBottomNavigation, 'Progress'),
          findsOneWidget,
        );
        expect(find.text('Profile'), findsOneWidget);

        await tester.tap(find.text('Videos'));
        await tester.pumpAndSettle();
        expect(find.text('Free video library'), findsOneWidget);
      },
    );
  });
}

class _ExpiredProfile extends ProfileController {
  @override
  ProfileState build() =>
      super.build().copyWith(subscriptionStatus: SubscriptionStatus.expired);
}
