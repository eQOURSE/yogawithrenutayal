/// Pure-Dart state for Today's Daily Premiere on the Home Dashboard (`FR-012`–`FR-025`).
class DailyPremiereSummary {
  const DailyPremiereSummary({
    required this.title,
    required this.description,
    required this.durationLabel,
    required this.focusLabel,
    required this.categoryLabel,
    required this.windowLabel,
  });

  final String title;
  final String description;
  final String durationLabel;
  final String focusLabel;
  final String categoryLabel;
  final String windowLabel;
}
