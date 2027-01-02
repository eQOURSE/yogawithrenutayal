import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_colors.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_radius.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_sizes.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/free_videos.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_controllers.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_display.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/empty_state.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/error_state.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/loading_skeleton.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/status_badge.dart';

class VideoLibraryScreen extends ConsumerStatefulWidget {
  const VideoLibraryScreen({
    super.key,
    this.onOpenFreeVideo,
    this.showUnavailableMessage = false,
  });

  final ValueChanged<FreeVideo>? onOpenFreeVideo;
  final bool showUnavailableMessage;

  @override
  ConsumerState<VideoLibraryScreen> createState() => _VideoLibraryScreenState();
}

class _VideoLibraryScreenState extends ConsumerState<VideoLibraryScreen> {
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final library = ref.watch(videoLibraryControllerProvider);
    final filter = ref.read(freeVideoFilterProvider.notifier);
    return SafeArea(
      child: Column(
        children: [
          if (widget.showUnavailableMessage)
            ResponsiveBody(
              child: Semantics(
                liveRegion: true,
                child: const ErrorState(
                  message: AppStrings.freeVideoUnavailable,
                ),
              ),
            ),
          Expanded(
            child: SingleChildScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              child: ResponsiveBody(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      AppStrings.freeLibraryTitle,
                      style: AppTypography.titleLg,
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    const Text(
                      AppStrings.freeLibraryNotice,
                      style: AppTypography.bodySm,
                    ),
                    const SizedBox(height: AppSpacing.md),
                    TextField(
                      key: const Key('video_search_input'),
                      controller: _search,
                      maxLength: freeVideoSearchMaxLength,
                      textInputAction: TextInputAction.search,
                      onChanged: filter.search,
                      decoration: const InputDecoration(
                        hintText: AppStrings.searchVideosHint,
                        prefixIcon: Icon(Icons.search),
                        counterText: '',
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    const _CategoryFilters(),
                    const SizedBox(height: AppSpacing.xl),
                    library.when(
                      skipLoadingOnRefresh: false,
                      loading: () =>
                          const LoadingSkeleton(height: AppSizes.touchMin),
                      error: (error, _) => ErrorState(
                        message: freeVideoErrorMessage(
                          error,
                          AppStrings.freeVideoLoadError,
                        ),
                        onRetry: () =>
                            ref.invalidate(videoLibraryControllerProvider),
                      ),
                      data: (result) => _VideoResults(
                        result: result,
                        onOpen: widget.onOpenFreeVideo,
                        onShowAll: () {
                          _search.clear();
                          filter.clear();
                        },
                        onLoadMore: ref
                            .read(videoLibraryControllerProvider.notifier)
                            .loadMore,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _CategoryFilters extends ConsumerWidget {
  const _CategoryFilters();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final categories = ref.watch(freeVideoCategoriesProvider);
    final selectedId = ref.watch(freeVideoFilterProvider).categoryId;
    final controller = ref.read(freeVideoFilterProvider.notifier);
    return categories.when(
      skipLoadingOnRefresh: false,
      loading: () => const LoadingSkeleton(height: AppSizes.touchMin),
      error: (error, _) => ErrorState(
        message: freeVideoErrorMessage(
          error,
          AppStrings.freeVideoCategoriesError,
        ),
        onRetry: () => ref.invalidate(freeVideoCategoriesProvider),
      ),
      data: (items) => SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            _CategoryChip(
              label: AppStrings.freeVideoAllCategories,
              selected: selectedId == null,
              select: () => controller.selectCategory(null),
            ),
            for (final item in items)
              _CategoryChip(
                label: item.name,
                selected: item.id == selectedId,
                select: () => controller.selectCategory(item.id),
              ),
          ],
        ),
      ),
    );
  }
}

class _CategoryChip extends StatelessWidget {
  const _CategoryChip({
    required this.label,
    required this.selected,
    required this.select,
  });

  final String label;
  final bool selected;
  final VoidCallback select;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(right: AppSpacing.sm),
    child: ChoiceChip(
      label: Text(label),
      selected: selected,
      onSelected: (_) => select(),
      selectedColor: AppColors.primary,
      backgroundColor: AppColors.surfaceAlt,
      showCheckmark: false,
      labelStyle: AppTypography.labelMd.copyWith(
        color: selected ? AppColors.textInverse : AppColors.textSecondary,
      ),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.pill),
        side: BorderSide(
          color: selected ? AppColors.primary : AppColors.divider,
        ),
      ),
    ),
  );
}

class _VideoResults extends StatelessWidget {
  const _VideoResults({
    required this.result,
    required this.onOpen,
    required this.onLoadMore,
    required this.onShowAll,
  });

  final FreeVideoResults result;
  final ValueChanged<FreeVideo>? onOpen;
  final VoidCallback onLoadMore;
  final VoidCallback onShowAll;

  @override
  Widget build(BuildContext context) {
    if (result.page.items.isEmpty && result.page.nextCursor == null) {
      return EmptyState(
        icon: Icons.video_library_outlined,
        title: AppStrings.freeVideoEmpty,
        description: AppStrings.freeVideoEmptyHelp,
        actionLabel: AppStrings.freeVideoShowAll,
        onAction: onShowAll,
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final video in result.page.items)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.md),
            child: _FreeVideoCard(
              video: video,
              onTap: onOpen == null ? null : () => onOpen!(video),
            ),
          ),
        if (result.loadingMore)
          const LoadingSkeleton(height: AppSizes.touchMin)
        else if (result.pageError case final error?)
          ErrorState(
            message: freeVideoErrorMessage(
              error,
              AppStrings.freeVideoPagingError,
            ),
            onRetry: onLoadMore,
          )
        else if (result.page.nextCursor != null)
          OutlinedButton(
            onPressed: onLoadMore,
            child: const Text(AppStrings.freeVideoLoadMore),
          ),
      ],
    );
  }
}

class _FreeVideoCard extends StatelessWidget {
  const _FreeVideoCard({required this.video, required this.onTap});

  static const _thumbnailWidth = 108.0;
  static const _thumbnailHeight = 64.0;

  final FreeVideo video;
  final VoidCallback? onTap;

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
              ClipRRect(
                borderRadius: BorderRadius.circular(AppRadius.input),
                child: SizedBox(
                  width: compact ? AppSizes.touchMin : _thumbnailWidth,
                  height: compact ? AppSizes.touchMin : _thumbnailHeight,
                  child: Image.network(
                    Uri.https(
                      'i.ytimg.com',
                      '/vi/${video.youtubeVideoId}/hqdefault.jpg',
                    ).toString(),
                    fit: BoxFit.cover,
                    excludeFromSemantics: true,
                    errorBuilder: (_, _, _) => const ColoredBox(
                      color: AppColors.secondary,
                      child: Icon(
                        Icons.play_circle_outline,
                        color: AppColors.primary,
                        size: AppSizes.featureIcon,
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(video.title, style: AppTypography.titleMd),
                    const SizedBox(height: AppSpacing.xs),
                    Wrap(
                      spacing: AppSpacing.sm,
                      runSpacing: AppSpacing.xs,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        StatusBadge(
                          label: video.category.name,
                          tone: StatusBadgeTone.mint,
                        ),
                        Text(
                          formatFreeVideoDuration(video.durationSeconds),
                          style: AppTypography.bodySm,
                        ),
                      ],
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
