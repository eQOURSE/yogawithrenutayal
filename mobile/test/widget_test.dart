import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/config/app_config.dart';
import 'package:yoga_with_renu_tayal/main.dart' as app;

void main() {
  testWidgets('Phase 1 student app launches and shows LoginScreen', (
    tester,
  ) async {
    await app.bootstrap(
      AppConfig.fromEnvironment(flavor: AppFlavor.dev),
      firebaseInitializer: () async {},
      restoreSession: false,
    );
    await tester.pumpAndSettle();

    // Unauthenticated entry route shows the OTP sign-in screen (`FR-001`).
    expect(find.text('Verify & sign in'), findsOneWidget);
  });
}
