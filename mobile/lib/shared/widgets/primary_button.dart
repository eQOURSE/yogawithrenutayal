import 'package:flutter/material.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';

/// Primary CTA using the Stitch teal gradient when enabled and accessible
/// disabled styling when unavailable.
class PrimaryButton extends StatelessWidget {
  const PrimaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.isLoading = false,
    this.isPill = false,
    this.expand = true,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool isLoading;
  final bool isPill;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null && !isLoading;
    final borderRadius = BorderRadius.circular(
      isPill ? AppRadius.pill : AppRadius.button,
    );

    return Semantics(
      button: true,
      enabled: enabled,
      label: isLoading ? '$label, ${AppStrings.loadingStatus}' : label,
      child: AnimatedContainer(
        duration: AppMotion.press,
        curve: AppMotion.easeOut,
        width: expand ? double.infinity : null,
        constraints: const BoxConstraints(minHeight: AppSizes.touchMin),
        decoration: BoxDecoration(
          borderRadius: borderRadius,
          gradient: enabled ? AppColors.primaryButtonGradient : null,
          color: enabled ? null : AppColors.disabledBackground,
        ),
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            borderRadius: borderRadius,
            onTap: enabled ? onPressed : null,
            child: Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.xl,
                vertical: AppSpacing.md,
              ),
              child: Center(
                widthFactor: expand ? null : 1,
                child: isLoading
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: AppColors.textPrimary,
                        ),
                      )
                    : Row(
                        mainAxisSize: MainAxisSize.min,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          if (icon != null) ...[
                            Icon(
                              icon,
                              size: 20,
                              color: enabled
                                  ? AppColors.textPrimary
                                  : AppColors.disabledText,
                            ),
                            const SizedBox(width: AppSpacing.sm),
                          ],
                          Flexible(
                            child: Text(
                              label,
                              textAlign: TextAlign.center,
                              style: AppTypography.labelLg.copyWith(
                                color: enabled
                                    ? AppColors.textPrimary
                                    : AppColors.disabledText,
                              ),
                            ),
                          ),
                        ],
                      ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
