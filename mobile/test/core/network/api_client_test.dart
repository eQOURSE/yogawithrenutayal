import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/network/api_client.dart';
import 'package:yoga_with_renu_tayal/core/network/api_failure.dart';

class _Adapter implements HttpClientAdapter {
  _Adapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions) handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => handler(options);

  @override
  void close({bool force = false}) {}
}

class _LogCapture implements ApiLogger {
  final entries = <String>[];

  @override
  void debug({required String method, required String path, int? status}) {
    entries.add('$method $path ${status ?? ''}');
  }
}

ResponseBody _json(
  int status,
  Object body, {
  Map<String, List<String>>? headers,
}) => ResponseBody.fromString(
  body is String ? body : jsonEncode(body),
  status,
  headers: headers,
);

void main() {
  test(
    'FR-001 attaches request id and auth headers only for a session',
    () async {
      final seen = <RequestOptions>[];
      final client = ApiClient.forTest(
        baseUrl: 'https://api.example',
        requestIdGenerator: () => 'request-1',
        sessionToken: () async => 'session-token',
        firebaseIdToken: () async => 'firebase-token',
        adapter: _Adapter((options) async {
          seen.add(options);
          return _json(200, {'ok': true});
        }),
      );
      await client.get('/health');
      expect(seen.single.headers['X-Request-Id'], 'request-1');
      expect(seen.single.headers['Authorization'], 'Bearer session-token');
      expect(seen.single.headers['X-Firebase-Token'], 'firebase-token');

      final noSession = ApiClient.forTest(
        baseUrl: 'https://api.example',
        requestIdGenerator: () => 'request-2',
        adapter: _Adapter((options) async {
          seen.add(options);
          return _json(200, {'ok': true});
        }),
      );
      await noSession.get('/health');
      expect(seen.last.headers['X-Request-Id'], 'request-2');
      expect(seen.last.headers.containsKey('Authorization'), isFalse);
      expect(seen.last.headers.containsKey('X-Firebase-Token'), isFalse);
    },
  );

  test('FR-001 maps HTTP statuses and Retry-After', () async {
    for (final entry in <({int status, ApiFailureType type, String? code})>[
      (status: 401, type: ApiFailureType.unauthorized, code: null),
      (status: 400, type: ApiFailureType.validation, code: 'VALIDATION_FAILED'),
      (
        status: 403,
        type: ApiFailureType.forbidden,
        code: 'STUDENT_ACCESS_DENIED',
      ),
      (status: 404, type: ApiFailureType.notFound, code: null),
      (status: 409, type: ApiFailureType.conflict, code: null),
      (status: 422, type: ApiFailureType.validation, code: 'VALIDATION_FAILED'),
      (status: 500, type: ApiFailureType.server, code: null),
      (status: 418, type: ApiFailureType.unknown, code: null),
    ]) {
      final client = ApiClient.forTest(
        baseUrl: 'https://api.example',
        adapter: _Adapter(
          (_) async => _json(entry.status, {
            'error': {'code': entry.code ?? 'UNKNOWN_CODE'},
          }),
        ),
      );
      expect(
        () => client.get('/status'),
        throwsA(
          isA<ApiException>().having((e) => e.failure.type, 'type', entry.type),
        ),
      );
    }

    final client = ApiClient.forTest(
      baseUrl: 'https://api.example',
      adapter: _Adapter(
        (_) async => _json(
          429,
          {
            'error': {'code': 'RATE_LIMITED'},
          },
          headers: {
            'retry-after': ['17'],
          },
        ),
      ),
    );
    await expectLater(
      () => client.get('/status'),
      throwsA(
        isA<ApiException>().having(
          (e) => e.failure.retryAfterSeconds,
          'retryAfterSeconds',
          17,
        ),
      ),
    );
  });

  test(
    'FR-001 maps timeout to network and emits session-ended events',
    () async {
      final events = <SessionEndedReason>[];
      final client = ApiClient.forTest(
        baseUrl: 'https://api.example',
        adapter: _Adapter(
          (_) async => _json(403, {
            'error': {'code': 'STUDENT_PENDING_DELETION'},
          }),
        ),
      );
      final subscription = client.sessionEnded.listen(events.add);
      await expectLater(
        () => client.get('/status'),
        throwsA(isA<ApiException>()),
      );
      await Future<void>.delayed(Duration.zero);
      expect(events, [SessionEndedReason.pendingDeletion]);
      await subscription.cancel();

      final timeoutClient = ApiClient.forTest(
        baseUrl: 'https://api.example',
        adapter: _Adapter(
          (_) async => throw DioException(
            requestOptions: RequestOptions(path: '/timeout'),
            type: DioExceptionType.connectionTimeout,
          ),
        ),
      );
      expect(
        () => timeoutClient.get('/timeout'),
        throwsA(
          isA<ApiException>().having(
            (e) => e.failure.type,
            'type',
            ApiFailureType.network,
          ),
        ),
      );
    },
  );

  test('FR-001 debug logging contains no sensitive request data', () async {
    final logger = _LogCapture();
    final client = ApiClient.forTest(
      baseUrl: 'https://api.example',
      logger: logger,
      sessionToken: () async => 'secret-session',
      firebaseIdToken: () async => 'secret-firebase',
      adapter: _Adapter((_) async => _json(200, {'phone': '+919999999999'})),
    );
    await client.get('/students/me');
    expect(logger.entries.join(), isNot(contains('secret')));
    expect(logger.entries.join(), isNot(contains('9999999999')));
  });

  test(
    'FR-001 non-JSON error bodies map by status without parser failure',
    () async {
      final client = ApiClient.forTest(
        baseUrl: 'https://api.example',
        adapter: _Adapter(
          (_) async => _json(403, '<html>access denied</html>'),
        ),
      );

      expect(
        () => client.get('/status'),
        throwsA(
          isA<ApiException>().having(
            (error) => error.failure.type,
            'type',
            ApiFailureType.forbidden,
          ),
        ),
      );
    },
  );

  test(
    'FR-001 session-invalid and access-denied codes emit canonical events',
    () async {
      for (final entry in <({String code, SessionEndedReason reason})>[
        (
          code: 'STUDENT_SESSION_INVALID',
          reason: SessionEndedReason.sessionInvalid,
        ),
        (
          code: 'STUDENT_ACCESS_DENIED',
          reason: SessionEndedReason.accessDenied,
        ),
        (
          code: 'STUDENT_PENDING_DELETION',
          reason: SessionEndedReason.pendingDeletion,
        ),
      ]) {
        final client = ApiClient.forTest(
          baseUrl: 'https://api.example',
          adapter: _Adapter(
            (_) async => _json(403, {
              'error': {'code': entry.code},
            }),
          ),
        );
        final events = <SessionEndedReason>[];
        final subscription = client.sessionEnded.listen(events.add);
        await expectLater(
          () => client.get('/status'),
          throwsA(isA<ApiException>()),
        );
        await Future<void>.delayed(Duration.zero);
        expect(events, [entry.reason]);
        await subscription.cancel();
      }
    },
  );
}
