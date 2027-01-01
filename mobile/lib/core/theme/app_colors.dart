import 'package:flutter/material.dart';

/// Design system color tokens reconciled from `design.md` and Stitch tokens.
abstract final class AppColors {
  // Brand colors
  static const Color primary = Color(0xFF007B70);
  static const Color primaryPressed = Color(0xFF005E56);
  static const Color secondary = Color(0xFFD8F3EE);
  static const Color tertiaryTeal = Color(0xFF00A88F);
  static const Color tertiaryPeach = Color(0xFFF49A65);

  // Stitch primary CTA gradient
  static const Color buttonGradientStart = Color(0xFF009C91);
  static const Color buttonGradientMid = Color(0xFF07DF9E);
  static const Color buttonGradientEnd = Color(0xFF02D2DB);

  static const LinearGradient primaryButtonGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [buttonGradientStart, buttonGradientMid, buttonGradientEnd],
  );

  // Neutral colors
  static const Color neutral900 = Color(0xFF1F2937);
  static const Color neutral700 = Color(0xFF4B5563);
  static const Color neutral500 = Color(0xFF6B7280);
  static const Color neutral200 = Color(0xFFE5E7EB);
  static const Color neutral50 = Color(0xFFF8FAFC);
  static const Color neutral0 = Color(0xFFFFFFFF);

  // Semantic UI mapping
  static const Color background = neutral50;
  static const Color surface = neutral0;
  static const Color surfaceAlt = neutral50;
  static const Color surfaceHighlight = secondary;

  static const Color textPrimary = neutral900;
  static const Color textSecondary = neutral700;
  static const Color textMuted = neutral500;
  static const Color textOnMint = neutral900;
  static const Color textOnAccent = neutral900;
  static const Color textInverse = neutral0;

  static const Color divider = neutral200;
  static const Color controlBorder = neutral500;
  static const Color disabledBackground = neutral200;
  static const Color disabledText = neutral700;

  static const Color success = primary;
  static const Color successSurface = secondary;
  static const Color error = Color(0xFFB91C1C);
  static const Color errorSurface = Color(0xFFFEF2F2);
  static const Color warning = Color(0xFF92400E);
  static const Color warningSurface = Color(0xFFFFF7ED);
}
