import 'package:firebase_core/firebase_core.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

enum AppFlavor { dev, staging, prod }

extension AppFlavorName on AppFlavor {
  String get name => switch (this) {
    AppFlavor.dev => 'dev',
    AppFlavor.staging => 'staging',
    AppFlavor.prod => 'prod',
  };
}

final class FirebaseOptionsSource {
  const FirebaseOptionsSource({this.options});

  final FirebaseOptions? options;
}

final class AppConfig {
  const AppConfig({
    required this.flavor,
    required this.apiBaseUrl,
    this.firebaseOptions = const FirebaseOptionsSource(),
  });

  final AppFlavor flavor;
  final String apiBaseUrl;
  final FirebaseOptionsSource firebaseOptions;

  static AppConfig fromEnvironment({
    required AppFlavor flavor,
    Map<String, String>? environment,
    FirebaseOptionsSource firebaseOptions = const FirebaseOptionsSource(),
  }) {
    final supplied =
        environment?['API_BASE_URL'] ??
        const String.fromEnvironment('API_BASE_URL');
    final url = supplied.trim().isEmpty && flavor == AppFlavor.dev
        ? 'http://10.0.2.2:8000'
        : supplied.trim();
    if (url.isEmpty ||
        (flavor != AppFlavor.dev && !url.startsWith('https://'))) {
      throw AppConfigurationException(
        'A valid HTTPS API_BASE_URL is required for ${flavor.name}.',
      );
    }
    final parsed = Uri.tryParse(url);
    if (parsed == null ||
        parsed.host.isEmpty ||
        !{'http', 'https'}.contains(parsed.scheme)) {
      throw const AppConfigurationException('API_BASE_URL is invalid.');
    }
    return AppConfig(
      flavor: flavor,
      apiBaseUrl: url.replaceFirst(RegExp(r'/$'), ''),
      firebaseOptions: firebaseOptions,
    );
  }
}

final class AppConfigurationException implements Exception {
  const AppConfigurationException(this.message);

  final String message;

  @override
  String toString() => message;
}

final appConfigProvider = Provider<AppConfig>((ref) {
  return AppConfig.fromEnvironment(flavor: AppFlavor.dev);
});
