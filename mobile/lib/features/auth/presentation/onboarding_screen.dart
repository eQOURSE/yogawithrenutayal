import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_text_field.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/primary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';

/// Registration & profile setup screen (`FR-002`, `FR-006`, `FR-131`).
class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _ageController = TextEditingController();

  static const _genderOptions = ['Female', 'Male', 'Other'];

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _ageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authControllerProvider);
    final controller = ref.read(authControllerProvider.notifier);

    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: SingleChildScrollView(
          child: ResponsiveBody(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: AppSpacing.md,
                  runSpacing: AppSpacing.xs,
                  children: [
                    Text(
                      AppStrings.onboardingStepLabel,
                      style: AppTypography.labelSm.copyWith(
                        color: AppColors.primary,
                      ),
                    ),
                    Text(
                      AppStrings.onboardingSectionLabel,
                      style: AppTypography.labelSm.copyWith(
                        color: AppColors.textMuted,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.sm),
                ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                  child: const LinearProgressIndicator(
                    value: 1,
                    minHeight: 4,
                    backgroundColor: AppColors.surfaceHighlight,
                    valueColor: AlwaysStoppedAnimation<Color>(
                      AppColors.primary,
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
                Text(
                  AppStrings.onboardingTitle,
                  style: AppTypography.headlineLg,
                ),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  AppStrings.onboardingSubtitle,
                  style: AppTypography.bodyMd,
                ),
                const SizedBox(height: AppSpacing.xxl),
                AppTextField(
                  label: AppStrings.fullNameLabel,
                  fieldKey: const Key('onboarding_name_input'),
                  controller: _nameController,
                  hintText: AppStrings.fullNameHint,
                  onChanged: (_) => controller.clearError(),
                ),
                const SizedBox(height: AppSpacing.lg),
                AppTextField(
                  label: AppStrings.emailLabel,
                  fieldKey: const Key('onboarding_email_input'),
                  controller: _emailController,
                  hintText: AppStrings.emailHint,
                  keyboardType: TextInputType.emailAddress,
                  onChanged: (_) => controller.clearError(),
                ),
                const SizedBox(height: AppSpacing.lg),
                AppTextField(
                  label: AppStrings.ageLabel,
                  fieldKey: const Key('onboarding_age_input'),
                  controller: _ageController,
                  hintText: AppStrings.ageHint,
                  keyboardType: TextInputType.number,
                  onChanged: (_) => controller.clearError(),
                ),
                const SizedBox(height: AppSpacing.lg),
                Text(AppStrings.genderLabel, style: AppTypography.labelMd),
                const SizedBox(height: AppSpacing.sm),
                Wrap(
                  spacing: AppSpacing.sm,
                  runSpacing: AppSpacing.sm,
                  children: _genderOptions.map((option) {
                    final selected = authState.gender == option;
                    return Semantics(
                      selected: selected,
                      child: OutlinedButton(
                        onPressed: () => controller.setGender(option),
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(0, AppSizes.touchMin),
                          backgroundColor: selected
                              ? AppColors.surfaceHighlight
                              : AppColors.surfaceAlt,
                          side: BorderSide(
                            color: selected
                                ? AppColors.primary
                                : AppColors.divider,
                          ),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(
                              AppRadius.button,
                            ),
                          ),
                        ),
                        child: Text(
                          option,
                          style: AppTypography.labelMd.copyWith(
                            color: selected
                                ? AppColors.textPrimary
                                : AppColors.textSecondary,
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
                const SizedBox(height: AppSpacing.lg),
                CheckboxListTile(
                  value: authState.acceptedPolicies,
                  onChanged: (val) =>
                      controller.togglePolicyConsent(val ?? false),
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  activeColor: AppColors.primary,
                  title: Text(
                    AppStrings.policyConsentLabel,
                    style: AppTypography.bodyMd.copyWith(
                      color: AppColors.textPrimary,
                    ),
                  ),
                ),
                if (authState.validationError != null) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Semantics(
                    liveRegion: true,
                    child: Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(AppSpacing.md),
                      decoration: BoxDecoration(
                        color: AppColors.errorSurface,
                        borderRadius: BorderRadius.circular(AppRadius.input),
                      ),
                      child: Text(
                        authState.validationError!,
                        style: AppTypography.bodyMd.copyWith(
                          color: AppColors.error,
                        ),
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: AppSpacing.xl),
                PrimaryButton(
                  label: AppStrings.saveAndContinue,
                  onPressed: () {
                    final success = controller.completeOnboarding(
                      fullName: _nameController.text,
                      email: _emailController.text,
                      age: _ageController.text,
                    );
                    if (success) {
                      context.go('/home');
                    }
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
