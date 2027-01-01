import 'package:flutter/material.dart';

/// Shared component dimensions and responsive layout breakpoints.
abstract final class AppSizes {
  static const double touchMin = 48;
  static const double screenPadding = 20;
  static const double screenPaddingCompact = 16;
  static const double cardPadding = 16;
  static const double icon = 24;
  static const double featureIcon = 28;
  static const double headerHeight = 56;
  static const double bottomNavMin = 64;
  static const double maxReadingWidth = 600;
  static const double compactWidthThreshold = 360;
}

/// Shared motion durations and curves.
abstract final class AppMotion {
  static const Duration press = Duration(milliseconds: 140);
  static const Duration transition = Duration(milliseconds: 220);
  static const Duration sheet = Duration(milliseconds: 280);
  static const Curve easeOut = Curves.easeOut;
}
