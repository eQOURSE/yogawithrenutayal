import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/features/home/presentation/home_controller.dart';
import 'package:yoga_with_renu_tayal/features/notifications/presentation/notifications_controller.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_controller.dart';
import 'package:yoga_with_renu_tayal/features/progress/domain/progress_models.dart';
import 'package:yoga_with_renu_tayal/features/progress/presentation/progress_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/feature_tile.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/primary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/progress_card.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/status_badge.dart';

/// Home Dashboard (Reimagined layout adapted to `docs/spec.md`: `FR-012`–`FR-025`, `FR-065`).
class HomeScreen extends ConsumerWidget {
  const HomeScreen({
    super.key,
    this.onWatchPremiere,
    this.onOpenLibrary,
    this.onOpenProgress,
    this.onOpenChat,
    this.onOpenNotifications,
    this.onOpenSubscription,
  });

  final VoidCallback? onWatchPremiere;
  final VoidCallback? onOpenLibrary;
  final VoidCallback? onOpenProgress;
  final VoidCallback? onOpenChat;
  final VoidCallback? onOpenNotifications;
  final VoidCallback? onOpenSubscription;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    final premiere = ref.watch(dailyPremiereProvider);
    final progress = ref.watch(progressControllerProvider);
    final profile = ref.watch(profileControllerProvider);
    final unread = onOpenNotifications == null
        ? 0
        : ref.watch(unreadNotificationsCountProvider);

    final firstName = auth.fullName.isNotEmpty
        ? auth.fullName.split(' ').first
        : 'Student';
    final hasAccess = profile.hasActiveSubscription;

    final width = MediaQuery.sizeOf(context).width;
    final textScale = MediaQuery.textScalerOf(context).scale(1.0);
    final useTwoColumns =
        width < AppSizes.compactWidthThreshold || textScale > 1.25;

    final shortcuts = [
      (
        icon: Icons.play_circle_outline,
        label: AppStrings.shortcutPremiere,
        onTap: hasAccess
            ? (onWatchPremiere ?? () {})
            : (onOpenSubscription ?? () {}),
      ),
      (
        icon: Icons.video_library_outlined,
        label: AppStrings.shortcutLibrary,
        onTap: onOpenLibrary ?? () {},
      ),
      (
        icon: Icons.trending_up_outlined,
        label: AppStrings.shortcutProgress,
        onTap: onOpenProgress ?? () {},
      ),
      (
        icon: Icons.chat_bubble_outline,
        label: AppStrings.shortcutChat,
        onTap: onOpenChat ?? () {},
      ),
    ];

