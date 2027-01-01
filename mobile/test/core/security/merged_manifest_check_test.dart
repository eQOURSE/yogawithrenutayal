import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

Future<void> _processAll() async {
  final variants = ['devDebug', 'devRelease', 'stagingRelease', 'prodRelease'];
  final tasks = variants
      .map(
        (variant) =>
            'process${variant[0].toUpperCase()}${variant.substring(1)}Manifest',
      )
      .toList();
  final executable = Platform.isWindows ? 'cmd.exe' : './gradlew';
  final arguments = Platform.isWindows
      ? ['/c', 'gradlew.bat', ...tasks]
      : tasks;
  final result = await Process.run(
    executable,
    arguments,
    workingDirectory: Directory('android').absolute.path,
  );
  expect(result.exitCode, 0, reason: '${result.stdout}\n${result.stderr}');
}

File _mergedManifest(String variant) {
  final root = Directory('build/app/intermediates/merged_manifests/$variant');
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
    timeout: const Timeout(Duration(minutes: 5)),
    () async {
      await _processAll();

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
      final networkConfig = File(
        'android/app/src/devDebug/res/xml/network_security_config.xml',
      ).readAsStringSync();
      for (final host in ['10.0.2.2', '127.0.0.1', 'localhost']) {
        expect(
          networkConfig,
          contains('<domain includeSubdomains="false">$host</domain>'),
        );
      }
      expect(devDebug, contains('usesCleartextTraffic="false"'));
      for (final manifest in [devRelease, stagingRelease, prodRelease]) {
        expect(manifest, isNot(contains('networkSecurityConfig')));
        expect(manifest, contains('usesCleartextTraffic="false"'));
      }
    },
  );
}
