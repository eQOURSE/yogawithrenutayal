import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/primary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/status_badge.dart';

/// Profile, Membership summary, Device lock, Help & Deletion entry (`FR-005`–`FR-011`, `FR-046`).
class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({
    super.key,
    this.onManagePlan,
    this.onOpenDeviceSecurity,
    this.onOpenHelpPolicies,
    this.onEditProfile,
    this.onChangePhone,
    this.onDeleteAccount,
  });

  final VoidCallback? onManagePlan;
  final VoidCallback? onOpenDeviceSecurity;
  final VoidCallback? onOpenHelpPolicies;
  final VoidCallback? onEditProfile;
  final VoidCallback? onChangePhone;
  final VoidCallback? onDeleteAccount;

  String _initials(String name) {
    final parts = name
        .trim()
        .split(RegExp(r'\s+'))
        .where((p) => p.isNotEmpty)
        .toList();
    if (parts.isEmpty) return 'YR';
    if (parts.length == 1) return parts.first.substring(0, 1).toUpperCase();
    return '${parts.first[0]}${parts.last[0]}'.toUpperCase();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    final profile = ref.watch(profileControllerProvider);
    final displayName = auth.fullName.isNotEmpty ? auth.fullName : 'Student';
    final displayPhone = auth.phoneNumber.isNotEmpty
        ? auth.phoneNumber
        : 'Not verified';

    return SafeArea(
      child: SingleChildScrollView(
        child: ResponsiveBody(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  CircleAvatar(
                    radius: 24,
                    backgroundColor: AppColors.surfaceHighlight,
                    child: Text(
                      _initials(displayName),
                      style: AppTypography.titleLg.copyWith(
                        color: AppColors.textPrimary,
                      ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(displayName, style: AppTypography.titleLg),
                        const SizedBox(height: 2),
                        Text(displayPhone, style: AppTypography.bodySm),
                      ],
                    ),
                  ),
                ],
              ),
              Wrap(
                children: [
                  TextButton(
                    onPressed: onEditProfile,
                    child: const Text(AppStrings.accountEditProfile),
                  ),
                  TextButton(
                    onPressed: onChangePhone,
                    child: const Text(AppStrings.accountChangePhone),
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.xxl),
              Text(AppStrings.membershipSection, style: AppTypography.titleLg),
              const SizedBox(height: AppSpacing.md),
              Container(
                padding: const EdgeInsets.all(AppSpacing.lg),
                decoration: BoxDecoration(
                  color: AppColors.surfaceHighlight,
                  borderRadius: BorderRadius.circular(AppRadius.card),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: AppSpacing.md,
                      runSpacing: AppSpacing.xs,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          '${profile.currentPlanName} Plan',
                          style: AppTypography.titleMd,
                        ),
                        StatusBadge(
                          label: profile.hasActiveSubscription
                              ? 'Active'
                              : 'Expired',
                          tone: profile.hasActiveSubscription
                              ? StatusBadgeTone.neutral
                              : StatusBadgeTone.peach,
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      '${profile.expiryLabel} • Manual renewal',
                      style: AppTypography.bodyMd.copyWith(
                        color: AppColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    PrimaryButton(
                      label: AppStrings.managePlan,
                      onPressed: onManagePlan ?? () {},
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.xxl),
              Text(AppStrings.preferencesSection, style: AppTypography.titleLg),
              const SizedBox(height: AppSpacing.md),
              Container(
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  border: Border.all(color: AppColors.divider),
                ),
                child: Column(
                  children: [
                    _SettingsRow(
                      icon: Icons.notifications_active_outlined,
                      title: AppStrings.remindersRow,
                      subtitle: AppStrings.remindersSubtitle,
                      trailing: const StatusBadge(label: 'Device'),
                    ),
                    const Divider(height: 1, color: AppColors.divider),
                    _SettingsRow(
                      icon: Icons.smartphone_outlined,
                      title: AppStrings.activeDeviceRow,
                      subtitle:
                          '${auth.activeDevice.deviceName} • Single-device lock',
                      trailing: const Icon(
                        Icons.chevron_right,
                        color: AppColors.textMuted,
                      ),
                      onTap: onOpenDeviceSecurity,
                    ),
                    const Divider(height: 1, color: AppColors.divider),
                    _SettingsRow(
                      icon: Icons.help_outline,
                      title: AppStrings.helpPoliciesRow,
                      subtitle:
                          'FAQs, Terms, Privacy, Refund & Health Disclaimer',
                      trailing: const Icon(
                        Icons.chevron_right,
                        color: AppColors.textMuted,
                      ),
                      onTap: onOpenHelpPolicies,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.xxl),
              SizedBox(
                width: double.infinity,
                child: TextButton.icon(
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
                      borderRadius: BorderRadius.circular(AppRadius.button),
                    ),
                  ),
                  icon: const Icon(Icons.logout_outlined),
                  label: Text(
                    AppStrings.signOutDevice,
                    style: AppTypography.labelLg.copyWith(
                      color: AppColors.error,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
              Center(
                child: TextButton(
                  onPressed: onDeleteAccount,
                  style: TextButton.styleFrom(
                    minimumSize: const Size(
                      AppSizes.touchMin,
                      AppSizes.touchMin,
                    ),
                  ),
                  child: Text(
                    AppStrings.deleteAccountAction,
                    style: AppTypography.labelMd.copyWith(
                      color: AppColors.error,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SettingsRow extends StatelessWidget {
  const _SettingsRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.trailing,
    this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final Widget trailing;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: Row(
          children: [
            Icon(icon, color: AppColors.primary, size: 22),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: AppTypography.titleMd),
                  const SizedBox(height: 2),
                  Text(subtitle, style: AppTypography.bodySm),
                ],
              ),
            ),
            trailing,
          ],
        ),
      ),
    );
  }
}
