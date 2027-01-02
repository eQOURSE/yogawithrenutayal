import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/notifications/domain/notification_models.dart';
import 'package:yoga_with_renu_tayal/features/notifications/presentation/notifications_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_header.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/empty_state.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/status_badge.dart';

/// In-app notification centre (`FR-085`–`FR-092`).
class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  IconData _iconForKind(NotificationKind kind) {
    return switch (kind) {
      NotificationKind.premiereReminder => Icons.wb_sunny_outlined,
      NotificationKind.expiryReminder => Icons.card_membership_outlined,
      NotificationKind.announcement => Icons.campaign_outlined,
      NotificationKind.extension => Icons.event_available_outlined,
    };
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final notifications = ref.watch(notificationsControllerProvider);
    final controller = ref.read(notificationsControllerProvider.notifier);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppHeader(
        title: AppStrings.notificationsLabel,
        isBrandHeader: false,
        showBackButton: true,
        toolbarHeight: AppHeader.heightFor(context),
      ),
      body: SingleChildScrollView(
        child: ResponsiveBody(
          child: notifications.isEmpty
              ? const EmptyState(
                  icon: Icons.notifications_none_outlined,
                  title: 'No notifications yet',
                  description:
                      'Practice reminders and announcements will appear here.',
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton(
                        onPressed: notifications.any((item) => !item.isRead)
                            ? controller.markAllRead
                            : null,
                        style: TextButton.styleFrom(
                          minimumSize: const Size(
                            AppSizes.touchMin,
                            AppSizes.touchMin,
                          ),
                        ),
                        child: const Text(AppStrings.markAllRead),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    ...notifications.map((item) {
                      final unread = !item.isRead;
                      return Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.md),
                        child: Material(
                          color: unread
                              ? AppColors.surfaceHighlight
                              : AppColors.surface,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(AppRadius.card),
                            side: unread
                                ? BorderSide.none
                                : const BorderSide(color: AppColors.divider),
                          ),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(AppRadius.card),
                            onTap: () => controller.markRead(item.id),
                            child: Padding(
                              padding: const EdgeInsets.all(AppSpacing.lg),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Container(
                                    width: 40,
                                    height: 40,
                                    decoration: BoxDecoration(
                                      color: unread
                                          ? AppColors.surface
                                          : AppColors.surfaceAlt,
                                      shape: BoxShape.circle,
                                    ),
                                    child: Icon(
                                      _iconForKind(item.kind),
                                      size: 20,
                                      color: unread
                                          ? AppColors.primary
                                          : AppColors.textSecondary,
                                    ),
                                  ),
                                  const SizedBox(width: AppSpacing.md),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          item.title,
                                          style: AppTypography.titleMd.copyWith(
                                            fontWeight: unread
                                                ? FontWeight.w700
                                                : FontWeight.w600,
                                          ),
                                        ),
                                        const SizedBox(height: AppSpacing.xs),
                                        Text(
                                          item.body,
                                          style: AppTypography.bodyMd,
                                        ),
                                        const SizedBox(height: AppSpacing.xs),
                                        Wrap(
                                          spacing: AppSpacing.sm,
                                          runSpacing: AppSpacing.xs,
                                          crossAxisAlignment:
                                              WrapCrossAlignment.center,
                                          children: [
                                            Text(
                                              item.timeLabel,
                                              style: AppTypography.bodySm
                                                  .copyWith(
                                                    color:
                                                        AppColors.textSecondary,
                                                  ),
                                            ),
                                            if (unread)
                                              const StatusBadge(
                                                label:
                                                    AppStrings.unreadSemantics,
                                                tone: StatusBadgeTone.neutral,
                                              ),
                                          ],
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
                    }),
                  ],
                ),
        ),
      ),
    );
  }
}
