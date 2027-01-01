import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

Future<void> _process(String variant) async {
  final executable = Platform.isWindows ? 'gradlew.bat' : './gradlew';
  final result = await Process.run(executable, [
    '-p',
    'android',
    'process${variant[0].toUpperCase()}${variant.substring(1)}Manifest',
  ], workingDirectory: Directory.current.path);
  expect(result.exitCode, 0, reason: '${result.stdout}\n${result.stderr}');
}

File _mergedManifest(String variant) {
  final root = Directory(
    'android/app/build/intermediates/merged_manifests/$variant',
  );
  final files = root.existsSync()
      ? root
            .listSync(recursive: true)
            .whereType<File>()
            .where((file) => file.path.endsWith('AndroidManifest.xml'))
            .toList()
      : <File>[];
  expect(files, isNotEmpty, reason: 'No merged manifest found for $variant');
  return files.first;
}

void main() {
  test(
    'FR-001 only devDebug merged manifest has the local cleartext exception',
    () async {
      for (final variant in [
        'devDebug',
        'devRelease',
        'stagingRelease',
        'prodRelease',
      ]) {
        await _process(variant);
      }

      final devDebug = _mergedManifest('devDebug').readAsStringSync();
      final devRelease = _mergedManifest('devRelease').readAsStringSync();
      final stagingRelease = _mergedManifest('stagingRelease')
          .readAsStringSync();
      final prodRelease = _mergedManifest('prodRelease').readAsStringSync();

      expect(devDebug, contains('networkSecurityConfig'));
      expect(
        File('android/app/src/devDebug/res/xml/network_security_config.xml')
            .existsSync(),
        isTrue,
      );
      expect(devDebug, contains('usesCleartextTraffic="false"'));
      for (final manifest in [devRelease, stagingRelease, prodRelease]) {
        expect(manifest, isNot(contains('networkSecurityConfig')));
        expect(manifest, contains('usesCleartextTraffic="false"'));
      }
    },
  );
}
