import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_config.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/routing/app_router.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';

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
  bool restoreSession = true,
}) async {
  runApp(const FirebaseLoadingScreen());
  try {
    await (firebaseInitializer ?? _initializeFirebase)();
  } catch (_) {
    runApp(const ConfigurationErrorScreen(message: 'Firebase setup error.'));
    return;
  }
  final container = ProviderContainer(
    overrides: [appConfigProvider.overrideWithValue(config)],
  );
  if (restoreSession) {
    await container.read(authControllerProvider.notifier).restoreSession();
  }
  runApp(
    UncontrolledProviderScope(container: container, child: const YogaApp()),
  );
}

Future<void> _initializeFirebase() async {
  await Firebase.initializeApp();
}

final class FirebaseLoadingScreen extends StatelessWidget {
  const FirebaseLoadingScreen({super.key});

  @override
  Widget build(BuildContext context) => const MaterialApp(
    home: Scaffold(body: Center(child: CircularProgressIndicator())),
  );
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
