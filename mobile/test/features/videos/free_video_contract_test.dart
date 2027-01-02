import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/network/api_client.dart';
import 'package:yoga_with_renu_tayal/features/videos/data/free_video_repository.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/free_videos.dart';

const category = {'id': 'breath', 'name': 'Breathwork'};
const item = {
  'id': 'video-1',
  'youtubeVideoId': 'sampleVid01',
  'title': 'Morning breathing',
  'category': category,
  'durationSeconds': 65,
};
const itemWithoutDuration = {
  'id': 'video-2',
  'youtubeVideoId': 'sampleVid02',
  'title': 'Evening breathing',
  'category': category,
};

void main() {
  late _Adapter adapter;
  late RemoteFreeVideoRepository repository;

  setUp(() {
    adapter = _Adapter();
    final api = ApiClient.forTest(
      baseUrl: 'https://api.example',
      sessionToken: () async => 'test-session',
      firebaseIdToken: () async => 'test-identity',
      adapter: adapter,
    );
    addTearDown(api.dispose);
    repository = RemoteFreeVideoRepository(api);
  });

  test(
    'FR-026 FR-028 FR-029 FR-033 list follows the OpenAPI contract',
    () async {
      adapter.body = {
        'items': [item, itemWithoutDuration],
        'nextCursor': 'next',
      };
      final page = await repository.list(query: ' x ');
      expect(adapter.request.uri.path, '/v1/free-videos');
      expect(adapter.request.uri.queryParameters, {'limit': '20'});
      expect(adapter.request.headers['Authorization'], 'Bearer test-session');
      expect(adapter.request.headers['X-Firebase-Token'], 'test-identity');
      expect(page.items.map((video) => video.id), ['video-1', 'video-2']);
      expect(page.items.first.youtubeVideoId, item['youtubeVideoId']);
      expect(page.items.first.durationSeconds, 65);
      expect(page.items.last.durationSeconds, isNull);
      expect(page.nextCursor, 'next');

      adapter.body = {
        'items': [itemWithoutDuration],
      };
      final last = await repository.list(
        query: ' breathing ',
        categoryId: 'breath',
        cursor: 'next',
      );
      expect(adapter.request.uri.queryParameters, {
        'limit': '20',
        'q': 'breathing',
        'categoryId': 'breath',
        'cursor': 'next',
      });
      expect(last.nextCursor, isNull);
      await repository.list(query: List.filled(101, 'x').join());
      expect(adapter.request.uri.queryParameters['q'], hasLength(100));
    },
  );

  test('FR-028 categories are an array of id and name objects', () async {
    adapter.body = [category];
    final categories = await repository.categories();
    expect(adapter.request.uri.path, '/v1/free-videos/categories');
    expect(adapter.request.uri.queryParameters, isEmpty);
    expect(categories.single.id, 'breath');
    expect(categories.single.name, 'Breathwork');
  });

  test('FR-026 FR-030 detail adds plain description and maps 404', () async {
    adapter.body = {...item, 'description': 'One\nTwo'};
    final detail = await repository.detail('video-1');
    expect(adapter.request.uri.path, '/v1/free-videos/video-1');
    expect(adapter.request.uri.queryParameters, isEmpty);
    expect(detail.video.category.name, 'Breathwork');
    expect(detail.description, 'One\nTwo');

    adapter.status = 404;
    adapter.body = {
      'error': {'code': 'NOT_FOUND', 'message': 'Free video not found'},
    };
    await expectLater(
      repository.detail('missing'),
      throwsA(FreeVideoFailure.unavailable),
    );
  });

  test('FR-026 server and connection failures have distinct states', () async {
    adapter.status = 503;
    adapter.body = {
      'error': {'code': 'UNAVAILABLE', 'message': 'Service unavailable'},
    };
    await expectLater(repository.list(), throwsA(FreeVideoFailure.failed));
    adapter.offline = true;
    await expectLater(
      repository.categories(),
      throwsA(FreeVideoFailure.offline),
    );
  });
}

class _Adapter implements HttpClientAdapter {
  late RequestOptions request;
  int status = 200;
  Object? body;
  bool offline = false;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    request = options;
    expect(options.method, 'GET');
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'test',
      );
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}
