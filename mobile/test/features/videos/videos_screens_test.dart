import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/features/videos/domain/video_models.dart';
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
  });
}
