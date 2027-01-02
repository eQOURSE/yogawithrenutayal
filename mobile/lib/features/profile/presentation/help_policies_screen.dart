import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_header.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/status_badge.dart';

/// Categorized FAQs and required legal/health policies (`FR-128`–`FR-130`).
class HelpPoliciesScreen extends ConsumerWidget {
  const HelpPoliciesScreen({super.key});

  static const _policyTitles = [
    'Terms and Conditions',
    'Privacy Policy',
    'Refund Policy',
    'Health Disclaimer',
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(profileControllerProvider);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppHeader(
        toolbarHeight: AppHeader.heightFor(context),
        title: AppStrings.helpPoliciesTitle,
        isBrandHeader: false,
        showBackButton: true,
      ),
      body: SingleChildScrollView(
        child: ResponsiveBody(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Frequently asked questions', style: AppTypography.titleLg),
              const SizedBox(height: AppSpacing.md),
              ...profile.faqs.map(
                (faq) => Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                  child: Container(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: BorderRadius.circular(AppRadius.card),
                      border: Border.all(color: AppColors.divider),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        StatusBadge(label: faq.category),
                        const SizedBox(height: AppSpacing.xs),
                        Text(faq.question, style: AppTypography.titleMd),
                        const SizedBox(height: AppSpacing.xs),
                        Text(faq.answer, style: AppTypography.bodyMd),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.xxl),
              Text('Policies', style: AppTypography.titleLg),
              const SizedBox(height: AppSpacing.md),
              Container(
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  border: Border.all(color: AppColors.divider),
                ),
                child: Column(
                  children: List.generate(_policyTitles.length, (index) {
                    final title = _policyTitles[index];
                    return Column(
                      children: [
                        ListTile(
                          leading: const Icon(
                            Icons.description_outlined,
                            color: AppColors.primary,
                          ),
                          title: Text(title, style: AppTypography.titleMd),
                        ),
                        if (index < _policyTitles.length - 1)
                          const Divider(height: 1, color: AppColors.divider),
                      ],
                    );
                  }),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
