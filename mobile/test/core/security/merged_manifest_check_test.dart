import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test(
    'FR-001 devDebug keeps the local cleartext exception source guarded',
    () {
      final manifest = File('android/app/src/devDebug/AndroidManifest.xml')
          .readAsStringSync();
      final networkConfig = File(
        'android/app/src/devDebug/res/xml/network_security_config.xml',
      ).readAsStringSync();
      final mainManifest = File('android/app/src/main/AndroidManifest.xml')
          .readAsStringSync();

      expect(manifest, contains('android:networkSecurityConfig'));
      for (final host in ['10.0.2.2', '127.0.0.1', 'localhost']) {
        expect(
          networkConfig,
          contains('<domain includeSubdomains="false">$host</domain>'),
        );
      }
      expect(networkConfig, contains('cleartextTrafficPermitted="true"'));
      expect(mainManifest, contains('android:usesCleartextTraffic="false"'));
    },
  );
}
