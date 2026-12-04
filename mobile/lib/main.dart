import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/routing/app_router.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';

void main() {
  runApp(const ProviderScope(child: YogaApp()));
}

/// Root application widget. Wires Riverpod, go_router auth guard, and the shared
/// design theme. Route visibility is controlled by `AppRouter` based on
/// `AuthStatus` (`FR-001`–`FR-004`, `FR-015`).
class YogaApp extends ConsumerWidget {
  const YogaApp({super.key});

  static const _title = 'Yoga With Renu Tayal';

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(appRouterProvider).router;
    return MaterialApp.router(
      title: _title,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      routerConfig: router,
    );
  }
}
