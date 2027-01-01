import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('FR-001 cleartext is limited to dev debug source set', () {
    final mainManifest = File('android/app/src/main/AndroidManifest.xml')
        .readAsStringSync();
    final debugManifest = File('android/app/src/debug/AndroidManifest.xml')
        .readAsStringSync();
    expect(mainManifest, contains('android:usesCleartextTraffic="false"'));
    expect(debugManifest, isNot(contains('usesCleartextTraffic="true"')));
    expect(
      File('android/app/src/release/AndroidManifest.xml').existsSync(),
      isFalse,
    );
    expect(
      File('android/app/src/dev/debug/res/xml/network_security_config.xml')
          .existsSync(),
      isTrue,
    );
  });
}
