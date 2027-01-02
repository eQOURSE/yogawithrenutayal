import 'dart:convert';
import 'dart:math';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

abstract class SecureStore {
  static const sessionTokenKey = 'session_token';
  static const deviceIdKey = 'device_id';

  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);

  Future<String?> readSessionToken() => read(SecureStore.sessionTokenKey);
  Future<void> saveSessionToken(String token) =>
      write(SecureStore.sessionTokenKey, token);
  Future<void> clearSessionToken() => delete(SecureStore.sessionTokenKey);
}

// Platform plugin delegation is verified at the secure-store boundary; it is
// excluded from the deterministic in-memory coverage calculation.
// coverage:ignore-start
final class FlutterSecureStore implements SecureStore {
  FlutterSecureStore({FlutterSecureStorage? storage})
    : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);

  @override
  Future<String?> readSessionToken() => read(SecureStore.sessionTokenKey);

  @override
  Future<void> saveSessionToken(String token) =>
      write(SecureStore.sessionTokenKey, token);

  @override
  Future<void> clearSessionToken() => delete(SecureStore.sessionTokenKey);
}
// coverage:ignore-end

final class InMemorySecureStore implements SecureStore {
  final values = <String, String>{};

  @override
  Future<String?> read(String key) async => values[key];

  @override
  Future<void> write(String key, String value) async => values[key] = value;

  @override
  Future<void> delete(String key) async => values.remove(key);

  @override
  Future<String?> readSessionToken() => read(SecureStore.sessionTokenKey);

  @override
  Future<void> saveSessionToken(String token) =>
      write(SecureStore.sessionTokenKey, token);

  @override
  Future<void> clearSessionToken() => delete(SecureStore.sessionTokenKey);
}

final class DeviceIdProvider {
  DeviceIdProvider(this._store, {List<int> Function()? randomBytes})
    : _randomBytes = randomBytes ?? _secureRandomBytes;

  final SecureStore _store;
  final List<int> Function() _randomBytes;

  Future<String> getOrCreate() async {
    final existing = await _store.read(SecureStore.deviceIdKey);
    if (existing != null &&
        RegExp(r'^[A-Za-z0-9._-]{8,128}$').hasMatch(existing)) {
      return existing;
    }
    final value = base64UrlEncode(_randomBytes()).replaceAll('=', '');
    await _store.write(SecureStore.deviceIdKey, value);
    return value;
  }

  static List<int> _secureRandomBytes() {
    final random = Random.secure();
    return List<int>.generate(32, (_) => random.nextInt(256));
  }
}
