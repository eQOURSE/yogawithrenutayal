import 'package:flutter/material.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';

/// Shared top app bar matching `design.md` §6.6 and Stitch shells.
class AppHeader extends StatelessWidget implements PreferredSizeWidget {
  const AppHeader({
    super.key,
    required this.title,
    this.isBrandHeader = true,
    this.showBackButton = false,
    this.onBackTap,
    this.unreadNotifications = 0,
    this.onNotificationsTap,
    this.trailingAction,
    this.toolbarHeight = AppSizes.headerHeight,
  });

  final String title;
  final bool isBrandHeader;
  final bool showBackButton;
  final VoidCallback? onBackTap;
  final int unreadNotifications;
  final VoidCallback? onNotificationsTap;
  final Widget? trailingAction;
  final double toolbarHeight;

  static double heightFor(BuildContext context) =>
      MediaQuery.textScalerOf(context)
          .scale(AppSizes.headerHeight)
          .clamp(AppSizes.headerHeight, double.infinity);

  @override
  Size get preferredSize => Size.fromHeight(toolbarHeight);

  @override
  Widget build(BuildContext context) {
    return AppBar(
      toolbarHeight: toolbarHeight,
      automaticallyImplyLeading: false,
      backgroundColor: AppColors.surface,
      surfaceTintColor: Colors.transparent,
      titleSpacing: showBackButton ? AppSpacing.sm : AppSpacing.xl,
      leading: showBackButton
          ? IconButton(
              icon: const Icon(Icons.arrow_back),
              tooltip: AppStrings.backLabel,
              onPressed: onBackTap ?? () => Navigator.of(context).maybePop(),
            )
          : null,
      title: Text(
        title,
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: isBrandHeader
            ? AppTypography.headlineMd.copyWith(color: AppColors.primary)
            : AppTypography.titleLg.copyWith(color: AppColors.textPrimary),
      ),
      actions: [
        if (trailingAction != null) trailingAction!,
        if (onNotificationsTap != null)
          Padding(
            padding: const EdgeInsets.only(right: AppSpacing.md),
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                IconButton(
                  constraints: const BoxConstraints(
                    minWidth: AppSizes.touchMin,
                    minHeight: AppSizes.touchMin,
                  ),
                  icon: const Icon(Icons.notifications_outlined),
                  tooltip: unreadNotifications > 0
                      ? '${AppStrings.notificationsLabel}, $unreadNotifications unread'
                      : AppStrings.notificationsLabel,
                  onPressed: onNotificationsTap,
                ),
                if (unreadNotifications > 0)
                  Positioned(
                    right: 6,
                    top: 6,
                    child: IgnorePointer(
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 5,
                          vertical: 1,
                        ),
                        decoration: const BoxDecoration(
                          color: AppColors.tertiaryPeach,
                          shape: BoxShape.circle,
                        ),
                        constraints: const BoxConstraints(
                          minWidth: 18,
                          minHeight: 18,
                        ),
                        child: Center(
                          child: Text(
                            '$unreadNotifications',
                            style: AppTypography.labelSm.copyWith(
                              fontSize: 10,
                              color: AppColors.textOnAccent,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
      ],
      bottom: const PreferredSize(
        preferredSize: Size.fromHeight(1),
        child: Divider(height: 1, color: AppColors.divider),
      ),
    );
  }
}
