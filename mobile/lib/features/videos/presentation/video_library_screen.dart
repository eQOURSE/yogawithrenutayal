import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/video_models.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/videos_controller.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/empty_state.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/loading_skeleton.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/status_badge.dart';

/// Registered-student Free Video Library (`FR-026`–`FR-033`).
/// Paid premieres remain strictly separate and are never archived here.
class VideoLibraryScreen extends ConsumerStatefulWidget {
  const VideoLibraryScreen({super.key, this.onOpenFreeVideo});

  final ValueChanged<FreeVideoItem>? onOpenFreeVideo;

  @override
  ConsumerState<VideoLibraryScreen> createState() => _VideoLibraryScreenState();
}

class _VideoLibraryScreenState extends ConsumerState<VideoLibraryScreen> {
  final _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final libraryState = ref.watch(videoLibraryControllerProvider);
    final controller = ref.read(videoLibraryControllerProvider.notifier);
    final videos = libraryState.filteredVideos;

    return SafeArea(
      child: SingleChildScrollView(
        child: ResponsiveBody(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(AppStrings.freeLibraryTitle, style: AppTypography.titleLg),
              const SizedBox(height: AppSpacing.xs),
              Text(AppStrings.freeLibraryNotice, style: AppTypography.bodySm),
              const SizedBox(height: AppSpacing.md),
              TextField(
                key: const Key('video_search_input'),
                controller: _searchController,
                textInputAction: TextInputAction.search,
                onChanged: controller.updateSearchQuery,
                style: AppTypography.bodyMd.copyWith(
                  color: AppColors.textPrimary,
                ),
                decoration: InputDecoration(
                  hintText: AppStrings.searchVideosHint,
                  hintStyle: AppTypography.bodyMd.copyWith(
                    color: AppColors.textMuted,
                  ),
                  prefixIcon: const Icon(
                    Icons.search,
                    color: AppColors.textMuted,
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.md),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: libraryState.categories.map((category) {
                    final selected = libraryState.selectedCategory == category;
                    return Padding(
                      padding: const EdgeInsets.only(right: AppSpacing.sm),
                      child: ChoiceChip(
                        label: Text(category),
                        selected: selected,
                        onSelected: (_) => controller.selectCategory(category),
                        selectedColor: AppColors.primary,
                        backgroundColor: AppColors.surfaceAlt,
                        showCheckmark: false,
                        labelStyle: AppTypography.labelMd.copyWith(
                          color: selected
                              ? AppColors.textInverse
                              : AppColors.textSecondary,
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(AppRadius.pill),
                          side: BorderSide(
                            color: selected
                                ? AppColors.primary
                                : AppColors.divider,
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              if (libraryState.isLoading)
                const Column(
                  children: [
                    LoadingSkeleton(height: 96),
                    SizedBox(height: AppSpacing.md),
                    LoadingSkeleton(height: 96),
                  ],
                )
              else if (videos.isEmpty)
                EmptyState(
                  icon: Icons.video_library_outlined,
                  title: 'No matching videos',
                  description: 'Try another search term or switch back to All.',
                  actionLabel: 'Show all',
                  onAction: () {
                    _searchController.clear();
                    controller.selectCategory('All');
                    controller.updateSearchQuery('');
                  },
                )
              else
                Column(
                  children: videos
                      .map(
                        (video) => Padding(
                          padding: const EdgeInsets.only(bottom: AppSpacing.md),
                          child: _FreeVideoCard(
                            video: video,
                            onTap: () => widget.onOpenFreeVideo?.call(video),
                          ),
                        ),
                      )
                      .toList(),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _FreeVideoCard extends StatelessWidget {
  const _FreeVideoCard({required this.video, required this.onTap});

  final FreeVideoItem video;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final compact =
        MediaQuery.sizeOf(context).width < AppSizes.compactWidthThreshold ||
        MediaQuery.textScalerOf(context).scale(1) > 1.25;
    return Material(
      color: AppColors.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.card),
        side: const BorderSide(color: AppColors.divider),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(AppRadius.card),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: compact ? AppSizes.touchMin : 108,
                height: compact ? AppSizes.touchMin : 64,
                decoration: BoxDecoration(
                  color: AppColors.secondary,
                  borderRadius: BorderRadius.circular(AppRadius.input),
                ),
                child: const Icon(
                  Icons.play_circle_outline,
                  color: AppColors.primary,
                  size: AppSizes.featureIcon,
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: AppSpacing.sm,
                      runSpacing: AppSpacing.xs,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        StatusBadge(
                          label: video.category,
                          tone: StatusBadgeTone.mint,
                        ),
                        Text(
                          '${video.durationMinutes} min',
                          style: AppTypography.bodySm,
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(video.title, style: AppTypography.titleMd),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      '${video.difficulty} • ${video.instructorName}',
                      style: AppTypography.bodySm,
                    ),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right, color: AppColors.textMuted),
            ],
          ),
        ),
      ),
    );
  }
}
