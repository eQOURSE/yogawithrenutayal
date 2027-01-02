import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/features/videos/data/free_video_repository.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/free_videos.dart';

typedef FreeVideoFilter = ({String? categoryId, String? query});

final freeVideoFilterProvider =
    NotifierProvider.autoDispose<FreeVideoFilterController, FreeVideoFilter>(
      FreeVideoFilterController.new,
    );

class FreeVideoFilterController extends Notifier<FreeVideoFilter> {
  Timer? _searchDebounce;

  @override
  FreeVideoFilter build() {
    ref.onDispose(() => _searchDebounce?.cancel());
    return (categoryId: null, query: null);
  }

  void search(String input) {
    _searchDebounce?.cancel();
    final query = normalizeFreeVideoQuery(input);
    if (state.query == query) return;
    _searchDebounce = Timer(const Duration(milliseconds: 300), () {
      state = (categoryId: state.categoryId, query: query);
    });
  }

  void selectCategory(String? id) {
    if (state.categoryId == id) return;
    state = (categoryId: id, query: state.query);
  }

  void clear() {
    _searchDebounce?.cancel();
    state = (categoryId: null, query: null);
  }
}

final class FreeVideoResults {
  const FreeVideoResults(this.page, {this.loadingMore = false, this.pageError});

  final FreeVideoPage page;
  final bool loadingMore;
  final Object? pageError;
}

final videoLibraryControllerProvider =
    AsyncNotifierProvider.autoDispose<VideoLibraryController, FreeVideoResults>(
      VideoLibraryController.new,
      retry: (_, _) => null,
    );

class VideoLibraryController extends AsyncNotifier<FreeVideoResults> {
  @override
  Future<FreeVideoResults> build() async {
    final filter = ref.watch(freeVideoFilterProvider);
    final repository = ref.watch(freeVideoRepositoryProvider);
    final page = await repository.list(
      categoryId: filter.categoryId,
      query: filter.query,
    );
    return FreeVideoResults(page);
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    final cursor = current?.page.nextCursor;
    if (current == null || current.loadingMore || cursor == null) return;

    final requestRef = ref;
    final filter = requestRef.read(freeVideoFilterProvider);
    final repository = requestRef.read(freeVideoRepositoryProvider);
    state = AsyncData(FreeVideoResults(current.page, loadingMore: true));

    try {
      final next = await repository.list(
        categoryId: filter.categoryId,
        query: filter.query,
        cursor: cursor,
      );
      if (!requestRef.mounted) return;
      final items = [...current.page.items];
      final seen = items.map((video) => video.id).toSet();
      items.addAll(next.items.where((video) => seen.add(video.id)));
      state = AsyncData(
        FreeVideoResults(
          FreeVideoPage(
            items: List.unmodifiable(items),
            nextCursor: next.nextCursor,
          ),
        ),
      );
    } on FreeVideoFailure catch (error) {
      if (!requestRef.mounted) return;
      state = AsyncData(FreeVideoResults(current.page, pageError: error));
    }
  }
}

final freeVideoCategoriesProvider =
    FutureProvider.autoDispose<List<FreeVideoCategory>>(
      (ref) => ref.watch(freeVideoRepositoryProvider).categories(),
      retry: (_, _) => null,
    );

final freeVideoDetailProvider = FutureProvider.autoDispose
    .family<FreeVideoDetail, String>(
      (ref, id) => ref.watch(freeVideoRepositoryProvider).detail(id),
      retry: (_, _) => null,
    );
