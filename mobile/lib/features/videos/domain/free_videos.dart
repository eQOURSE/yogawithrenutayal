final class FreeVideoCategory {
  const FreeVideoCategory({required this.id, required this.name});

  final String id;
  final String name;
}

final class FreeVideo {
  const FreeVideo({
    required this.id,
    required this.youtubeVideoId,
    required this.title,
    required this.category,
    this.durationSeconds,
  });

  final String id;
  final String youtubeVideoId;
  final String title;
  final FreeVideoCategory category;
  final int? durationSeconds;
}

final class FreeVideoDetail {
  const FreeVideoDetail({required this.video, required this.description});

  final FreeVideo video;
  final String description;
}

final class FreeVideoPage {
  const FreeVideoPage({required this.items, this.nextCursor});

  final List<FreeVideo> items;
  final String? nextCursor;
}

enum FreeVideoFailure implements Exception { unavailable, offline, failed }

abstract interface class FreeVideoRepository {
  Future<FreeVideoPage> list({
    String? query,
    String? categoryId,
    String? cursor,
  });

  Future<List<FreeVideoCategory>> categories();

  Future<FreeVideoDetail> detail(String id);
}

const freeVideoSearchMaxLength = 100;

String? normalizeFreeVideoQuery(String? input) {
  final query = input?.trim() ?? '';
  if (query.length < 2) return null;
  if (query.length <= freeVideoSearchMaxLength) return query;

  // The API counts UTF-16 code units. Keep a surrogate pair intact at the limit.
  final last = query.codeUnitAt(freeVideoSearchMaxLength - 1);
  final end = last >= 0xd800 && last <= 0xdbff
      ? freeVideoSearchMaxLength - 1
      : freeVideoSearchMaxLength;
  return query.substring(0, end).trimRight();
}
