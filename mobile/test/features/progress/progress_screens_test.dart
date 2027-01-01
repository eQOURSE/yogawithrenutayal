import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/features/progress/presentation/history_screen.dart';
import 'package:yoga_with_renu_tayal/features/progress/presentation/progress_screen.dart';

void main() {
  Widget wrap(Widget child) {
    return ProviderScope(
      child: MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(body: child),
      ),
    );
  }

  group('Progress & History Screens (FR-061..FR-070)', () {
    testWidgets(
      'FR-065/FR-069 ProgressScreen displays streaks, consistency, watch time, and accessible calendar',
      (tester) async {
        await tester.pumpWidget(wrap(const ProgressScreen()));

        expect(find.text('Monthly analytics'), findsOneWidget);
        expect(find.text('Streak'), findsOneWidget);
        expect(find.text('Consistency'), findsOneWidget);
        expect(find.text('Watch time'), findsOneWidget);
        expect(find.text('Attendance tracker'), findsOneWidget);
        expect(find.text('Checkmark = Attended'), findsOneWidget);
        expect(find.text('12-month history'), findsOneWidget);
      },
    );

    testWidgets(
      'FR-069 HistoryScreen renders 12-month student attendance history without live labels',
      (tester) async {
        await tester.pumpWidget(wrap(const HistoryScreen()));

        expect(find.text('Practice history'), findsOneWidget);
        expect(find.text('Monthly summaries'), findsOneWidget);
        expect(find.textContaining('Live'), findsNothing);
      },
    );
  });
}
