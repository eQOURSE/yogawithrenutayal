import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/storage/secure_store.dart';

void main() {
  test('FR-001 generates a valid device id once and reuses it', () async {
    final store = InMemorySecureStore();
    var calls = 0;
    final ids = DeviceIdProvider(
      store,
      randomBytes: () {
        calls++;
        return List<int>.filled(32, 7);
      },
    );

    final first = await ids.getOrCreate();
    final second = await ids.getOrCreate();
    expect(first, second);
    expect(first, matches(RegExp(r'^[A-Za-z0-9._-]{8,128}$')));
    expect(calls, 1);
  });

  test('FR-001 saves and clears only the session token', () async {
    final store = InMemorySecureStore();
    await store.saveSessionToken('token');
    expect(await store.readSessionToken(), 'token');
    await store.clearSessionToken();
    expect(await store.readSessionToken(), isNull);
    expect(store.values.keys, isNot(contains(SecureStore.sessionTokenKey)));
  });
}
