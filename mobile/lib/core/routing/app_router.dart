import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_state.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/account_recovery_screen.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/login_screen.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/onboarding_screen.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/offline_screen.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/single_device_security_screen.dart';
import 'package:yoga_with_renu_tayal/features/chat/domain/chat_models.dart';
import 'package:yoga_with_renu_tayal/features/chat/presentation/chat_controller.dart';
import 'package:yoga_with_renu_tayal/features/chat/presentation/chat_screen.dart';
import 'package:yoga_with_renu_tayal/features/home/presentation/home_screen.dart';
import 'package:yoga_with_renu_tayal/features/notifications/presentation/notifications_controller.dart';
import 'package:yoga_with_renu_tayal/features/notifications/presentation/notifications_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/help_policies_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/account_settings_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_controller.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_screen.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/subscription_screen.dart';
import 'package:yoga_with_renu_tayal/features/progress/presentation/history_screen.dart';
import 'package:yoga_with_renu_tayal/features/progress/presentation/progress_screen.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/video_models.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/video_library_screen.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/video_player_screen.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/videos_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_bottom_navigation.dart';

/// Account guard, four persistent tabs, and their full-screen destinations.
class AppRouter {
  AppRouter(this._ref);

  final Ref _ref;
  final _rootNavigator = GlobalKey<NavigatorState>();

  String? _redirect(BuildContext context, GoRouterState state) {
    final accountStatus = _ref.read(authControllerProvider).status;
    final requiredRoute = switch (accountStatus) {
      AuthStatus.initializing => '/firebase-loading',
      AuthStatus.unauthenticated => '/login',
      AuthStatus.offline => '/offline',
      AuthStatus.needsOnboarding => '/onboarding',
      AuthStatus.pendingDeletion => '/account-recovery',
      AuthStatus.sessionReplaced => '/device-security',
      AuthStatus.authenticated => null,
    };
    final current = state.matchedLocation;
    if (requiredRoute != null) {
      return current == requiredRoute ? null : requiredRoute;
    }
    return switch (current) {
      '/login' ||
      '/onboarding' ||
      '/account-recovery' ||
      '/firebase-loading' ||
      '/device-security' => '/home',
      '/offline' => '/home',
      _ => null,
    };
  }

  void _openChat(BuildContext context, ChatChannel channel) {
    _ref.read(chatControllerProvider.notifier).selectChannel(channel);
    context.pushNamed('chat');
  }

