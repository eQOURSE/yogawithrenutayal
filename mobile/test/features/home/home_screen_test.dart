import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/features/home/presentation/home_screen.dart';

void main() {
  Widget wrap(Widget child) {
    return ProviderScope(
      child: MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(body: child),
      ),
    );
  }

  group(
    'HomeScreen (Reimagined, adapted to docs/spec.md FR-012..FR-025, FR-065)',
    () {
      testWidgets(
        'FR-012/FR-065 renders deep-teal daily premiere hero, 4 in-scope shortcuts, and progress card',
        (tester) async {
          await tester.pumpWidget(wrap(const HomeScreen()));

          expect(find.text('Morning Vinyasa Flow'), findsOneWidget);
          expect(find.text('Watch today'), findsOneWidget);

          // 4 in-scope shortcuts (no Book, no Tasks)
          expect(find.text('Premiere'), findsOneWidget);
          expect(find.text('Library'), findsOneWidget);
          expect(find.text('Progress'), findsOneWidget);
          expect(find.text('Chat'), findsOneWidget);
          expect(find.text('Book'), findsNothing);
          expect(find.text('Tasks'), findsNothing);

          // Out-of-scope labels must NOT appear
          expect(find.textContaining('24 live'), findsNothing);
          expect(find.textContaining('Next booked session'), findsNothing);
          expect(find.textContaining('Screen share'), findsNothing);

          expect(find.text('Your progress'), findsOneWidget);
        },
      );

      testWidgets(
        'HomeScreen adapts cleanly at 320px narrow viewport without overflow',
        (tester) async {
          tester.view.physicalSize = const Size(320, 700);
          tester.view.devicePixelRatio = 1.0;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);

          await tester.pumpWidget(wrap(const HomeScreen()));
          await tester.pumpAndSettle();

          expect(tester.takeException(), isNull);
        },
      );
    },
  );
}
