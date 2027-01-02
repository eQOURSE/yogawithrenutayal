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

/// Registration form driven by the backend's current requirements
/// (`FR-002`, `FR-006`, `FR-131`).
class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _dobController = TextEditingController();
  final _acceptedPolicies = <String>{};
  bool _parentalConsent = false;
  String _gender = '';

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _dobController.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final selected = await showDatePicker(
      context: context,
      firstDate: DateTime(1900),
      lastDate: DateTime.now(),
      initialDate: DateTime.now().subtract(const Duration(days: 365 * 18)),
    );
    if (selected != null) {
      _dobController.text =
          '${selected.year.toString().padLeft(4, '0')}-${selected.month.toString().padLeft(2, '0')}-${selected.day.toString().padLeft(2, '0')}';
      setState(() {});
    }
  }

  Future<void> _submit() async {
    await ref
        .read(authControllerProvider.notifier)
        .register(
          fullName: _nameController.text,
          email: _emailController.text,
          dateOfBirth: _dobController.text,
          gender: _gender,
          acceptedPolicyTypes: _acceptedPolicies,
          parentalConsent: _parentalConsent,
        );
    if (!mounted) return;
    if (ref.read(authControllerProvider).isAuthenticated) context.go('/home');
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authControllerProvider);
    final controller = ref.read(authControllerProvider.notifier);
    final requirements = authState.requirements;
    if (requirements == null) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: SingleChildScrollView(
          child: ResponsiveBody(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  AppStrings.onboardingStepLabel,
                  style: AppTypography.labelSm,
                ),
                const SizedBox(height: AppSpacing.sm),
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
                  errorText: authState.fieldErrors['fullName'],
                  onChanged: (_) => controller.clearError(),
                ),
                const SizedBox(height: AppSpacing.lg),
                AppTextField(
                  label: AppStrings.emailLabel,
                  fieldKey: const Key('onboarding_email_input'),
                  controller: _emailController,
                  hintText: AppStrings.emailHint,
                  keyboardType: TextInputType.emailAddress,
                  errorText: authState.fieldErrors['email'],
                  onChanged: (_) => controller.clearError(),
                ),
                const SizedBox(height: AppSpacing.lg),
                AppTextField(
                  label: AppStrings.dobLabel,
                  fieldKey: const Key('onboarding_dob_input'),
                  controller: _dobController,
                  hintText: AppStrings.dobHint,
                  readOnly: true,
                  onTap: _pickDate,
                  errorText: authState.fieldErrors['dateOfBirth'],
                ),
                const SizedBox(height: AppSpacing.lg),
                Text(AppStrings.genderLabel, style: AppTypography.labelMd),
                const SizedBox(height: AppSpacing.sm),
                Wrap(
                  spacing: AppSpacing.sm,
                  children: requirements.genders.map((option) {
                    final selected = _gender == option;
                    return OutlinedButton(
                      onPressed: () => setState(() => _gender = option),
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
                          borderRadius: BorderRadius.circular(AppRadius.button),
                        ),
                      ),
                      child: Text(option),
                    );
                  }).toList(),
                ),
                const SizedBox(height: AppSpacing.lg),
                for (final policy in requirements.policies)
                  Row(
                    children: [
                      Expanded(
                        child: CheckboxListTile(
                          value: _acceptedPolicies.contains(policy.type),
                          onChanged: (value) => setState(() {
                            if (value == true) {
                              _acceptedPolicies.add(policy.type);
                            } else {
                              _acceptedPolicies.remove(policy.type);
                            }
                          }),
                          contentPadding: EdgeInsets.zero,
                          controlAffinity: ListTileControlAffinity.leading,
                          title: Text(policy.title),
                        ),
                      ),
                      TextButton(
                        onPressed: () async {
                          final text = await controller.loadPolicyText(
                            policy.type,
                          );
                          if (!mounted || text == null) return;
                          if (!mounted) return;
                          await showDialog<void>(
                            context: this.context,
                            builder: (context) => AlertDialog(
                              title: Text(policy.title),
                              content: SingleChildScrollView(child: Text(text)),
                              actions: [
                                TextButton(
                                  onPressed: () => Navigator.pop(context),
                                  child: const Text('Close'),
                                ),
                              ],
                            ),
                          );
                        },
                        child: const Text('Open'),
                      ),
                    ],
                  ),
                CheckboxListTile(
                  value: _parentalConsent,
                  onChanged: (value) =>
                      setState(() => _parentalConsent = value ?? false),
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  title: Text(requirements.parentalConsent.title),
                ),
                if (authState.validationError != null)
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      vertical: AppSpacing.sm,
                    ),
                    child: Text(
                      authState.validationError!,
                      style: AppTypography.bodyMd.copyWith(
                        color: AppColors.error,
                      ),
                    ),
                  ),
                const SizedBox(height: AppSpacing.xl),
                PrimaryButton(
                  label: AppStrings.saveAndContinue,
                  onPressed: _submit,
                  isLoading: authState.isLoading,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
