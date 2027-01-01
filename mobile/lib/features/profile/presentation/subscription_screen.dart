import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_header.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_text_field.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/primary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/secondary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/status_badge.dart';

/// Native store subscription & manual renewal screen (`FR-034`–`FR-060`).
class SubscriptionScreen extends ConsumerWidget {
  const SubscriptionScreen({super.key, this.onRequestRefundHelp});

  final VoidCallback? onRequestRefundHelp;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(profileControllerProvider);
    final controller = ref.read(profileControllerProvider.notifier);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppHeader(
        toolbarHeight: AppHeader.heightFor(context),
        title: AppStrings.subscriptionTitle,
        isBrandHeader: false,
        showBackButton: true,
      ),
      body: Column(
        children: [
          Expanded(
            child: SingleChildScrollView(
              child: ResponsiveBody(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      AppStrings.choosePlanHeading,
                      style: AppTypography.titleLg,
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      AppStrings.storeBillingNote,
                      style: AppTypography.bodyMd,
                    ),
                    const SizedBox(height: AppSpacing.md),
                    ...profile.plans.map((plan) {
                      final selected = profile.selectedPlanId == plan.id;
                      return Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                        child: Material(
                          color: selected
                              ? AppColors.surfaceHighlight
                              : AppColors.surface,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(AppRadius.card),
                            side: BorderSide(
                              color: selected
                                  ? AppColors.primary
                                  : AppColors.divider,
                              width: selected ? 1.5 : 1,
                            ),
                          ),
                          child: Semantics(
                            selected: selected,
                            child: InkWell(
                              borderRadius: BorderRadius.circular(
                                AppRadius.card,
                              ),
                              onTap: () => controller.selectPlan(plan.id),
                              child: Padding(
                                padding: const EdgeInsets.all(AppSpacing.lg),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Wrap(
                                      spacing: AppSpacing.sm,
                                      runSpacing: AppSpacing.xs,
                                      crossAxisAlignment:
                                          WrapCrossAlignment.center,
                                      children: [
                                        Text(
                                          plan.name,
                                          style: AppTypography.titleMd,
                                        ),
                                        if (plan.isCurrent)
                                          const StatusBadge(
                                            label: 'Current',
                                            tone: StatusBadgeTone.peach,
                                          ),
                                        if (selected)
                                          const StatusBadge(
                                            label: 'Selected',
                                            tone: StatusBadgeTone.neutral,
                                            icon: Icons.check,
                                          ),
                                      ],
                                    ),
                                    const SizedBox(height: AppSpacing.xs),
                                    Text(
                                      plan.durationLabel,
                                      style: AppTypography.bodySm.copyWith(
                                        color: AppColors.textSecondary,
                                      ),
                                    ),
                                    const SizedBox(height: AppSpacing.xs),
                                    Text(
                                      plan.description,
                                      style: AppTypography.bodySm.copyWith(
                                        color: AppColors.textSecondary,
                                      ),
                                    ),
                                    const SizedBox(height: AppSpacing.sm),
                                    Text(
                                      plan.storePriceLabel,
                                      style: AppTypography.labelMd.copyWith(
                                        color: selected
                                            ? AppColors.textOnMint
                                            : AppColors.primary,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                      );
                    }),
                    const SizedBox(height: AppSpacing.lg),
                    AppTextField(
                      label: AppStrings.offerCodeLabel,
                      hintText: 'Optional code (validated by store)',
                      onChanged: controller.updateOfferCode,
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    SecondaryButton(
                      label: AppStrings.requestRefundAction,
                      icon: Icons.support_agent_outlined,
                      onPressed: onRequestRefundHelp ?? () {},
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
              child: PrimaryButton(
                label: AppStrings.proceedToStoreCheckout,
                icon: Icons.lock_outline,
                isPill: true,
                onPressed: () => ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text(AppStrings.checkoutUnavailable)),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
