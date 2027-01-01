import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/main.dart' as app;

void main() {
  testWidgets('Phase 1 student app launches and shows LoginScreen', (
    tester,
  ) async {
    app.main();
    await tester.pumpAndSettle();

    // Unauthenticated entry route shows the OTP sign-in screen (`FR-001`).
    expect(find.text('Verify & sign in'), findsOneWidget);
  });
}
