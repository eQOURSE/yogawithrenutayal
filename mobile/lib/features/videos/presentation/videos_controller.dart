import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/video_models.dart';

/// Controller for Daily Premiere & Free Video playback controls (`FR-012`–`FR-033`).
class VideoPlayerController extends Notifier<VideoPlayerState> {
  VideoPlayerController(({PlaybackMode mode, FreeVideoItem? video}) input)
    : _mode = input.mode,
      _video = input.video;

  final PlaybackMode _mode;
  final FreeVideoItem? _video;

  @override
  VideoPlayerState build() {
    if (_mode == PlaybackMode.dailyPremiere) {
      return const VideoPlayerState(
        mode: PlaybackMode.dailyPremiere,
        title: 'Morning Vinyasa Flow',
        subtitle: 'Led by Renu Tayal • Shoulder & Spine Mobility',
      );
    }

    final video = _video;
    return VideoPlayerState(
      mode: PlaybackMode.freeLibrary,
      title: video?.title ?? 'Morning Sun Salutations',
      subtitle: video == null
          ? 'Led by Renu Tayal • Free library'
          : 'Led by ${video.instructorName} • ${video.difficulty}',
      positionSeconds: 0,
      durationSeconds: Duration(minutes: video?.durationMinutes ?? 20)
          .inSeconds,
    );
  }

  void togglePlayPause() {
    state = state.copyWith(isPlaying: !state.isPlaying);
  }

  void toggleMute() {
    state = state.copyWith(isMuted: !state.isMuted);
  }

  void toggleLandscape() {
    state = state.copyWith(isLandscape: !state.isLandscape);
  }

  void seekTo(int seconds) {
    if (!state.canSeek) return;
    state = state.copyWith(
      positionSeconds: seconds.clamp(0, state.durationSeconds),
    );
  }

  void cyclePlaybackSpeed() {
    if (!state.canAdjustSpeed) return;
    final next = switch (state.playbackSpeed) {
      1.0 => 1.25,
      1.25 => 1.5,
      _ => 1.0,
    };
    state = state.copyWith(playbackSpeed: next);
  }
}

final videoPlayerControllerProvider = NotifierProvider.autoDispose
    .family<
      VideoPlayerController,
      VideoPlayerState,
      ({PlaybackMode mode, FreeVideoItem? video})
    >(VideoPlayerController.new);
