import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/features/progress/domain/progress_models.dart';

/// Provides system-generated attendance and 12-month performance data (`FR-061`–`FR-070`).
class ProgressController extends Notifier<ProgressState> {
  @override
  ProgressState build() => const ProgressState(
    monthLabel: 'December 2026',
    currentStreakDays: 14,
    longestStreakDays: 21,
    consistencyPercent: 82,
    sessionsAttended: 18,
    eligibleDays: 22,
    totalWatchTimeLabel: '12h 40m',
    calendarDays: [
      CalendarDayEntry(dayNumber: 1, state: CalendarDayState.attended),
      CalendarDayEntry(dayNumber: 2, state: CalendarDayState.attended),
      CalendarDayEntry(dayNumber: 3, state: CalendarDayState.restOrExcused),
      CalendarDayEntry(dayNumber: 4, state: CalendarDayState.attended),
      CalendarDayEntry(dayNumber: 5, state: CalendarDayState.attended),
      CalendarDayEntry(dayNumber: 6, state: CalendarDayState.attended),
      CalendarDayEntry(dayNumber: 7, state: CalendarDayState.todayPending),
    ],
    monthlyHistory: [
      MonthlyHistorySummary(
        monthLabel: 'December 2026',
        sessionsAttended: 18,
        watchTimeLabel: '12h 40m',
        consistencyPercent: 82,
      ),
      MonthlyHistorySummary(
        monthLabel: 'November 2026',
        sessionsAttended: 22,
        watchTimeLabel: '15h 10m',
        consistencyPercent: 91,
      ),
    ],
    recentSessions: [
      AttendedSessionLog(
        title: 'Morning Vinyasa Flow',
        dateLabel: 'Dec 2',
        durationLabel: '45 min • Daily premiere',
      ),
      AttendedSessionLog(
        title: 'Restorative Spine Flow',
        dateLabel: 'Dec 1',
        durationLabel: '40 min • Daily premiere',
      ),
    ],
  );
}

final progressControllerProvider =
    NotifierProvider<ProgressController, ProgressState>(ProgressController.new);