  late final router = GoRouter(
    navigatorKey: _rootNavigator,
    initialLocation: '/login',
    redirect: _redirect,
    routes: [
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) => Scaffold(
          body: navigationShell,
          bottomNavigationBar: AppBottomNavigation(
            currentIndex: navigationShell.currentIndex,
            onTap: (index) => navigationShell.goBranch(index),
          ),
        ),
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/home',
                builder: (context, state) => HomeScreen(
                  onWatchPremiere: () => context.pushNamed('premiere'),
                  onOpenLibrary: () => context.goNamed('videos'),
                  onOpenProgress: () => context.goNamed('progress'),
                  onOpenChat: () => context.pushNamed('chat'),
                  onOpenNotifications: () => context.pushNamed('notifications'),
                  onOpenSubscription: () => context.pushNamed('membership'),
                ),
                routes: [
                  GoRoute(
                    path: 'premiere',
                    name: 'premiere',
                    parentNavigatorKey: _rootNavigator,
                    // This only selects the prototype UI. No media is served here.
                    redirect: (context, state) =>
                        _ref
                            .read(profileControllerProvider)
                            .hasActiveSubscription
                        ? null
                        : state.namedLocation('membership'),
                    builder: (context, state) => VideoPlayerScreen(
                      mode: PlaybackMode.dailyPremiere,
                      onOpenChat: () =>
                          _openChat(context, ChatChannel.instructor),
                    ),
                  ),
                  GoRoute(
                    path: 'chat',
                    name: 'chat',
                    parentNavigatorKey: _rootNavigator,
                    builder: (context, state) => const ChatScreen(),
                  ),
                  GoRoute(
                    path: 'notifications',
                    name: 'notifications',
                    parentNavigatorKey: _rootNavigator,
                    builder: (context, state) => const NotificationsScreen(),
                  ),
                ],
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/videos',
                name: 'videos',
                builder: (context, state) => VideoLibraryScreen(
                  onOpenFreeVideo: (video) => context.pushNamed(
                    'free-video',
                    pathParameters: {'videoId': video.id},
                  ),
                ),
                routes: [
                  GoRoute(
                    path: ':videoId',
                    name: 'free-video',
                    parentNavigatorKey: _rootNavigator,
                    redirect: (context, state) {
                      final id = state.pathParameters['videoId'];
                      final videos = _ref
                          .read(videoLibraryControllerProvider)
                          .videos;
                      return videos.any((video) => video.id == id)
                          ? null
                          : '/videos';
                    },
                    builder: (context, state) {
                      final id = state.pathParameters['videoId'];
                      final video = _ref
                          .read(videoLibraryControllerProvider)
                          .videos
                          .firstWhere((video) => video.id == id);
                      return VideoPlayerScreen(
                        mode: PlaybackMode.freeLibrary,
                        video: video,
                        onOpenChat: () =>
                            _openChat(context, ChatChannel.instructor),
                      );
                    },
                  ),
                ],
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/progress',
                name: 'progress',
                builder: (context, state) => ProgressScreen(
                  onOpenHistory: () => context.pushNamed('history'),
                ),
                routes: [
                  GoRoute(
                    path: 'history',
                    name: 'history',
                    parentNavigatorKey: _rootNavigator,
                    builder: (context, state) => const HistoryScreen(),
                  ),
                ],
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/profile',
                builder: (context, state) => ProfileScreen(
                  onEditProfile: () => context.push('/profile/edit'),
                  onChangePhone: () => context.push('/profile/phone'),
                  onDeleteAccount: () => context.push('/profile/delete'),
                  onManagePlan: () => context.pushNamed('membership'),
                  onOpenDeviceSecurity: () =>
                      context.pushNamed('device-security'),
                  onOpenHelpPolicies: () => context.pushNamed('help'),
                ),
                routes: [
                  GoRoute(
                    path: 'edit',
                    parentNavigatorKey: _rootNavigator,
                    builder: (context, state) => const EditAccountScreen(),
                  ),
                  GoRoute(
                    path: 'phone',
                    parentNavigatorKey: _rootNavigator,
                    builder: (context, state) =>
                        const AccountOtpScreen(deletion: false),
                  ),
                  GoRoute(
                    path: 'delete',
                    parentNavigatorKey: _rootNavigator,
                    builder: (context, state) =>
                        const AccountOtpScreen(deletion: true),
                  ),
                  GoRoute(
                    path: 'membership',
                    name: 'membership',
                    parentNavigatorKey: _rootNavigator,
                    builder: (context, state) => SubscriptionScreen(
                      onRequestRefundHelp: () =>
                          _openChat(context, ChatChannel.support),
                    ),
                  ),
                  GoRoute(
                    path: 'device-security',
                    name: 'device-security',
                    parentNavigatorKey: _rootNavigator,
                    builder: (context, state) =>
                        const SingleDeviceSecurityScreen(),
                  ),
                  GoRoute(
                    path: 'help',
                    name: 'help',
                    parentNavigatorKey: _rootNavigator,
                    builder: (context, state) => const HelpPoliciesScreen(),
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
      GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
      GoRoute(
        path: '/onboarding',
        builder: (context, state) => const OnboardingScreen(),
      ),
      GoRoute(
        path: '/account-recovery',
        builder: (context, state) => const AccountRecoveryScreen(),
      ),
      GoRoute(
        path: '/firebase-loading',
        builder: (context, state) =>
            const Scaffold(body: Center(child: CircularProgressIndicator())),
      ),
      GoRoute(
        path: '/device-security',
        builder: (context, state) => const SingleDeviceSecurityScreen(),
      ),
      GoRoute(
        path: '/offline',
        builder: (context, state) => const OfflineScreen(),
      ),
    ],
  );
}

final appRouterProvider = Provider<AppRouter>((ref) {
  final appRouter = AppRouter(ref);
  final router = appRouter.router;
  ref.onDispose(router.dispose);
  ref.listen(authControllerProvider.select((auth) => auth.status), (
    previous,
    next,
  ) {
    if (previous == AuthStatus.authenticated &&
        next != AuthStatus.authenticated) {
      ref.invalidate(chatControllerProvider);
      ref.invalidate(notificationsControllerProvider);
      ref.invalidate(profileControllerProvider);
      ref.invalidate(videoLibraryControllerProvider);
      ref.invalidate(videoPlayerControllerProvider);
    }
    router.refresh();
  });
  return appRouter;
});
