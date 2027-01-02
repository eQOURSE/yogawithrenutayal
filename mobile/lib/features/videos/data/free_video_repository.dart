import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/network/api_client.dart';
import 'package:yoga_with_renu_tayal/core/network/api_failure.dart';
import 'package:yoga_with_renu_tayal/features/auth/data/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/videos/data/free_video_dtos.dart';
import 'package:yoga_with_renu_tayal/features/videos/data/free_video_remote_source.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/free_videos.dart';

final freeVideoRepositoryProvider = Provider<FreeVideoRepository>((ref) {
  return RemoteFreeVideoRepository(ref.watch(authApiClientProvider));
});

final class RemoteFreeVideoRepository implements FreeVideoRepository {
  RemoteFreeVideoRepository(ApiClient api)
    : _source = FreeVideoRemoteSource(api);

  final FreeVideoRemoteSource _source;

  @override
  Future<FreeVideoPage> list({
    String? query,
    String? categoryId,
    String? cursor,
  }) => _read(
    () async => FreeVideoDtos.page(
      await _source.list(
        query: normalizeFreeVideoQuery(query),
        categoryId: categoryId,
        cursor: cursor,
      ),
    ),
  );

  @override
  Future<List<FreeVideoCategory>> categories() =>
      _read(() async => FreeVideoDtos.categories(await _source.categories()));

  @override
  Future<FreeVideoDetail> detail(String id) =>
      _read(() async => FreeVideoDtos.detail(await _source.detail(id)));

  Future<T> _read<T>(Future<T> Function() load) async {
    try {
      return await load();
    } on ApiException catch (error) {
      throw switch (error.failure.type) {
        ApiFailureType.network => FreeVideoFailure.offline,
        ApiFailureType.notFound => FreeVideoFailure.unavailable,
        _ => FreeVideoFailure.failed,
      };
    } on TypeError {
      throw FreeVideoFailure.failed;
    }
  }
}
