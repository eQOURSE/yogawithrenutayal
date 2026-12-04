import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/progress/domain/progress_models.dart';
import 'package:yoga_with_renu_tayal/features/progress/presentation/progress_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/secondary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/status_badge.dart';

/// Progress & Analytics screen (`FR-061`–`FR-070`).
class ProgressScreen extends ConsumerWidget {
  const ProgressScreen({super.key, this.onOpenHistory});

  final VoidCallback? onOpenHistory;

  static const _weekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final progress = ref.watch(progressControllerProvider);
    final stackMetrics =
        MediaQuery.sizeOf(context).width < AppSizes.compactWidthThreshold ||
        MediaQuery.textScalerOf(context).scale(1) > 1.25;

    return SafeArea(
      child: SingleChildScrollView(
        child: ResponsiveBody(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: AppSpacing.md,
                runSpacing: AppSpacing.sm,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    AppStrings.monthlyAnalyticsTitle,
                    style: AppTypography.titleLg,
                  ),
                  StatusBadge(label: progress.monthLabel),
                ],
              ),
              const SizedBox(height: AppSpacing.md),
              LayoutBuilder(
                builder: (context, constraints) {
                  final cardWidth = stackMetrics
                      ? constraints.maxWidth
                      : (constraints.maxWidth - AppSpacing.md) / 2;
                  return Wrap(
                    spacing: AppSpacing.md,
                    runSpacing: AppSpacing.md,
                    children: [
                      SizedBox(
                        width: cardWidth,
                        child: _MetricTile(
                          icon: Icons.local_fire_department_outlined,
                          iconColor: AppColors.tertiaryPeach,
                          label: AppStrings.streakLabel,
                          value: '${progress.currentStreakDays} days',
                          subtitle: 'Best: ${progress.longestStreakDays} days',
                        ),
                      ),
                      SizedBox(
                        width: cardWidth,
                        child: _MetricTile(
                          icon: Icons.check_circle_outline,
                          iconColor: AppColors.primary,
                          label: AppStrings.consistencyLabel,
                          value: '${progress.consistencyPercent}%',
                          subtitle:
                              '${progress.sessionsAttended} of ${progress.eligibleDays} days',
                        ),
                      ),
                    ],
                  );
                },
              ),
              const SizedBox(height: AppSpacing.md),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(AppSpacing.lg),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  border: Border.all(color: AppColors.divider),
                ),
                child: Wrap(
                  spacing: AppSpacing.md,
                  runSpacing: AppSpacing.xs,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(
                          Icons.timer_outlined,
                          color: AppColors.primary,
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        Flexible(
                          child: Text(
                            AppStrings.watchTimeLabel,
                            style: AppTypography.titleMd,
                          ),
                        ),
                      ],
                    ),
                    Text(
                      progress.totalWatchTimeLabel,
                      style: AppTypography.metricLg,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.xxl),
              Text(
                AppStrings.attendanceTrackerTitle,
                style: AppTypography.titleLg,
              ),
              const SizedBox(height: AppSpacing.md),
              Container(
                padding: const EdgeInsets.all(AppSpacing.lg),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  border: Border.all(color: AppColors.divider),
                ),
                child: Column(
                  children: [
                    Row(
                      children: _weekdays
                          .map(
                            (day) => Expanded(
                              child: Center(
                                child: Text(day, style: AppTypography.labelSm),
                              ),
                            ),
                          )
                          .toList(),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Row(
                      children: progress.calendarDays.map((entry) {
                        final attended =
                            entry.state == CalendarDayState.attended;
                        final today =
                            entry.state == CalendarDayState.todayPending;
                        return Expanded(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 2),
                            child: Semantics(
                              label:
                                  'Day ${entry.dayNumber}: ${entry.state.name}',
                              child: Container(
                                height: 32,
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(
                                    AppRadius.sm,
                                  ),
                                  gradient: attended
                                      ? AppColors.primaryButtonGradient
                                      : null,
                                  color: attended
                                      ? null
                                      : (today
                                            ? AppColors.surfaceHighlight
                                            : AppColors.surfaceAlt),
                                  border: attended
                                      ? null
                                      : Border.all(color: AppColors.divider),
                                ),
                                child: Center(
                                  child: attended
                                      ? const Icon(
                                          Icons.check,
                                          size: 16,
                                          color: AppColors.textPrimary,
                                        )
                                      : Text(
                                          '${entry.dayNumber}',
                                          style: AppTypography.labelSm.copyWith(
                                            color: today
                                                ? AppColors.textPrimary
                                                : AppColors.textMuted,
                                          ),
                                        ),
                                ),
                              ),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    const Divider(height: 1, color: AppColors.divider),
                    const SizedBox(height: AppSpacing.sm),
                    const Wrap(
                      spacing: AppSpacing.md,
                      runSpacing: AppSpacing.xs,
                      children: [
                        Text(
                          AppStrings.attendanceLegend,
                          style: AppTypography.bodySm,
                        ),
                        Text('System-generated', style: AppTypography.bodySm),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.xxl),
              SecondaryButton(
                label: AppStrings.historyLinkLabel,
                icon: Icons.history_outlined,
                onPressed: onOpenHistory ?? () {},
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MetricTile extends StatelessWidget {
  const _MetricTile({
    required this.icon,
    required this.iconColor,
    required this.label,
    required this.value,
    required this.subtitle,
  });

  final IconData icon;
  final Color iconColor;
  final String label;
  final String value;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppColors.surfaceHighlight,
        borderRadius: BorderRadius.circular(AppRadius.card),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: iconColor),
              const SizedBox(width: AppSpacing.xs),
              Flexible(
                child: Text(
                  label,
                  style: AppTypography.labelMd.copyWith(
                    color: AppColors.textSecondary,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(value, style: AppTypography.metricLg),
          const SizedBox(height: AppSpacing.xs),
          Text(
            subtitle,
            style: AppTypography.bodySm.copyWith(
              color: AppColors.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}
