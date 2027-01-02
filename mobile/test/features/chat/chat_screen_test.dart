import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/clock/app_clock.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/features/chat/presentation/chat_screen.dart';

void main() {
  group('ChatScreen (FR-071..FR-084)', () {
    testWidgets(
      'FR-071/FR-084 shows Instructor Chat and Support Chat tabs and excludes Peer Group',
      (tester) async {
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              appClockProvider.overrideWithValue(
                FixedAppClock(DateTime.utc(2026, 12, 4, 6, 30)),
              ),
            ],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: const ChatScreen(),
            ),
          ),
        );

        expect(find.text('Instructor Chat'), findsOneWidget);
        expect(find.text('Support Chat'), findsOneWidget);
        expect(find.text('Peer Group'), findsNothing);
        expect(find.textContaining('peers'), findsNothing);

        // Switch to Support Chat
        await tester.tap(find.text('Support Chat'));
        await tester.pump();
        expect(find.textContaining('Support'), findsWidgets);
      },
    );

    testWidgets(
      'FR-074/FR-077 allows sending a message and deleting own message within 15-minute window',
      (tester) async {
        final fixedClock = FixedAppClock(DateTime.utc(2026, 12, 4, 6, 30));
        await tester.pumpWidget(
          ProviderScope(
            overrides: [appClockProvider.overrideWithValue(fixedClock)],
            child: MaterialApp(
              theme: AppTheme.light(),
              home: const ChatScreen(),
            ),
          ),
        );

        await tester.enterText(
          find.byKey(const Key('chat_composer_input')),
          'Thank you Renu!',
        );
        await tester.tap(find.byKey(const Key('chat_send_button')));
        await tester.pump();

        expect(find.text('Thank you Renu!'), findsOneWidget);

        // Delete own recent message within 15 minutes
        await tester.tap(find.byKey(const Key('delete_latest_own_message')));
        await tester.pump();

        expect(find.text('This message was deleted'), findsOneWidget);
      },
    );
  });
}
