import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/features/videos/data/free_video_repository.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/free_videos.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_detail_screen.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_display.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/free_video_playback.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/video_library_screen.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/loading_skeleton.dart';

import 'free_video_test_support.dart';

void main() {
  late FakeFreeVideos repo;
  final starts = <double>[];

  setUp(() {
    repo = FakeFreeVideos();
    starts.clear();
  });

  Widget app(Widget screen) => ProviderScope(
    overrides: [
      freeVideoRepositoryProvider.overrideWithValue(repo),
      freeVideoPlayerBuilderProvider.overrideWithValue((id, start) {
        expect(id, testVideo.youtubeVideoId);
        starts.add(start);
        return const SizedBox();
      }),
    ],
    child: MaterialApp(home: Scaffold(body: screen)),
  );

  test('FR-026 FR-030 formats durations and missing metadata', () {
    expect(formatFreeVideoDuration(null), '—');
    expect(formatFreeVideoDuration(0), '0:00');
    expect(formatFreeVideoDuration(65), '1:05');
    expect(formatFreeVideoDuration(3661), '1:01:01');
  });

  testWidgets(
    'FR-026 FR-028 FR-029 FR-033 library filters, preserves server order and pages without duplicates',
    (tester) async {
      await tester.pumpWidget(app(const VideoLibraryScreen()));
      expect(find.byType(LoadingSkeleton), findsWidgets);
      await tester.pumpAndSettle();
      final newest = find.text(testVideo.title);
      final nextNewest = find.text('Next newest');
      expect(
        tester.getTopLeft(newest).dy,
        lessThan(tester.getTopLeft(nextNewest).dy),
      );
      expect(find.text('1:05'), findsOneWidget);
      expect(find.text('1:01:01'), findsOneWidget);
      final thumbnail = tester.widget<Image>(find.byType(Image).first);
      expect(
        (thumbnail.image as NetworkImage).url,
        'https://i.ytimg.com/vi/sampleVid01/hqdefault.jpg',
      );
      expect(repo.categoryRequests, 1);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Breathwork'));
      await tester.pumpAndSettle();
      expect(repo.requests.last.categoryId, 'breath');
      final more = find.text(AppStrings.freeVideoLoadMore);
      await tester.ensureVisible(more);
      await tester.tap(more);
      await tester.pumpAndSettle();
      expect(repo.requests.last.cursor, 'next');
      expect(find.text('Older session'), findsOneWidget);
      expect(newest, findsOneWidget);
      expect(more, findsNothing);
    },
  );

  testWidgets(
    'FR-028 search debounces at 300 ms, ignores one character and shows empty results',
    (tester) async {
      await tester.pumpWidget(app(const VideoLibraryScreen()));
      await tester.pumpAndSettle();
      final search = find.byKey(const Key('video_search_input'));
      await tester.enterText(search, 'x');
      await tester.pump(const Duration(milliseconds: 300));
      expect(repo.requests, hasLength(1));
      await tester.enterText(search, 'mi');
      await tester.pump(const Duration(milliseconds: 299));
      expect(repo.requests, hasLength(1));
      await tester.enterText(search, 'missing');
      await tester.pump(const Duration(milliseconds: 299));
      expect(repo.requests, hasLength(1));
      await tester.pump(const Duration(milliseconds: 1));
      await tester.pumpAndSettle();
      expect(repo.requests.last.query, 'missing');
      expect(find.text(AppStrings.freeVideoEmpty), findsOneWidget);
      await tester.tap(find.text(AppStrings.freeVideoShowAll));
      await tester.pumpAndSettle();
      expect(repo.requests.last.query, isNull);
      expect(tester.widget<TextField>(search).controller!.text, isEmpty);
    },
  );

  testWidgets(
    'FR-028 FR-029 a previous filter cannot append an in-flight page',
    (tester) async {
      final firstFilterPage = Completer<FreeVideoPage>();
      repo.pendingPage = firstFilterPage.future;
      await tester.pumpWidget(app(const VideoLibraryScreen()));
      await tester.pumpAndSettle();
      final more = find.text(AppStrings.freeVideoLoadMore);
      await tester.ensureVisible(more);
      await tester.tap(more);
      await tester.pumpAndSettle();
      expect(repo.requests.last.cursor, 'next');

      final search = find.byKey(const Key('video_search_input'));
      await tester.ensureVisible(search);
      await tester.enterText(search, 'missing');
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();
      expect(find.text(AppStrings.freeVideoEmpty), findsOneWidget);

      firstFilterPage.complete(const FreeVideoPage(items: [testVideo]));
      await tester.pumpAndSettle();
      expect(find.text(AppStrings.freeVideoEmpty), findsOneWidget);
      expect(find.text(testVideo.title), findsNothing);
    },
  );

  for (final failure in [FreeVideoFailure.offline, FreeVideoFailure.failed]) {
    testWidgets('FR-026 library shows and retries ${failure.name}', (
      tester,
    ) async {
      repo.listFailure = failure;
      await tester.pumpWidget(app(const VideoLibraryScreen()));
      await tester.pumpAndSettle();
      expect(
        find.text(
          failure == FreeVideoFailure.offline
              ? AppStrings.offlineError
              : AppStrings.freeVideoLoadError,
        ),
        findsOneWidget,
      );
      repo.listFailure = null;
      await tester.tap(find.text(AppStrings.retry));
      await tester.pumpAndSettle();
      expect(find.text(testVideo.title), findsOneWidget);
    });
  }

  testWidgets(
    'FR-028 retries categories and preserves rows on paging failure',
    (tester) async {
      repo.categoryFailure = FreeVideoFailure.offline;
      repo.pagingFailure = FreeVideoFailure.failed;
      await tester.pumpWidget(app(const VideoLibraryScreen()));
      await tester.pumpAndSettle();
      repo.categoryFailure = null;
      await tester.tap(find.text(AppStrings.retry));
      await tester.pumpAndSettle();
      expect(
        find.widgetWithText(ChoiceChip, testCategory.name),
        findsOneWidget,
      );
      final more = find.text(AppStrings.freeVideoLoadMore);
      await tester.ensureVisible(more);
      await tester.tap(more);
      await tester.pumpAndSettle();
      expect(find.text(testVideo.title), findsOneWidget);
      repo.pagingFailure = null;
      final retry = find.text(AppStrings.retry);
      await tester.ensureVisible(retry);
      await tester.tap(retry);
      await tester.pumpAndSettle();
      expect(find.text('Older session'), findsOneWidget);
    },
  );

  testWidgets(
    'FR-030 FR-031 FR-032 FR-107 loads detail as plain text and cues each opening from zero',
    (tester) async {
      Widget detail() =>
          FreeVideoDetailScreen(videoId: testVideo.id, onUnavailable: () {});
      for (var opening = 0; opening < 2; opening++) {
        await tester.pumpWidget(app(detail()));
        await tester.pumpAndSettle();
        expect(find.text(testVideo.title), findsWidgets);
        expect(find.text(testCategory.name), findsOneWidget);
        expect(find.text('1:05'), findsOneWidget);
        expect(find.text(testDescription), findsOneWidget);
        await tester.pumpWidget(const SizedBox());
        await tester.pumpAndSettle();
      }
      expect(starts, [0, 0]);
      expect(repo.detailRequests, List.filled(2, testVideo.id));
      expect(repo.requests, isEmpty);
    },
  );

  testWidgets('FR-026 FR-030 unavailable detail reports 404 and returns', (
    tester,
  ) async {
    var returned = 0;
    await tester.pumpWidget(
      app(
        FreeVideoDetailScreen(
          videoId: 'missing',
          onUnavailable: () => returned++,
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(returned, 1);
    expect(starts, isEmpty);
  });

  testWidgets('FR-030 detail retries an offline request', (tester) async {
    repo.detailFailure = FreeVideoFailure.offline;
    await tester.pumpWidget(
      app(FreeVideoDetailScreen(videoId: testVideo.id, onUnavailable: () {})),
    );
    await tester.pumpAndSettle();
    expect(find.text(AppStrings.offlineError), findsOneWidget);
    repo.detailFailure = null;
    await tester.tap(find.text(AppStrings.retry));
    await tester.pumpAndSettle();
    expect(find.text(testDescription), findsOneWidget);
  });
}
