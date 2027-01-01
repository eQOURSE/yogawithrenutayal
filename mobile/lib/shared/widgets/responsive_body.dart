import 'package:flutter/material.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';

/// Constrains portrait content to 600dp max reading width and applies
/// compact (16dp) or standard (20dp) horizontal padding (`design.md` §4.1 & §4.3).
class ResponsiveBody extends StatelessWidget {
  const ResponsiveBody({super.key, required this.child, this.padding});

  final Widget child;
  final EdgeInsetsGeometry? padding;

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.sizeOf(context).width;
    final horizontal = width < AppSizes.compactWidthThreshold
        ? AppSizes.screenPaddingCompact
        : AppSizes.screenPadding;

    return Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: AppSizes.maxReadingWidth),
        child: Padding(
          padding:
              padding ??
              EdgeInsets.symmetric(
                horizontal: horizontal,
                vertical: AppSpacing.lg,
              ),
          child: child,
        ),
      ),
    );
  }
}
