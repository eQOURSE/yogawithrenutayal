import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/profile_screen.dart';

void main() {
  testWidgets('FR-005 profile exposes editing and phone change', (tester) async {
    await tester.pumpWidget(
      const ProviderScope(child: MaterialApp(home: Scaffold(body: ProfileScreen()))),
    );
    expect(find.text('Edit profile'), findsOneWidget);
    expect(find.text('Change phone number'), findsOneWidget);
  });
}
