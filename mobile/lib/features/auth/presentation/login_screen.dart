import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_state.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_text_field.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/primary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';

/// Mobile & OTP Sign-In screen (`FR-001`, `FR-003`, `FR-004`).
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _phoneController = TextEditingController();
  final _otpController = TextEditingController();

  @override
  void dispose() {
    _phoneController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  Future<void> _verify() async {
    final auth = ref.read(authControllerProvider.notifier);
    final current = ref.read(authControllerProvider);
    if (!current.otpSent) {
      await auth.requestOtp(_phoneController.text);
    } else {
      await auth.verifyOtp(_otpController.text);
    }

    final status = ref.read(authControllerProvider).status;
    if (!mounted) return;
    if (status == AuthStatus.needsOnboarding) {
      context.go('/onboarding');
    } else if (status == AuthStatus.authenticated) {
      context.go('/home');
    } else if (status == AuthStatus.pendingDeletion) {
      context.go('/account-recovery');
    }
  }

  @override
  Widget build(BuildContext context) {
    final error = ref.watch(
      authControllerProvider.select((state) => state.validationError),
    );
    final authState = ref.watch(authControllerProvider);
    final isPhoneError = error == AppStrings.invalidMobileError;
    final auth = ref.read(authControllerProvider.notifier);

    return Scaffold(
      backgroundColor: AppColors.surfaceAlt,
      body: SafeArea(
        child: SingleChildScrollView(
          child: ResponsiveBody(
            child: AutofillGroup(
              onDisposeAction: AutofillContextAction.cancel,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Align(
                    alignment: Alignment.centerLeft,
                    child: Container(
                      width: AppSizes.touchMin,
                      height: AppSizes.touchMin,
                      decoration: BoxDecoration(
                        color: AppColors.surfaceHighlight,
                        borderRadius: BorderRadius.circular(AppRadius.card),
                      ),
                      child: const Icon(
                        Icons.self_improvement_outlined,
                        color: AppColors.primary,
                        size: AppSizes.icon,
                      ),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    AppStrings.brandHeader,
                    style: AppTypography.headlineLg.copyWith(
                      color: AppColors.primary,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    AppStrings.loginSubtitle,
                    style: AppTypography.bodyMd.copyWith(
                      color: AppColors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xxl),
                  AppTextField(
                    label: AppStrings.mobileNumberLabel,
                    fieldKey: const Key('phone_input'),
                    controller: _phoneController,
                    hintText: AppStrings.mobileNumberHint,
                    keyboardType: TextInputType.phone,
                    textInputAction: TextInputAction.next,
                    errorText: isPhoneError ? error : null,
                    onChanged: (_) => auth.clearError(),
                    prefix: const Padding(
                      padding: EdgeInsets.symmetric(horizontal: AppSpacing.md),
                      child: Center(
                        widthFactor: 1,
                        child: Text(
                          AppStrings.countryCodeIndia,
                          style: AppTypography.bodyLg,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  AppTextField(
                    label: AppStrings.otpLabel,
                    fieldKey: const Key('otp_input'),
                    controller: _otpController,
                    hintText: AppStrings.otpHint,
                    keyboardType: TextInputType.number,
                    textInputAction: TextInputAction.done,
                    autofillHints: const [AutofillHints.oneTimeCode],
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    maxLength: 6,
                    errorText: isPhoneError ? null : error,
                    onChanged: (_) => auth.clearError(),
                    onSubmitted: (_) => _verify(),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  PrimaryButton(
                    label: AppStrings.verifyAndSignIn,
                    onPressed: () => _verify(),
                    isLoading: authState.isLoading,
                  ),
                  if (authState.otpSent) ...[
                    const SizedBox(height: AppSpacing.sm),
                    Center(
                      child: TextButton(
                        onPressed: authState.resendSecondsRemaining == 0
                            ? () => auth.resendOtp()
                            : null,
                        child: Text(
                          authState.resendSecondsRemaining == 0
                              ? AppStrings.resendOtp
                              : '${AppStrings.resendOtp} (${authState.resendSecondsRemaining}s)',
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: AppSpacing.lg),
                  Container(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    decoration: BoxDecoration(
                      color: AppColors.surfaceHighlight,
                      borderRadius: BorderRadius.circular(AppRadius.card),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(
                          Icons.smartphone_outlined,
                          color: AppColors.primary,
                          size: AppSizes.icon,
                        ),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                AppStrings.singleDeviceTitle,
                                style: AppTypography.labelMd.copyWith(
                                  color: AppColors.textOnMint,
                                ),
                              ),
                              const SizedBox(height: AppSpacing.xs),
                              Text(
                                AppStrings.singleDeviceBody,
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
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
