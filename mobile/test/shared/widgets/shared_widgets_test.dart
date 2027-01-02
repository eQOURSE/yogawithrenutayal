import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/theme/app_theme.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_bottom_navigation.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_header.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/app_text_field.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/empty_state.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/error_state.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/feature_tile.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/loading_skeleton.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/primary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/progress_card.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/secondary_button.dart';
import 'package:yoga_with_renu_tayal/shared/widgets/status_badge.dart';

void main() {
  Widget wrap(Widget child) {
    return MaterialApp(
      theme: AppTheme.light(),
      home: Scaffold(body: SingleChildScrollView(child: child)),
    );
  }

  group('Shared Design System Widgets', () {
    testWidgets('PrimaryButton handles default, loading, and disabled states', (
      tester,
    ) async {
      var taps = 0;
      await tester.pumpWidget(
        wrap(
          Column(
            children: [
              PrimaryButton(label: 'Watch today', onPressed: () => taps++),
              const PrimaryButton(
                label: 'Loading',
                isLoading: true,
                onPressed: null,
              ),
              const PrimaryButton(label: 'Session locked', onPressed: null),
            ],
          ),
        ),
      );

      expect(find.text('Watch today'), findsOneWidget);
      await tester.tap(find.text('Watch today'));
      expect(taps, 1);

      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.text('Session locked'), findsOneWidget);
    });

    testWidgets(
      'SecondaryButton, StatusBadge, FeatureTile, and ProgressCard render cleanly',
      (tester) async {
        var tileTapped = false;
        await tester.pumpWidget(
          wrap(
            Column(
              children: [
                SecondaryButton(label: 'Manage plan', onPressed: () {}),
                const StatusBadge(
                  label: 'Today\'s premiere',
                  showIndicatorDot: true,
                ),
                FeatureTile(
                  icon: Icons.play_circle_outline,
                  label: 'Library',
                  onTap: () => tileTapped = true,
                ),
                const ProgressCard(
                  watchTimeLabel: '12h 40m',
                  weekSummaryLabel: '5 / 7 days',
                  streakDaysLabel: '14 days',
                  bestStreakLabel: 'Best: 21 days',
                  weeklyDays: [
                    AttendanceDayStatus(dayLabel: 'M', attended: true),
                    AttendanceDayStatus(dayLabel: 'T', attended: false),
                  ],
                ),
              ],
            ),
          ),
        );

        expect(find.text('Manage plan'), findsOneWidget);
        expect(find.text("Today's premiere"), findsOneWidget);
        expect(find.text('12h 40m'), findsOneWidget);
        await tester.tap(find.text('Library'));
        expect(tileTapped, isTrue);
      },
    );

    testWidgets('AppTextField displays persistent label and inline error', (
      tester,
    ) async {
      await tester.pumpWidget(
        wrap(
          const AppTextField(
            label: 'Mobile number',
            hintText: '10-digit mobile number',
            errorText: 'Enter a valid 10-digit number',
          ),
        ),
      );

      expect(find.text('Mobile number'), findsOneWidget);
      expect(find.text('Enter a valid 10-digit number'), findsOneWidget);
    });

    testWidgets(
      'AppHeader, AppBottomNavigation, EmptyState, ErrorState, and LoadingSkeleton render',
      (tester) async {
        var selectedTab = 0;
        var retried = false;
        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light(),
            home: Scaffold(
              appBar: AppHeader(
                title: 'Yoga with Renu',
                unreadNotifications: 2,
                onNotificationsTap: () {},
              ),
              body: Column(
                children: [
                  const LoadingSkeleton(height: 48),
                  const EmptyState(
                    icon: Icons.video_library_outlined,
                    title: 'No free videos found',
                    description: 'Try clearing your search or category filter.',
                  ),
                  ErrorState(
                    message: 'Could not load sessions.',
                    onRetry: () => retried = true,
                  ),
                ],
              ),
              bottomNavigationBar: AppBottomNavigation(
                currentIndex: selectedTab,
                onTap: (index) => selectedTab = index,
              ),
            ),
          ),
        );

        expect(find.text('Yoga with Renu'), findsOneWidget);
        expect(find.text('2'), findsOneWidget);
        expect(find.text('Home'), findsOneWidget);
        expect(find.text('Videos'), findsOneWidget);
        expect(find.text('Progress'), findsOneWidget);
        expect(find.text('Profile'), findsOneWidget);

        await tester.tap(find.text('Retry'));
        expect(retried, isTrue);

        await tester.tap(find.text('Videos'));
        expect(selectedTab, 1);
      },
    );
  });
}
