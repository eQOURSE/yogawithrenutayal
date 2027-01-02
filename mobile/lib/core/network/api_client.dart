import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:yoga_with_renu_tayal/core/config/app_config.dart';
import 'package:yoga_with_renu_tayal/core/network/api_failure.dart';

enum SessionEndedReason { sessionInvalid, accessDenied, pendingDeletion }

typedef SessionTokenProvider = Future<String?> Function();
typedef IdTokenProvider = Future<String?> Function();
typedef RequestIdGenerator = String Function();

abstract interface class ApiLogger {
  void debug({required String method, required String path, int? status});
}

final class NoopApiLogger implements ApiLogger {
  const NoopApiLogger();

  @override
  void debug({required String method, required String path, int? status}) {}
}

final class DebugApiLogger implements ApiLogger {
  const DebugApiLogger();

  @override
  void debug({required String method, required String path, int? status}) {
    assert(() {
      // Deliberately excludes headers, bodies, tokens, and user data.
      // ignore: avoid_print
      print('API ${method.toUpperCase()} $path ${status ?? ''}'.trim());
      return true;
    }());
  }
}

final class ApiClient {
  factory ApiClient.fromConfig(
    AppConfig config, {
    SessionTokenProvider? sessionToken,
    IdTokenProvider? firebaseIdToken,
    RequestIdGenerator? requestIdGenerator,
    ApiLogger? logger,
  }) => ApiClient(
    baseUrl: config.apiBaseUrl,
    sessionToken: sessionToken,
    firebaseIdToken: firebaseIdToken,
    requestIdGenerator: requestIdGenerator,
    logger: logger,
  );

  ApiClient({
    required String baseUrl,
    SessionTokenProvider? sessionToken,
    IdTokenProvider? firebaseIdToken,
    RequestIdGenerator? requestIdGenerator,
    ApiLogger? logger,
    Dio? dio,
  }) : this._(
         dio ?? Dio(_options(baseUrl)),
         sessionToken ?? (() async => null),
         firebaseIdToken ?? (() async => null),
         requestIdGenerator ?? _uuid,
         logger ?? const NoopApiLogger(),
       );

