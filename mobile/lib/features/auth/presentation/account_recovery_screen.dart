import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/primary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/secondary_button.dart';

/// 30-day pending-deletion account recovery flow (`FR-008`, `FR-009`, `FR-010`).
class AccountRecoveryScreen extends ConsumerWidget {
  const AccountRecoveryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authControllerProvider);
    final controller = ref.read(authControllerProvider.notifier);

    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: SingleChildScrollView(
          child: ResponsiveBody(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.all(AppSpacing.xl),
                  decoration: BoxDecoration(
                    color: AppColors.warningSurface,
                    borderRadius: BorderRadius.circular(AppRadius.card),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        AppStrings.accountRecoveryTitle,
                        style: AppTypography.headlineMd.copyWith(
                          color: AppColors.warning,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      Text(
                        '${AppStrings.accountRecoveryBody} (${authState.deletionDeadlineDaysRemaining} days remaining)',
                        style: AppTypography.bodyMd.copyWith(
                          color: AppColors.textPrimary,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: AppSpacing.xxl),
                PrimaryButton(
                  label: AppStrings.confirmRecoveryAction,
                  onPressed: () => ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text(AppStrings.recoveryVerificationUnavailable),
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.sm),
                SecondaryButton(
                  label: AppStrings.signOutDevice,
                  onPressed: controller.signOut,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
