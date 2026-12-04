import 'package:flutter/material.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';

/// Persistent 4-tab bottom navigation matching `design.md` §6.6 and Stitch.
class AppBottomNavigation extends StatelessWidget {
  const AppBottomNavigation({
    super.key,
    required this.currentIndex,
    required this.onTap,
  });

  final int currentIndex;
  final ValueChanged<int> onTap;

  static const _items = [
    (
      label: AppStrings.navHome,
      icon: Icons.home_outlined,
      activeIcon: Icons.home,
    ),
    (
      label: AppStrings.navVideos,
      icon: Icons.play_circle_outline,
      activeIcon: Icons.play_circle,
    ),
    (
      label: AppStrings.navProgress,
      icon: Icons.trending_up_outlined,
      activeIcon: Icons.trending_up,
    ),
    (
      label: AppStrings.navProfile,
      icon: Icons.person_outline,
      activeIcon: Icons.person,
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final reflow =
        MediaQuery.sizeOf(context).width < 420 &&
        MediaQuery.textScalerOf(context)
                .scale(AppTypography.labelSm.fontSize!) >
            18;

    return Container(
      decoration: const BoxDecoration(
        color: AppColors.surface,
        border: Border(top: BorderSide(color: AppColors.divider)),
      ),
      child: SafeArea(
        top: false,
        child: reflow
            ? Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  _tabRow(0, 2),
                  const Divider(height: 1, color: AppColors.divider),
                  _tabRow(2, _items.length),
                ],
              )
            : _tabRow(0, _items.length),
      ),
    );
  }

  Widget _tabRow(int start, int end) {
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var index = start; index < end; index++)
            Expanded(child: _tab(index)),
        ],
      ),
    );
  }

  Widget _tab(int index) {
    final item = _items[index];
    final selected = index == currentIndex;
    final color = selected ? AppColors.primary : AppColors.textSecondary;

    return Semantics(
      button: true,
      selected: selected,
      label: item.label,
      child: InkWell(
        onTap: () => onTap(index),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: AppSizes.bottomNavMin),
          child: ExcludeSemantics(
            child: Stack(
              alignment: Alignment.center,
              children: [
                if (selected)
                  Positioned(
                    top: 0,
                    child: Container(
                      width: 32,
                      height: 3,
                      decoration: BoxDecoration(
                        color: AppColors.primary,
                        borderRadius: BorderRadius.circular(AppRadius.pill),
                      ),
                    ),
                  ),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        selected ? item.activeIcon : item.icon,
                        size: AppSizes.icon,
                        color: color,
                      ),
                      const SizedBox(height: 2),
                      Text(
                        item.label,
                        textAlign: TextAlign.center,
                        style: AppTypography.labelSm.copyWith(
                          color: color,
                          fontWeight: selected
                              ? FontWeight.w600
                              : FontWeight.w500,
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
    );
  }
}
