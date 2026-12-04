import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/progress/presentation/progress_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_header.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';

/// 12-month student attendance & performance history (`FR-069`).
class HistoryScreen extends ConsumerWidget {
  const HistoryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final progress = ref.watch(progressControllerProvider);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppHeader(
        toolbarHeight: AppHeader.heightFor(context),
        title: AppStrings.practiceHistoryTitle,
        isBrandHeader: false,
        showBackButton: true,
      ),
      body: SingleChildScrollView(
        child: ResponsiveBody(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                AppStrings.monthlySummariesTitle,
                style: AppTypography.titleLg,
              ),
              const SizedBox(height: AppSpacing.md),
              ...progress.monthlyHistory.map(
                (month) => Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                  child: Container(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: BorderRadius.circular(AppRadius.card),
                      border: Border.all(color: AppColors.divider),
                    ),
                    child: SizedBox(
                      width: double.infinity,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(month.monthLabel, style: AppTypography.titleMd),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            '${month.sessionsAttended} sessions • ${month.watchTimeLabel} • ${month.consistencyPercent}%',
                            style: AppTypography.bodySm,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              Text('Recent attended premieres', style: AppTypography.titleLg),
              const SizedBox(height: AppSpacing.md),
              Container(
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  border: Border.all(color: AppColors.divider),
                ),
                child: Column(
                  children: List.generate(progress.recentSessions.length, (
                    index,
                  ) {
                    final item = progress.recentSessions[index];
                    return Column(
                      children: [
                        Padding(
                          padding: const EdgeInsets.all(AppSpacing.lg),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      item.title,
                                      style: AppTypography.titleMd,
                                    ),
                                    const SizedBox(height: AppSpacing.xs),
                                    Text(
                                      '${item.dateLabel} • ${item.durationLabel}',
                                      style: AppTypography.bodySm,
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (index < progress.recentSessions.length - 1)
                          const Divider(height: 1, color: AppColors.divider),
                      ],
                    );
                  }),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
