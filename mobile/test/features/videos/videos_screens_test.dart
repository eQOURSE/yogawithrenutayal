import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/video_models.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/video_library_screen.dart';
import 'package:yoga_with_renu_tayal/features/videos/presentation/video_player_screen.dart';

void main() {
  Widget wrap(Widget child) {
    return ProviderScope(
      child: MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(body: child),
      ),
    );
  }

  group('Videos Screens (FR-012..FR-033)', () {
    testWidgets(
      'FR-026..FR-029 VideoLibraryScreen shows free library search/filters and excludes Live tab',
      (tester) async {
        await tester.pumpWidget(wrap(const VideoLibraryScreen()));

        expect(find.text('Free video library'), findsOneWidget);
        expect(find.text('All'), findsOneWidget);
        final vinyasa = find.widgetWithText(ChoiceChip, 'Vinyasa');
        final pranayama = find.widgetWithText(ChoiceChip, 'Pranayama');
        expect(vinyasa, findsOneWidget);
        expect(pranayama, findsOneWidget);
        expect(find.text('Live'), findsNothing);
        expect(find.text('Live sessions today'), findsNothing);

        // Filter by Pranayama
        await tester.tap(pranayama);
        await tester.pump();

        expect(find.text('Nadi Shodhana Breathwork'), findsOneWidget);
        expect(find.text('Morning Sun Salutations'), findsNothing);
      },
    );

    testWidgets(
      'FR-028 Show all clears the displayed query and restores results',
      (tester) async {
        await tester.pumpWidget(wrap(const VideoLibraryScreen()));
        final search = find.byKey(const Key('video_search_input'));
        await tester.enterText(search, 'missing video');
        await tester.pumpAndSettle();

        expect(find.text('No matching videos'), findsOneWidget);
        await tester.tap(find.text('Show all'));
        await tester.pumpAndSettle();

        expect(tester.widget<TextField>(search).controller?.text, isEmpty);
        expect(find.text('Nadi Shodhana Breathwork'), findsOneWidget);
      },
    );

    testWidgets(
      'FR-019..FR-020 VideoPlayerScreen in premiere mode shows Play/Pause only and no mic/camera/share',
      (tester) async {
        await tester.pumpWidget(
          wrap(const VideoPlayerScreen(mode: PlaybackMode.dailyPremiere)),
        );

        expect(find.text('Morning Vinyasa Flow'), findsOneWidget);
        expect(find.byKey(const Key('play_pause_button')), findsOneWidget);
        expect(
          find.byKey(const Key('landscape_toggle_button')),
          findsOneWidget,
        );

        // Paid premiere forbids seek/speed and out-of-scope live interaction
        expect(find.byKey(const Key('free_seek_slider')), findsNothing);
        expect(find.byKey(const Key('playback_speed_button')), findsNothing);
        expect(find.text('Mic'), findsNothing);
        expect(find.text('Camera'), findsNothing);
        expect(find.text('Share'), findsNothing);
        expect(find.text('Screen share'), findsNothing);
      },
    );

    testWidgets(
      'FR-030 VideoPlayerScreen in free-library mode exposes seek and playback speed',
      (tester) async {
        await tester.pumpWidget(
          wrap(const VideoPlayerScreen(mode: PlaybackMode.freeLibrary)),
        );

        expect(find.byKey(const Key('play_pause_button')), findsOneWidget);
        expect(find.byKey(const Key('free_seek_slider')), findsOneWidget);
        expect(find.byKey(const Key('playback_speed_button')), findsOneWidget);
      },
    );
  });
}
