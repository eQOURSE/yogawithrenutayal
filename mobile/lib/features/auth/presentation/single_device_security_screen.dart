import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_header.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/primary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/status_badge.dart';

/// Single-device session management screen (`FR-003`, `FR-004`, `FR-015`).
class SingleDeviceSecurityScreen extends ConsumerWidget {
  const SingleDeviceSecurityScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authControllerProvider);
    final device = authState.activeDevice;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppHeader(
        toolbarHeight: AppHeader.heightFor(context),
        title: AppStrings.singleDeviceTitleBar,
        isBrandHeader: false,
        showBackButton: true,
      ),
      body: Column(
        children: [
          Expanded(
            child: SingleChildScrollView(
              child: ResponsiveBody(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(AppSpacing.lg),
                      decoration: BoxDecoration(
                        color: AppColors.surfaceHighlight,
                        borderRadius: BorderRadius.circular(AppRadius.card),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            width: AppSizes.touchMin,
                            height: AppSizes.touchMin,
                            decoration: const BoxDecoration(
                              color: AppColors.surface,
                              shape: BoxShape.circle,
                            ),
                            child: const Icon(
                              Icons.smartphone_outlined,
                              color: AppColors.primary,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.md),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Wrap(
                                  spacing: AppSpacing.sm,
                                  runSpacing: AppSpacing.xs,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    Text(
                                      device.deviceName,
                                      style: AppTypography.titleMd,
                                    ),
                                    const StatusBadge(
                                      label: AppStrings.activeNowBadge,
                                      tone: StatusBadgeTone.neutral,
                                    ),
                                  ],
                                ),
                                const SizedBox(height: AppSpacing.xs),
                                Text(
                                  '${device.platformLabel} • ${device.verifiedMethodLabel}',
                                  style: AppTypography.bodySm.copyWith(
                                    color: AppColors.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: AppSpacing.xxl),
                    Text(
                      AppStrings.accountProtectionTitle,
                      style: AppTypography.titleLg,
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Text(
                      AppStrings.accountProtectionBody,
                      style: AppTypography.bodyMd,
                    ),
                  ],
                ),
              ),
            ),
          ),
          Container(
            decoration: const BoxDecoration(
              color: AppColors.surface,
              border: Border(top: BorderSide(color: AppColors.divider)),
            ),
            padding: const EdgeInsets.all(AppSpacing.xl),
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  PrimaryButton(
                    label: AppStrings.keepDeviceActive,
                    isPill: true,
                    onPressed: () => Navigator.of(context).maybePop(),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  SizedBox(
                    width: double.infinity,
                    child: TextButton(
                      onPressed: () =>
                          ref.read(authControllerProvider.notifier).signOut(),
                      style: TextButton.styleFrom(
                        minimumSize: const Size(
                          AppSizes.touchMin,
                          AppSizes.touchMin,
                        ),
                        backgroundColor: AppColors.errorSurface,
                        foregroundColor: AppColors.error,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(AppRadius.pill),
                        ),
                      ),
                      child: Text(
                        AppStrings.signOutDevice,
                        style: AppTypography.labelLg.copyWith(
                          color: AppColors.error,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