  ApiClient._(
    this._dio,
    this._sessionToken,
    this._firebaseIdToken,
    this._requestIdGenerator,
    this._logger,
  ) {
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          options.headers['X-Request-Id'] = _requestIdGenerator();
          final session = await _sessionToken();
          if (session != null && session.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $session';
            final firebaseToken = await _firebaseIdToken();
            if (firebaseToken != null && firebaseToken.isNotEmpty) {
              options.headers['X-Firebase-Token'] = firebaseToken;
            }
          }
          handler.next(options);
        },
        onResponse: (response, handler) {
          _logger.debug(
            method: response.requestOptions.method,
            path: response.requestOptions.path,
            status: response.statusCode,
          );
          handler.next(response);
        },
        onError: (error, handler) {
          _logger.debug(
            method: error.requestOptions.method,
            path: error.requestOptions.path,
            status: error.response?.statusCode,
          );
          handler.next(error);
        },
      ),
    );
  }

  factory ApiClient.forTest({
    required String baseUrl,
    SessionTokenProvider? sessionToken,
    IdTokenProvider? firebaseIdToken,
    RequestIdGenerator? requestIdGenerator,
    ApiLogger? logger,
    required HttpClientAdapter adapter,
  }) {
    final dio = Dio(_options(baseUrl))..httpClientAdapter = adapter;
    return ApiClient._(
      dio,
      sessionToken ?? (() async => null),
      firebaseIdToken ?? (() async => null),
      requestIdGenerator ?? _uuid,
      logger ?? const NoopApiLogger(),
    );
  }

  final Dio _dio;
  final SessionTokenProvider _sessionToken;
  final IdTokenProvider _firebaseIdToken;
  final RequestIdGenerator _requestIdGenerator;
  final ApiLogger _logger;
  final _sessionEndedController =
      StreamController<SessionEndedReason>.broadcast();

  Stream<SessionEndedReason> get sessionEnded => _sessionEndedController.stream;

  Future<Response<T>> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
  }) => _send<T>(() => _dio.get<T>(path, queryParameters: queryParameters));

  Future<Response<T>> post<T>(String path, {Object? data}) =>
      _send<T>(() => _dio.post<T>(path, data: data));

  Future<Response<T>> patch<T>(String path, {Object? data}) =>
      _send<T>(() => _dio.patch<T>(path, data: data));

  Future<Response<T>> delete<T>(String path) =>
      _send<T>(() => _dio.delete<T>(path));

  Future<Response<T>> _send<T>(Future<Response<T>> Function() request) async {
    try {
      return await request();
    } on DioException catch (error) {
      final failure = _mapFailure(error);
      final reason = _sessionEndedReason(failure);
      if (reason != null) _sessionEndedController.add(reason);
      throw ApiException(failure);
    }
  }

  ApiFailure _mapFailure(DioException error) {
    final status = error.response?.statusCode;
    if (status == null ||
        {
          DioExceptionType.connectionError,
          DioExceptionType.connectionTimeout,
          DioExceptionType.receiveTimeout,
          DioExceptionType.sendTimeout,
        }.contains(error.type)) {
      return const ApiFailure(type: ApiFailureType.network);
    }
    final rawPayload = error.response?.data;
    Object? payload;
    if (rawPayload is String) {
      try {
        payload = jsonDecode(rawPayload);
      } on FormatException {
        payload = null;
      }
    } else {
      payload = rawPayload;
    }
    final rawCode = payload is Map
        ? (payload['error'] is Map ? payload['error']['code'] : payload['code'])
        : null;
    final backendCode = rawCode is String ? rawCode : null;
    final known = _knownCode(backendCode);
    final type = switch (status) {
      401 => ApiFailureType.unauthorized,
      403 => ApiFailureType.forbidden,
      404 => ApiFailureType.notFound,
      409 => ApiFailureType.conflict,
      400 || 422 => ApiFailureType.validation,
      429 => ApiFailureType.rateLimited,
      >= 500 => ApiFailureType.server,
      _ => ApiFailureType.unknown,
    };
    final retry = type == ApiFailureType.rateLimited
        ? int.tryParse(error.response?.headers.value('retry-after') ?? '')
        : null;
    return ApiFailure(
      type: type,
      backendCode: backendCode,
      knownCode: known,
      retryAfterSeconds: retry,
      details: payload is Map && payload['error'] is Map
          ? payload['error']['details']
          : null,
    );
  }

  KnownApiCode _knownCode(String? code) => switch (code) {
    'STUDENT_SESSION_INVALID' => KnownApiCode.studentSessionInvalid,
    'STUDENT_ACCESS_DENIED' => KnownApiCode.studentAccessDenied,
    'STUDENT_PENDING_DELETION' => KnownApiCode.studentPendingDeletion,
    'STUDENT_NOT_REGISTERED' => KnownApiCode.studentNotRegistered,
    'STUDENT_ALREADY_REGISTERED' => KnownApiCode.studentAlreadyRegistered,
    'VALIDATION_FAILED' => KnownApiCode.validationFailed,
    'RATE_LIMITED' => KnownApiCode.rateLimited,
    'INVALID_STATE' => KnownApiCode.invalidState,
    _ => KnownApiCode.unknown,
  };

  SessionEndedReason? _sessionEndedReason(ApiFailure failure) =>
      switch (failure.knownCode) {
        KnownApiCode.studentSessionInvalid => SessionEndedReason.sessionInvalid,
        KnownApiCode.studentAccessDenied => SessionEndedReason.accessDenied,
        KnownApiCode.studentPendingDeletion =>
          SessionEndedReason.pendingDeletion,
        _ => null,
      };

  static BaseOptions _options(String baseUrl) => BaseOptions(
    baseUrl: '${baseUrl.replaceFirst(RegExp(r'/$'), '')}/v1',
    contentType: Headers.jsonContentType,
    responseType: ResponseType.json,
    validateStatus: (status) => status != null && status >= 200 && status < 300,
    connectTimeout: const Duration(seconds: 15),
    receiveTimeout: const Duration(seconds: 30),
  );

  static String _uuid() {
    final random = Random.secure();
    final bytes = List<int>.generate(16, (_) => random.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final hex = bytes
        .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
        .join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-'
        '${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }

  Future<void> dispose() => _sessionEndedController.close();
}
