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
import 'package:yoga_with_renu_tayal/shared/widgets/app_header.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/responsive_body.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/secondary_button.dart';

/// Video player supporting Portrait & Landscape layouts (`FR-012`–`FR-033`).
/// Paid premiere restricts controls to Play/Pause and fullscreen toggle;
/// free-library videos add seeking and playback speed.
class VideoPlayerScreen extends ConsumerWidget {
  const VideoPlayerScreen({
    super.key,
    required this.mode,
    this.video,
    this.onOpenChat,
  });

  final PlaybackMode mode;
  final FreeVideoItem? video;
  final VoidCallback? onOpenChat;

  String _formatDuration(int totalSeconds) {
    final minutes = (totalSeconds ~/ 60).toString().padLeft(2, '0');
    final seconds = (totalSeconds % 60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final player = videoPlayerControllerProvider((mode: mode, video: video));
    final playerState = ref.watch(player);
    final controller = ref.read(player.notifier);
    final isPremiere = mode == PlaybackMode.dailyPremiere;

    if (playerState.isLandscape) {
      return _LandscapePlayerView(
        state: playerState,
        isPremiere: isPremiere,
        formatDuration: _formatDuration,
        onTogglePlayPause: controller.togglePlayPause,
        onToggleMute: controller.toggleMute,
        onExitLandscape: controller.toggleLandscape,
        onSeek: controller.seekTo,
        onCycleSpeed: controller.cyclePlaybackSpeed,
        onOpenChat: onOpenChat,
      );
    }

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.neutral900,
        foregroundColor: AppColors.textInverse,
        toolbarHeight: AppHeader.heightFor(context),
        automaticallyImplyLeading: false,
        leading: const BackButton(),
        centerTitle: true,
        title: Text(
          isPremiere ? AppStrings.premiereSyncLabel : AppStrings.freeVideoLabel,
          textAlign: TextAlign.center,
          maxLines: 3,
          overflow: TextOverflow.ellipsis,
          style: AppTypography.labelMd.copyWith(color: AppColors.textInverse),
        ),
        actions: [
          IconButton(
            key: const Key('landscape_toggle_button'),
            icon: const Icon(Icons.fullscreen),
            tooltip: 'Landscape full screen',
            onPressed: controller.toggleLandscape,
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                color: AppColors.neutral900,
                child: SafeArea(
                  bottom: false,
                  child: Column(
                    children: [
                      // Constrained video area so content fits on small screens.
                      ConstrainedBox(
                        constraints: BoxConstraints(
                          maxHeight: MediaQuery.sizeOf(context).height * 0.42,
                        ),
                        child: AspectRatio(
                          aspectRatio: 16 / 9,
                          child: Container(
                            color: AppColors.neutral900,
                            child: Center(
                              child: Icon(
                                playerState.isPlaying
                                    ? Icons.self_improvement
                                    : Icons.pause_circle_outline,
                                color: AppColors.secondary,
                                size: 64,
                              ),
                            ),
                          ),
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.xl,
                          vertical: AppSpacing.md,
                        ),
                        child: Column(
                          children: [
                            Row(
                              children: [
                                Text(
                                  _formatDuration(playerState.positionSeconds),
                                  style: AppTypography.labelSm.copyWith(
                                    color: AppColors.secondary,
                                  ),
                                ),
                                const SizedBox(width: AppSpacing.sm),
                                Expanded(
                                  child: !isPremiere
                                      ? Slider(
                                          key: const Key('free_seek_slider'),
                                          value: playerState.positionSeconds
                                              .toDouble(),
                                          max: playerState.durationSeconds
                                              .toDouble(),
                                          activeColor: AppColors.tertiaryTeal,
                                          inactiveColor: AppColors.neutral700,
                                          onChanged: (v) =>
                                              controller.seekTo(v.round()),
                                        )
                                      : ClipRRect(
                                          borderRadius: BorderRadius.circular(
                                            AppRadius.pill,
                                          ),
                                          child: LinearProgressIndicator(
                                            value:
                                                playerState.positionSeconds /
                                                playerState.durationSeconds,
                                            minHeight: 4,
                                            backgroundColor:
                                                AppColors.neutral700,
                                            valueColor:
                                                const AlwaysStoppedAnimation<
                                                  Color
                                                >(AppColors.tertiaryTeal),
                                          ),
                                        ),
                                ),
                                const SizedBox(width: AppSpacing.sm),
                                Text(
                                  _formatDuration(playerState.durationSeconds),
                                  style: AppTypography.labelSm.copyWith(
                                    color: AppColors.secondary,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: AppSpacing.sm),
                            Wrap(
                              alignment: WrapAlignment.center,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              spacing: AppSpacing.md,
                              runSpacing: AppSpacing.xs,
                              children: [
                                IconButton(
                                  key: const Key('play_pause_button'),
                                  constraints: const BoxConstraints(
                                    minWidth: AppSizes.touchMin,
                                    minHeight: AppSizes.touchMin,
                                  ),
                                  style: IconButton.styleFrom(
                                    backgroundColor: AppColors.primaryPressed,
                                  ),
                                  icon: Icon(
                                    playerState.isPlaying
                                        ? Icons.pause
                                        : Icons.play_arrow,
                                    color: AppColors.textInverse,
                                  ),
                                  tooltip: playerState.isPlaying
                                      ? 'Pause'
                                      : 'Play',
                                  onPressed: controller.togglePlayPause,
                                ),
                                IconButton(
                                  constraints: const BoxConstraints(
                                    minWidth: AppSizes.touchMin,
                                    minHeight: AppSizes.touchMin,
                                  ),
                                  icon: Icon(
                                    playerState.isMuted
                                        ? Icons.volume_off_outlined
                                        : Icons.volume_up_outlined,
                                    color: AppColors.textInverse,
                                  ),
                                  tooltip: playerState.isMuted
                                      ? 'Unmute'
                                      : 'Mute',
                                  onPressed: controller.toggleMute,
                                ),
                                Text(
                                  playerState.qualityLabel,
                                  style: AppTypography.labelSm.copyWith(
                                    color: AppColors.secondary,
                                  ),
                                ),
                                if (!isPremiere)
                                  TextButton(
                                    key: const Key('playback_speed_button'),
                                    onPressed: controller.cyclePlaybackSpeed,
                                    child: Text(
                                      '${playerState.playbackSpeed}x',
                                      style: AppTypography.labelMd.copyWith(
                                        color: AppColors.secondary,
                                      ),
                                    ),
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
              ResponsiveBody(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(playerState.title, style: AppTypography.headlineMd),
                    const SizedBox(height: AppSpacing.xs),
                    Text(playerState.subtitle, style: AppTypography.bodyMd),
                    const SizedBox(height: AppSpacing.xl),
                    Container(
                      padding: const EdgeInsets.all(AppSpacing.lg),
                      decoration: BoxDecoration(
                        color: AppColors.surfaceHighlight,
                        borderRadius: BorderRadius.circular(AppRadius.card),
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.schedule_outlined,
                            color: AppColors.primary,
                          ),
                          const SizedBox(width: AppSpacing.md),
                          Expanded(
                            child: Text(
                              isPremiere
                                  ? '${AppStrings.midnightCutoffNote}\n${AppStrings.premiereControlsNote}'
                                  : AppStrings.freeLibraryNotice,
                              style: AppTypography.bodySm.copyWith(
                                color: AppColors.textPrimary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: AppSpacing.xxl),
                    SecondaryButton(
                      label: AppStrings.openInstructorChat,
                      icon: Icons.chat_bubble_outline,
                      onPressed: onOpenChat ?? () {},
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _LandscapePlayerView extends StatelessWidget {
  const _LandscapePlayerView({
    required this.state,
    required this.isPremiere,
    required this.formatDuration,
    required this.onTogglePlayPause,
    required this.onToggleMute,
    required this.onExitLandscape,
    required this.onSeek,
    required this.onCycleSpeed,
    this.onOpenChat,
  });

  final VideoPlayerState state;
  final bool isPremiere;
  final String Function(int) formatDuration;
  final VoidCallback onTogglePlayPause;
  final VoidCallback onToggleMute;
  final VoidCallback onExitLandscape;
  final ValueChanged<int> onSeek;
  final VoidCallback onCycleSpeed;
  final VoidCallback? onOpenChat;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.neutral900,
      body: SafeArea(
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xl),
              constraints: const BoxConstraints(
                minHeight: AppSizes.bottomNavMin,
              ),
              decoration: const BoxDecoration(
                border: Border(bottom: BorderSide(color: AppColors.neutral700)),
              ),
              child: Row(
                children: [
                  IconButton(
                    icon: const Icon(
                      Icons.arrow_back,
                      color: AppColors.textInverse,
                    ),
                    tooltip: AppStrings.backLabel,
                    onPressed: onExitLandscape,
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          state.title,
                          style: AppTypography.titleMd.copyWith(
                            color: AppColors.textInverse,
                          ),
                        ),
                        Text(
                          state.subtitle,
                          style: AppTypography.bodySm.copyWith(
                            color: AppColors.secondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (onOpenChat != null)
                    TextButton.icon(
                      onPressed: onOpenChat,
                      icon: const Icon(
                        Icons.chat_bubble_outline,
                        color: AppColors.textInverse,
                      ),
                      label: Text(
                        AppStrings.shortcutChat,
                        style: AppTypography.labelMd.copyWith(
                          color: AppColors.textInverse,
                        ),
                      ),
                    ),
                ],
              ),
            ),
            const Expanded(
              child: Center(
                child: Icon(
                  Icons.self_improvement,
                  color: AppColors.secondary,
                  size: 96,
                ),
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.xl,
                vertical: AppSpacing.md,
              ),
              decoration: const BoxDecoration(
                border: Border(top: BorderSide(color: AppColors.neutral700)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      Text(
                        formatDuration(state.positionSeconds),
                        style: AppTypography.labelSm.copyWith(
                          color: AppColors.secondary,
                        ),
                      ),
                      const SizedBox(width: AppSpacing.md),
                      Expanded(
                        child: !isPremiere
                            ? Slider(
                                key: const Key('free_seek_slider'),
                                value: state.positionSeconds.toDouble(),
                                max: state.durationSeconds.toDouble(),
                                activeColor: AppColors.tertiaryTeal,
                                inactiveColor: AppColors.neutral700,
                                onChanged: (v) => onSeek(v.round()),
                              )
                            : ClipRRect(
                                borderRadius: BorderRadius.circular(
                                  AppRadius.pill,
                                ),
                                child: LinearProgressIndicator(
                                  value:
                                      state.positionSeconds /
                                      state.durationSeconds,
                                  minHeight: 6,
                                  backgroundColor: AppColors.neutral700,
                                  valueColor:
                                      const AlwaysStoppedAnimation<Color>(
                                        AppColors.tertiaryTeal,
                                      ),
                                ),
                              ),
                      ),
                      const SizedBox(width: AppSpacing.md),
                      Text(
                        formatDuration(state.durationSeconds),
                        style: AppTypography.labelSm.copyWith(
                          color: AppColors.secondary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          IconButton(
                            key: const Key('play_pause_button'),
                            onPressed: onTogglePlayPause,
                            style: IconButton.styleFrom(
                              backgroundColor: AppColors.primaryPressed,
                            ),
                            icon: Icon(
                              state.isPlaying ? Icons.pause : Icons.play_arrow,
                              color: AppColors.textInverse,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          IconButton(
                            onPressed: onToggleMute,
                            icon: Icon(
                              state.isMuted
                                  ? Icons.volume_off_outlined
                                  : Icons.volume_up_outlined,
                              color: AppColors.textInverse,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          Text(
                            state.qualityLabel,
                            style: AppTypography.labelMd.copyWith(
                              color: AppColors.secondary,
                            ),
                          ),
                        ],
                      ),
                      Row(
                        children: [
                          if (!isPremiere)
                            TextButton(
                              key: const Key('playback_speed_button'),
                              onPressed: onCycleSpeed,
                              child: Text(
                                '${state.playbackSpeed}x',
                                style: AppTypography.labelMd.copyWith(
                                  color: AppColors.secondary,
                                ),
                              ),
                            ),
                          IconButton(
                            key: const Key('landscape_toggle_button'),
                            onPressed: onExitLandscape,
                            icon: const Icon(
                              Icons.fullscreen_exit,
                              color: AppColors.textInverse,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
