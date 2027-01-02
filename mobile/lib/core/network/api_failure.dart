enum ApiFailureType {
  network,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  validation,
  rateLimited,
  server,
  unknown,
}

enum KnownApiCode {
  studentSessionInvalid,
  studentAccessDenied,
  studentPendingDeletion,
  studentNotRegistered,
  studentAlreadyRegistered,
  validationFailed,
  rateLimited,
  invalidState,
  unknown,
}

final class ApiFailure {
  const ApiFailure({
    required this.type,
    this.backendCode,
    this.knownCode = KnownApiCode.unknown,
    this.retryAfterSeconds,
    this.details,
  });

  final ApiFailureType type;
  final String? backendCode;
  final KnownApiCode knownCode;
  final int? retryAfterSeconds;
  final Object? details;
}

final class ApiException implements Exception {
  const ApiException(this.failure);

  final ApiFailure failure;

  @override
  String toString() => 'ApiException(${failure.type.name})';
}
