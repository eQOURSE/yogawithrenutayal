import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/account_recovery_screen.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/onboarding_screen.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/single_device_security_screen.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_state.dart';
import 'package:yoga_with_renu_tayal/features/chat/presentation/chat_screen.dart';
import 'package:yoga_with_renu_tayal/features/home/presentation/home_screen.dart';
import 'package:yoga_with_renu_tayal/features/notifications/presentation/notifications_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/help_policies_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/subscription_screen.dart';
import 'package:yoga_with_renu_tayal/features/progress/presentation/history_screen.dart';
import 'package:yoga_with_renu_tayal/features/progress/presentation/progress_screen.dart';
import 'package:yoga_with_renu_tayal/features/videos/data/free_video_repository.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/video_models.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_detail_screen.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_playback.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/video_library_screen.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/video_player_screen.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_bottom_navigation.dart';

import 'videos/free_video_test_support.dart';

void main() {
  final screens = <String, Widget>{
    'FR-002 FR-131 Onboarding': const OnboardingScreen(),
    'FR-008 FR-009 Recovery': const AccountRecoveryScreen(),
    'FR-003 FR-004 Device security': const SingleDeviceSecurityScreen(),
    'FR-012 FR-065 Home': const _Tab(body: HomeScreen(), index: 0),
    'FR-026 FR-028 Free library': const _Tab(
      body: VideoLibraryScreen(),
      index: 1,
    ),
    'FR-019 FR-020 Premiere': const VideoPlayerScreen(
      mode: PlaybackMode.dailyPremiere,
    ),
    'FR-030 Free player': FreeVideoDetailScreen(
      videoId: testVideo.id,
      onUnavailable: () {},
    ),
    'FR-065 Progress': const _Tab(body: ProgressScreen(), index: 2),
    'FR-069 History': const HistoryScreen(),
    'FR-071 FR-074 Chat': const ChatScreen(),
    'FR-090 Notifications': const NotificationsScreen(),
    'FR-005 FR-046 Profile': const _Tab(body: ProfileScreen(), index: 3),
    'FR-034 FR-035 Subscription': const SubscriptionScreen(),
    'FR-128 FR-130 Help': const HelpPoliciesScreen(),
  };

  for (final MapEntry(key: label, value: screen) in screens.entries) {
    testWidgets('$label renders at 320 dp and 200% text on off-white', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(320, 640);
      final keyboardOpen = screen is OnboardingScreen || screen is ChatScreen;
      tester.view.padding = FakeViewPadding(
        top: 24,
        bottom: keyboardOpen ? 0 : 24,
      );
      if (keyboardOpen) {
        tester.view.viewInsets = const FakeViewPadding(bottom: 240);
      }
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            if (screen is OnboardingScreen)
              authControllerProvider.overrideWith(
                _RegistrationAuthNotifier.new,
              ),
            if (screen is FreeVideoDetailScreen ||
                (screen is _Tab && screen.body is VideoLibraryScreen))
              freeVideoRepositoryProvider.overrideWithValue(FakeFreeVideos()),
            if (screen is FreeVideoDetailScreen)
              freeVideoPlayerBuilderProvider.overrideWithValue(
                (_, _) => const SizedBox(),
              ),
          ],
          child: MaterialApp(theme: AppTheme.light(), home: screen),
        ),
      );
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
      final scaffold = tester.widget<Scaffold>(find.byType(Scaffold).last);
      final theme = Theme.of(tester.element(find.byType(Scaffold).last));
      expect(
        scaffold.backgroundColor ?? theme.scaffoldBackgroundColor,
        AppColors.surfaceAlt,
      );
      if (screen is OnboardingScreen) {
        final submit = find.text('Save & continue');
        await tester.ensureVisible(submit);
        await tester.pumpAndSettle();
        expect(submit.hitTestable(), findsOneWidget);
      }
      if (screen is ChatScreen) {
        expect(
          find.byKey(const Key('chat_composer_input')).hitTestable(),
          findsOneWidget,
        );
      }
      if (screen is _Tab) {
        final navigation = find.byType(AppBottomNavigation);
        final home = find.descendant(
          of: navigation,
          matching: find.text('Home'),
        );
        final profile = find.descendant(
          of: navigation,
          matching: find.text('Profile'),
        );
        expect(
          tester.getTopLeft(profile).dy,
          greaterThan(tester.getTopLeft(home).dy),
        );
      }
    });
  }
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

class _Tab extends StatelessWidget {
  const _Tab({required this.body, required this.index});

  final Widget body;
  final int index;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: body,
      bottomNavigationBar: AppBottomNavigation(
        currentIndex: index,
        onTap: (_) {},
      ),
    );
  }
}
