import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';

final class OfflineScreen extends ConsumerWidget {
  const OfflineScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    body: Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text(AppStrings.offlineError),
          const SizedBox(height: 16),
          ElevatedButton(
            onPressed: () =>
                ref.read(authControllerProvider.notifier).retryRestore(),
            child: const Text('Retry'),
          ),
        ],
      ),
    ),
  );
}
