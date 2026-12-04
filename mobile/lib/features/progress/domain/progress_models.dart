/// Attendance day state for the monthly calendar (`FR-061`–`FR-070`).
enum CalendarDayState { attended, missed, restOrExcused, todayPending }

class CalendarDayEntry {
  const CalendarDayEntry({required this.dayNumber, required this.state});

  final int dayNumber;
  final CalendarDayState state;
}

/// Monthly summary entry for the 12-month student history (`FR-069`).
class MonthlyHistorySummary {
  const MonthlyHistorySummary({
    required this.monthLabel,
    required this.sessionsAttended,
    required this.watchTimeLabel,
    required this.consistencyPercent,
  });

  final String monthLabel;
  final int sessionsAttended;
  final String watchTimeLabel;
  final int consistencyPercent;
}

/// Recent attended premiere entry (`FR-061`–`FR-069`).
class AttendedSessionLog {
  const AttendedSessionLog({
    required this.title,
    required this.dateLabel,
    required this.durationLabel,
  });

  final String title;
  final String dateLabel;
  final String durationLabel;
}

/// Pure-Dart state for Progress & History screens.
class ProgressState {
  const ProgressState({
    required this.monthLabel,
    required this.currentStreakDays,
    required this.longestStreakDays,
    required this.consistencyPercent,
    required this.sessionsAttended,
    required this.eligibleDays,
    required this.totalWatchTimeLabel,
    required this.calendarDays,
    required this.monthlyHistory,
    required this.recentSessions,
  });

  final String monthLabel;
  final int currentStreakDays;
  final int longestStreakDays;
  final int consistencyPercent;
  final int sessionsAttended;
  final int eligibleDays;
  final String totalWatchTimeLabel;
  final List<CalendarDayEntry> calendarDays;
  final List<MonthlyHistorySummary> monthlyHistory;
  final List<AttendedSessionLog> recentSessions;
}
