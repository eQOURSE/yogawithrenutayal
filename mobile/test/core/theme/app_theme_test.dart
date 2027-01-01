import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';

void main() {
  group('AppTheme & Design Tokens', () {
    test(
      'exposes exact brand, neutral, and gradient tokens from design specs',
      () {
        expect(AppColors.primary, const Color(0xFF007B70));
        expect(AppColors.primaryPressed, const Color(0xFF005E56));
        expect(AppColors.secondary, const Color(0xFFD8F3EE));
        expect(AppColors.tertiaryTeal, const Color(0xFF00A88F));
        expect(AppColors.tertiaryPeach, const Color(0xFFF49A65));

        expect(AppColors.buttonGradientStart, const Color(0xFF009C91));
        expect(AppColors.buttonGradientMid, const Color(0xFF07DF9E));
        expect(AppColors.buttonGradientEnd, const Color(0xFF02D2DB));

        expect(AppColors.neutral900, const Color(0xFF1F2937));
        expect(AppColors.neutral700, const Color(0xFF4B5563));
        expect(AppColors.neutral500, const Color(0xFF6B7280));
        expect(AppColors.neutral200, const Color(0xFFE5E7EB));
        expect(AppColors.neutral50, const Color(0xFFF8FAFC));
        expect(AppColors.neutral0, const Color(0xFFFFFFFF));

        expect(AppColors.error, const Color(0xFFB91C1C));
        expect(AppColors.errorSurface, const Color(0xFFFEF2F2));
        expect(AppColors.warning, const Color(0xFF92400E));
        expect(AppColors.warningSurface, const Color(0xFFFFF7ED));
      },
    );

    test('exposes 4-unit spacing, radii, and typography scale', () {
      expect(AppSpacing.xs, 4);
      expect(AppSpacing.sm, 8);
      expect(AppSpacing.md, 12);
      expect(AppSpacing.lg, 16);
      expect(AppSpacing.xl, 20);
      expect(AppSpacing.xxl, 24);
      expect(AppSpacing.xxxl, 32);
      expect(AppSpacing.xxxxl, 40);
      expect(AppSpacing.xxxxxl, 48);

      expect(AppRadius.input, 12);
      expect(AppRadius.button, 12);
      expect(AppRadius.card, 16);
      expect(AppRadius.hero, 20);
      expect(AppRadius.sheet, 24);
      expect(AppRadius.pill, 999);

      expect(AppTypography.displayLg.fontFamily, 'Playfair Display');
      expect(AppTypography.displayLg.fontSize, 32);
      expect(AppTypography.bodyLg.fontFamily, 'Inter');
      expect(AppTypography.bodyLg.fontSize, 16);
      expect(AppTypography.metricLg.fontSize, 24);
    });

    test('builds light Material ThemeData using design tokens', () {
      final theme = AppTheme.light();
      expect(theme.brightness, Brightness.light);
      expect(theme.scaffoldBackgroundColor, AppColors.background);
      expect(theme.colorScheme.primary, AppColors.primary);
      expect(theme.colorScheme.secondary, AppColors.secondary);
      expect(theme.colorScheme.error, AppColors.error);
    });
  });
}
