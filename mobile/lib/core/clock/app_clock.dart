import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'dart:async';

/// Injectable clock abstraction so time-dependent business logic never calls
/// `DateTime.now()` directly.
abstract interface class AppClock {
  /// Returns the current instant.
  DateTime now();

  /// Returns the current wall-clock time converted to IST (UTC+05:30).
  DateTime istNow();
}

/// Production clock backed by the system clock.
class SystemAppClock implements AppClock {
  const SystemAppClock();

  @override
  DateTime now() => DateTime.now().toUtc();

  @override
  DateTime istNow() => now().add(const Duration(hours: 5, minutes: 30));
}

/// Deterministic clock for tests.
class FixedAppClock implements AppClock {
  FixedAppClock(DateTime fixedUtc) : _fixedUtc = fixedUtc.toUtc();

  DateTime _fixedUtc;

  void advance(Duration duration) {
    _fixedUtc = _fixedUtc.add(duration);
  }

  @override
  DateTime now() => _fixedUtc;

  @override
  DateTime istNow() => _fixedUtc.add(const Duration(hours: 5, minutes: 30));
}

/// Global clock provider overridable in tests.
final appClockProvider = Provider<AppClock>((ref) => const SystemAppClock());

abstract interface class AppTicker {
  Stream<void> every(Duration interval);
}

final class SystemAppTicker implements AppTicker {
  const SystemAppTicker();

  @override
  Stream<void> every(Duration interval) =>
      Stream<void>.periodic(interval, (_) {});
}

final appTickerProvider = Provider<AppTicker>((ref) => const SystemAppTicker());
