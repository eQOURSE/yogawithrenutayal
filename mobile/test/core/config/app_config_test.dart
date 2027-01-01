import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/config/app_config.dart';

void main() {
  test('FR-001 dev uses the Android emulator default', () {
    final config = AppConfig.fromEnvironment(
      flavor: AppFlavor.dev,
      environment: {},
    );

    expect(config.apiBaseUrl, 'http://10.0.2.2:8000');
  });

  test('FR-001 staging and prod reject missing or cleartext URLs', () {
    expect(
      () =>
          AppConfig.fromEnvironment(flavor: AppFlavor.staging, environment: {}),
      throwsA(isA<AppConfigurationException>()),
    );
    expect(
      () => AppConfig.fromEnvironment(
        flavor: AppFlavor.staging,
        environment: {'API_BASE_URL': 'http://staging.example'},
      ),
      throwsA(isA<AppConfigurationException>()),
    );
    expect(
      () => AppConfig.fromEnvironment(
        flavor: AppFlavor.prod,
        environment: {'API_BASE_URL': 'http://prod.example'},
      ),
      throwsA(isA<AppConfigurationException>()),
    );
  });
}