    return SafeArea(
      child: SingleChildScrollView(
        child: ResponsiveBody(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: double.infinity,
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  spacing: AppSpacing.md,
                  runSpacing: AppSpacing.sm,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('IST Daily Practice', style: AppTypography.bodySm),
                        Text(
                          'Namaste, $firstName',
                          style: AppTypography.titleLg,
                        ),
                      ],
                    ),
                    Wrap(
                      spacing: AppSpacing.sm,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        StatusBadge(
                          label: '${progress.currentStreakDays}d streak',
                          tone: StatusBadgeTone.peach,
                          icon: Icons.local_fire_department_outlined,
                        ),
                        if (onOpenNotifications != null)
                          IconButton(
                            tooltip: unread == 0
                                ? AppStrings.notificationsLabel
                                : '${AppStrings.notificationsLabel}, $unread unread',
                            onPressed: onOpenNotifications,
                            icon: Badge.count(
                              count: unread,
                              isLabelVisible: unread > 0,
                              child: const Icon(Icons.notifications_outlined),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              // Deep-Teal Reimagined Daily Premiere Hero Card
              Container(
                decoration: BoxDecoration(
                  color: AppColors.primary,
                  borderRadius: BorderRadius.circular(AppRadius.hero),
                ),
                clipBehavior: Clip.antiAlias,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: double.infinity,
                      color: AppColors.primaryPressed,
                      padding: const EdgeInsets.all(AppSpacing.lg),
                      child: Wrap(
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: AppSpacing.md,
                        runSpacing: AppSpacing.sm,
                        children: [
                          const Icon(
                            Icons.self_improvement,
                            size: AppSizes.featureIcon,
                            color: AppColors.secondary,
                          ),
                          StatusBadge(
                            label: hasAccess
                                ? AppStrings.todaysPremiereBadge
                                : AppStrings.subscriptionRequiredBadge,
                            tone: StatusBadgeTone.neutral,
                          ),
                        ],
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.all(AppSpacing.lg),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            premiere.categoryLabel,
                            style: AppTypography.labelSm.copyWith(
                              color: AppColors.secondary,
                            ),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            premiere.title,
                            style: AppTypography.headlineLg.copyWith(
                              color: AppColors.textInverse,
                            ),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            premiere.description,
                            style: AppTypography.bodyMd.copyWith(
                              color: AppColors.textInverse,
                            ),
                          ),
                          const SizedBox(height: AppSpacing.md),
                          Wrap(
                            spacing: AppSpacing.sm,
                            runSpacing: AppSpacing.sm,
                            children: [
                              _HeroStatBox(
                                label: 'Duration',
                                value: premiere.durationLabel,
                              ),
                              _HeroStatBox(
                                label: 'Focus',
                                value: premiere.focusLabel,
                              ),
                              _HeroStatBox(
                                label: 'Window',
                                value: premiere.windowLabel,
                              ),
                            ],
                          ),
                          const SizedBox(height: AppSpacing.lg),
                          PrimaryButton(
                            label: hasAccess
                                ? AppStrings.watchToday
                                : AppStrings.renewToWatch,
                            icon: hasAccess
                                ? Icons.play_arrow_outlined
                                : Icons.card_membership_outlined,
                            isPill: true,
                            onPressed: hasAccess
                                ? (onWatchPremiere ?? () {})
                                : (onOpenSubscription ?? () {}),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              if (useTwoColumns)
                Column(
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: FeatureTile(
                            icon: shortcuts[0].icon,
                            label: shortcuts[0].label,
                            onTap: shortcuts[0].onTap,
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        Expanded(
                          child: FeatureTile(
                            icon: shortcuts[1].icon,
                            label: shortcuts[1].label,
                            onTap: shortcuts[1].onTap,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Row(
                      children: [
                        Expanded(
                          child: FeatureTile(
                            icon: shortcuts[2].icon,
                            label: shortcuts[2].label,
                            onTap: shortcuts[2].onTap,
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        Expanded(
                          child: FeatureTile(
                            icon: shortcuts[3].icon,
                            label: shortcuts[3].label,
                            onTap: shortcuts[3].onTap,
                          ),
                        ),
                      ],
                    ),
                  ],
                )
              else
                Row(
                  children: List.generate(shortcuts.length, (index) {
                    final item = shortcuts[index];
                    return Expanded(
                      child: Padding(
                        padding: EdgeInsets.only(
                          right: index < shortcuts.length - 1
                              ? AppSpacing.sm
                              : 0,
                        ),
                        child: FeatureTile(
                          icon: item.icon,
                          label: item.label,
                          onTap: item.onTap,
                        ),
                      ),
                    );
                  }),
                ),
              const SizedBox(height: AppSpacing.xl),
              SizedBox(
                width: double.infinity,
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: AppSpacing.md,
                  children: [
                    Text(AppStrings.yourProgress, style: AppTypography.titleLg),
                    TextButton.icon(
                      onPressed: onOpenProgress,
                      style: TextButton.styleFrom(
                        minimumSize: const Size(
                          AppSizes.touchMin,
                          AppSizes.touchMin,
                        ),
                      ),
                      icon: const Icon(Icons.chevron_right),
                      iconAlignment: IconAlignment.end,
                      label: const Text(AppStrings.analyticsLink),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
              ProgressCard(
                watchTimeLabel: progress.totalWatchTimeLabel,
                weekSummaryLabel:
                    '${progress.calendarDays.where((d) => d.state == CalendarDayState.attended).length} / 7 days',
                streakDaysLabel: '${progress.currentStreakDays} days',
                bestStreakLabel: 'Best: ${progress.longestStreakDays} days',
                weeklyDays: progress.calendarDays
                    .asMap()
                    .entries
                    .map(
                      (e) => AttendanceDayStatus(
                        dayLabel: const [
                          'M',
                          'T',
                          'W',
                          'T',
                          'F',
                          'S',
                          'S',
                        ][e.key % 7],
                        attended: e.value.state == CalendarDayState.attended,
                        isToday: e.value.state == CalendarDayState.todayPending,
                      ),
                    )
                    .toList(),
              ),
              const SizedBox(height: AppSpacing.xl),
              Text(
                AppStrings.subscriptionSummaryTitle,
                style: AppTypography.titleMd,
              ),
              const SizedBox(height: AppSpacing.sm),
              Material(
                color: AppColors.surface,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  side: const BorderSide(color: AppColors.divider),
                ),
                child: InkWell(
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  onTap: onOpenSubscription,
                  child: Padding(
                    padding: const EdgeInsets.all(AppSpacing.md),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '${profile.currentPlanName} Plan',
                                style: AppTypography.titleMd,
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${profile.expiryLabel} • Manual renewal',
                                style: AppTypography.bodySm,
                              ),
                            ],
                          ),
                        ),
                        const Icon(
                          Icons.chevron_right,
                          color: AppColors.primary,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HeroStatBox extends StatelessWidget {
  const _HeroStatBox({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.md,
      ),
      decoration: BoxDecoration(
        color: AppColors.primaryPressed,
        borderRadius: BorderRadius.circular(AppRadius.card),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            style: AppTypography.bodySm.copyWith(color: AppColors.secondary),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            value,
            textAlign: TextAlign.center,
            style: AppTypography.titleMd.copyWith(color: AppColors.textInverse),
          ),
        ],
      ),
    );
  }
}
