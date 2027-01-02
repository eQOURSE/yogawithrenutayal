import 'package:flutter/material.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';

/// Neutral static skeleton placeholder (`design.md` §6.5: no excessive shimmer).
class LoadingSkeleton extends StatelessWidget {
  const LoadingSkeleton({
    super.key,
    this.width = double.infinity,
    required this.height,
    this.radius = AppRadius.card,
  });

  final double width;
  final double height;
  final double radius;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Loading placeholder',
      child: Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          color: AppColors.surfaceAlt,
          borderRadius: BorderRadius.circular(radius),
          border: Border.all(color: AppColors.divider),
        ),
      ),
    );
  }
}
