import 'package:flutter/material.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';

/// Day status item used in the weekly attendance strip.
class AttendanceDayStatus {
  const AttendanceDayStatus({
    required this.dayLabel,
    required this.attended,
    this.isToday = false,
  });

  final String dayLabel;
  final bool attended;
  final bool isToday;
}

/// Soft-mint progress summary card matching Home Dashboard (Reimagined).
class ProgressCard extends StatelessWidget {
  const ProgressCard({
    super.key,
    required this.watchTimeLabel,
    required this.weekSummaryLabel,
    required this.streakDaysLabel,
    required this.bestStreakLabel,
    required this.weeklyDays,
  });

  final String watchTimeLabel;
  final String weekSummaryLabel;
  final String streakDaysLabel;
  final String bestStreakLabel;
  final List<AttendanceDayStatus> weeklyDays;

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
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      AppStrings.watchTimeLabel,
                      style: AppTypography.labelSm.copyWith(
                        color: AppColors.textSecondary,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(watchTimeLabel, style: AppTypography.metricLg),
                  ],
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(
                          Icons.local_fire_department_outlined,
                          size: 16,
                          color: AppColors.tertiaryPeach,
                        ),
                        const SizedBox(width: AppSpacing.xs),
                        Flexible(
                          child: Text(
                            streakDaysLabel,
                            style: AppTypography.titleMd.copyWith(
                              color: AppColors.textPrimary,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      '$weekSummaryLabel • $bestStreakLabel',
                      textAlign: TextAlign.end,
                      style: AppTypography.bodySm.copyWith(
                        color: AppColors.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          const Divider(height: 1, color: AppColors.divider),
          const SizedBox(height: AppSpacing.sm),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: weeklyDays
                .map(
                  (day) => Expanded(
                    child: Semantics(
                      label:
                          '${day.dayLabel}: ${day.attended ? 'attended' : 'not attended'}',
                      child: Column(
                        children: [
                          Container(
                            width: 28,
                            height: 28,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              gradient: day.attended
                                  ? AppColors.primaryButtonGradient
                                  : null,
                              color: day.attended ? null : AppColors.surface,
                              border: day.attended
                                  ? null
                                  : Border.all(
                                      color: day.isToday
                                          ? AppColors.primary
                                          : AppColors.divider,
                                    ),
                            ),
                            child: Center(
                              child: day.attended
                                  ? const Icon(
                                      Icons.check,
                                      size: 16,
                                      color: AppColors.textPrimary,
                                    )
                                  : day.isToday
                                  ? Container(
                                      width: 6,
                                      height: 6,
                                      decoration: const BoxDecoration(
                                        color: AppColors.tertiaryPeach,
                                        shape: BoxShape.circle,
                                      ),
                                    )
                                  : null,
                            ),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            day.dayLabel,
                            style: AppTypography.labelSm.copyWith(
                              color: day.attended
                                  ? AppColors.textPrimary
                                  : AppColors.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                )
                .toList(),
          ),
        ],
      ),
    );
  }
}
