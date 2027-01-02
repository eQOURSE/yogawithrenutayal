import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/free_videos.dart';

String formatFreeVideoDuration(int? durationSeconds) {
  if (durationSeconds == null) return AppStrings.freeVideoDurationMissing;
  final hours = durationSeconds ~/ 3600;
  final minutes = (durationSeconds ~/ 60) % 60;
  final seconds = (durationSeconds % 60).toString().padLeft(2, '0');
  if (hours == 0) return '$minutes:$seconds';
  return '$hours:${minutes.toString().padLeft(2, '0')}:$seconds';
}

String freeVideoErrorMessage(Object? error, String fallback) =>
    error == FreeVideoFailure.offline ? AppStrings.offlineError : fallback;
