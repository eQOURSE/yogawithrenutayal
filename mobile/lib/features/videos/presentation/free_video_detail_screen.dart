import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_spacing.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_typography.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/free_videos.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_controllers.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_display.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_playback.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/error_state.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/loading_skeleton.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';

class FreeVideoDetailScreen extends ConsumerWidget {
  const FreeVideoDetailScreen({
    super.key,
    required this.videoId,
    required this.onUnavailable,
  });

  final String videoId;
  final VoidCallback onUnavailable;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = freeVideoDetailProvider(videoId);
    final detail = ref.watch(provider);
    ref.listen(provider, (_, next) {
      if (next.error != FreeVideoFailure.unavailable) return;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!context.mounted || ModalRoute.of(context)?.isCurrent != true) {
          return;
        }
        onUnavailable();
      });
    });

    return Scaffold(
      appBar: AppBar(title: const Text(AppStrings.freeLibraryTitle)),
      body: SafeArea(
        child: SingleChildScrollView(
          child: ResponsiveBody(
            child: detail.when(
              skipLoadingOnRefresh: false,
              loading: () => const LoadingSkeleton(height: AppSpacing.xxl),
              error: (error, _) => error == FreeVideoFailure.unavailable
                  ? const SizedBox.shrink()
                  : ErrorState(
                      message: freeVideoErrorMessage(
                        error,
                        AppStrings.freeVideoDetailError,
                      ),
                      onRetry: () => ref.invalidate(provider),
                    ),
              data: (value) => _FreeVideoContent(detail: value),
            ),
          ),
        ),
      ),
    );
  }
}

class _FreeVideoContent extends ConsumerWidget {
  const _FreeVideoContent({required this.detail});

  final FreeVideoDetail detail;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final video = detail.video;
    final player = ref.watch(freeVideoPlayerBuilderProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        player(video.youtubeVideoId, 0),
        const SizedBox(height: AppSpacing.lg),
        Text(video.title, style: AppTypography.titleLg),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.md,
          runSpacing: AppSpacing.xs,
          children: [
            Text(video.category.name, style: AppTypography.bodyMd),
            Text(
              formatFreeVideoDuration(video.durationSeconds),
              style: AppTypography.bodyMd,
            ),
          ],
        ),
        if (detail.description.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.md),
          Text(detail.description, style: AppTypography.bodyMd),
        ],
      ],
    );
  }
}
