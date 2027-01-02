import 'dart:io';

const _variants = ['devDebug', 'devRelease', 'stagingRelease', 'prodRelease'];

Future<void> main() async {
  final flutterExecutable = Platform.isWindows ? 'flutter.bat' : 'flutter';
  final stagingBuild = await Process.run(
    flutterExecutable,
    [
      'build',
      'apk',
      '--debug',
      '--flavor',
      'staging',
      '-t',
      'lib/main_staging.dart',
    ],
  );
  if (stagingBuild.exitCode != 0) {
    stderr.write(stagingBuild.stdout);
    stderr.write(stagingBuild.stderr);
    exit(stagingBuild.exitCode);
  }

  final tasks = _variants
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
    workingDirectory: 'android',
  );
  if (result.exitCode != 0) {
    stderr.write(result.stdout);
    stderr.write(result.stderr);
    exit(result.exitCode);
  }

  final manifests = {
    for (final variant in _variants) variant: _mergedManifest(variant),
  };
  _expect(
    manifests['devDebug']!.contains('networkSecurityConfig'),
    'devDebug must have networkSecurityConfig',
  );
  _expect(
    manifests['devDebug']!.contains('usesCleartextTraffic="false"'),
    'devDebug must keep usesCleartextTraffic=false',
  );

  final networkConfig = File(
    'android/app/src/devDebug/res/xml/network_security_config.xml',
  ).readAsStringSync();
  for (final host in ['10.0.2.2', '127.0.0.1', 'localhost']) {
    _expect(
      networkConfig.contains(
        '<domain includeSubdomains="false">$host</domain>',
      ),
      'devDebug must allow $host',
    );
  }

  for (final variant in ['devRelease', 'stagingRelease', 'prodRelease']) {
    final manifest = manifests[variant]!;
    _expect(
      !manifest.contains('networkSecurityConfig'),
      '$variant must not have networkSecurityConfig',
    );
    _expect(
      manifest.contains('usesCleartextTraffic="false"'),
      '$variant must keep usesCleartextTraffic=false',
    );
  }
}

String _mergedManifest(String variant) {
  final root = Directory('build/app/intermediates/merged_manifests/$variant');
  final files = root.existsSync()
      ? root
            .listSync(recursive: true)
            .whereType<File>()
            .where((file) => file.path.endsWith('AndroidManifest.xml'))
            .toList()
      : <File>[];
  _expect(files.isNotEmpty, 'No merged manifest found for $variant');
  return files.first.readAsStringSync();
}

void _expect(bool condition, String message) {
  if (!condition) {
    stderr.writeln('Manifest check failed: $message');
    exitCode = 1;
  }
}
