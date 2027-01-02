import 'package:yoga_with_renu_tayal/features/videos/domain/free_videos.dart';

typedef _Json = Map<String, dynamic>;

abstract final class FreeVideoDtos {
  static FreeVideoPage page(Map<String, dynamic> json) => FreeVideoPage(
    items: List.unmodifiable((json['items'] as List).cast<_Json>().map(_video)),
    nextCursor: json['nextCursor'] as String?,
  );

  static List<FreeVideoCategory> categories(List<dynamic> json) =>
      List.unmodifiable(json.cast<_Json>().map(_category));

  static FreeVideoDetail detail(Map<String, dynamic> json) => FreeVideoDetail(
    video: _video(json),
    description: json['description'] as String,
  );

  static FreeVideo _video(_Json json) => FreeVideo(
    id: json['id'] as String,
    youtubeVideoId: json['youtubeVideoId'] as String,
    title: json['title'] as String,
    category: _category(json['category'] as _Json),
    durationSeconds: json['durationSeconds'] as int?,
  );

  static FreeVideoCategory _category(_Json json) =>
      FreeVideoCategory(id: json['id'] as String, name: json['name'] as String);
}
