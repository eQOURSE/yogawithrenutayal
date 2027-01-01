import 'package:flutter/material.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';

enum StatusBadgeTone { mint, peach, neutral, warning, error }

/// Compact status pill badge (`design.md` §6.4, Stitch `badge-status`).
class StatusBadge extends StatelessWidget {
  const StatusBadge({
    super.key,
    required this.label,
    this.tone = StatusBadgeTone.mint,
    this.showIndicatorDot = false,
    this.dotColor,
    this.icon,
  });

  final String label;
  final StatusBadgeTone tone;
  final bool showIndicatorDot;
  final Color? dotColor;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final (bg, fg, border) = switch (tone) {
      StatusBadgeTone.mint => (
        AppColors.surfaceHighlight,
        AppColors.textOnMint,
        null,
      ),
      StatusBadgeTone.peach => (
        AppColors.tertiaryPeach,
        AppColors.textOnAccent,
        null,
      ),
      StatusBadgeTone.neutral => (
        AppColors.surface,
        AppColors.textPrimary,
        AppColors.divider,
      ),
      StatusBadgeTone.warning => (
        AppColors.warningSurface,
        AppColors.warning,
        null,
      ),
      StatusBadgeTone.error => (AppColors.errorSurface, AppColors.error, null),
    };

    return Semantics(
      container: true,
      label: label,
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: AppSpacing.xs,
        ),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(AppRadius.pill),
          border: border != null ? Border.all(color: border) : null,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (showIndicatorDot) ...[
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  color: dotColor ?? AppColors.primary,
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: AppSpacing.xs),
            ],
            if (icon != null) ...[
              Icon(icon, size: 14, color: fg),
              const SizedBox(width: AppSpacing.xs),
            ],
            Flexible(
              child: ExcludeSemantics(
                child: Text(
                  label,
                  style: AppTypography.labelSm.copyWith(color: fg),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
