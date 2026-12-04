import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/features/notifications/presentation/notifications_screen.dart';

void main() {
  group('NotificationsScreen (FR-085..FR-092)', () {
    testWidgets(
      'FR-090 displays unread and read notices and marks all as read',
      (tester) async {
        await tester.pumpWidget(
          ProviderScope(
            child: MaterialApp(
              theme: AppTheme.light(),
              home: const NotificationsScreen(),
            ),
          ),
        );

        expect(find.text('Notifications'), findsOneWidget);
        expect(find.text('Mark all read'), findsOneWidget);
        expect(find.bySemanticsLabel('Unread'), findsWidgets);

        // Out-of-scope live/assignment notices must not appear
        expect(find.textContaining('assignment'), findsNothing);
        expect(find.textContaining('Live class'), findsNothing);

        await tester.tap(find.text('Mark all read'));
        await tester.pump();

        expect(find.bySemanticsLabel('Unread'), findsNothing);
      },
    );
  });
}
