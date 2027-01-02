/// Distinguishes paid daily premiere playback (`FR-012`–`FR-025`) from
/// free on-demand library playback (`FR-026`–`FR-033`).
enum PlaybackMode { dailyPremiere, freeLibrary }

/// Pure-Dart model for a free library video (`FR-026`–`FR-033`, `FR-094`).
class FreeVideoItem {
  const FreeVideoItem({
    required this.id,
    required this.title,
    required this.description,
    required this.category,
    required this.difficulty,
    required this.durationMinutes,
    required this.instructorName,
    required this.publishedOrder,
  });

  final String id;
  final String title;
  final String description;
  final String category;
  final String difficulty;
  final int durationMinutes;
  final String instructorName;
  final int publishedOrder;
}

/// Pure-Dart playback state for Portrait & Landscape Video Player.
class VideoPlayerState {
  const VideoPlayerState({
    required this.mode,
    required this.title,
    required this.subtitle,
    this.isPlaying = true,
    this.isMuted = false,
    this.isLandscape = false,
    this.positionSeconds = 1122,
    this.durationSeconds = 2700,
    this.playbackSpeed = 1.0,
    this.qualityLabel = '1080p HD',
  });

  final PlaybackMode mode;
  final String title;
  final String subtitle;
  final bool isPlaying;
  final bool isMuted;
  final bool isLandscape;
  final int positionSeconds;
  final int durationSeconds;
  final double playbackSpeed;
  final String qualityLabel;

  bool get canSeek => mode == PlaybackMode.freeLibrary;
  bool get canAdjustSpeed => mode == PlaybackMode.freeLibrary;

  VideoPlayerState copyWith({
    PlaybackMode? mode,
    String? title,
    String? subtitle,
    bool? isPlaying,
    bool? isMuted,
    bool? isLandscape,
    int? positionSeconds,
    int? durationSeconds,
    double? playbackSpeed,
    String? qualityLabel,
  }) {
    return VideoPlayerState(
      mode: mode ?? this.mode,
      title: title ?? this.title,
      subtitle: subtitle ?? this.subtitle,
      isPlaying: isPlaying ?? this.isPlaying,
      isMuted: isMuted ?? this.isMuted,
      isLandscape: isLandscape ?? this.isLandscape,
      positionSeconds: positionSeconds ?? this.positionSeconds,
      durationSeconds: durationSeconds ?? this.durationSeconds,
      playbackSpeed: playbackSpeed ?? this.playbackSpeed,
      qualityLabel: qualityLabel ?? this.qualityLabel,
    );
  }
}
