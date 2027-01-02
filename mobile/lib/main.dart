import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_config.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/routing/app_router.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';

void main() {
  runConfiguredApp(AppFlavor.dev);
}

typedef FirebaseInitializer = Future<void> Function();

Future<void> runConfiguredApp(AppFlavor flavor) async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    final config = AppConfig.fromEnvironment(flavor: flavor);
    await bootstrap(config);
  } on AppConfigurationException catch (error) {
    runApp(ConfigurationErrorScreen(message: error.message));
  }
}

Future<void> bootstrap(
  AppConfig config, {
  FirebaseInitializer? firebaseInitializer,
}) async {
  runApp(
    ProviderScope(
      overrides: [appConfigProvider.overrideWithValue(config)],
      child: const YogaApp(),
    ),
  );
  if (const bool.fromEnvironment('FLUTTER_TEST') &&
      firebaseInitializer == null) {
    return;
  }
  try {
    await (firebaseInitializer ?? _initializeFirebase)();
  } catch (_) {
    runApp(
      const ConfigurationErrorScreen(message: 'Firebase setup error.'),
    );
  }
}

Future<void> _initializeFirebase() async {
  await Firebase.initializeApp();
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

final class ConfigurationErrorScreen extends StatelessWidget {
  const ConfigurationErrorScreen({required this.message, super.key});

  final String message;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: AppStrings.appTitle,
    home: Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text('Configuration error\n$message'),
        ),
      ),
    ),
  );
}
