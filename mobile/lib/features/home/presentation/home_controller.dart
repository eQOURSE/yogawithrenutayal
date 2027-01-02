import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/features/home/domain/home_models.dart';

/// Provides today's IST premiere summary (`FR-012`–`FR-025`).
final dailyPremiereProvider = Provider<DailyPremiereSummary>(
  (ref) => const DailyPremiereSummary(
    title: 'Morning Vinyasa Flow',
    description:
        'Awaken energy through breath-led solar salutations and alignment.',
    durationLabel: '45 min',
    focusLabel: 'Vitality',
    categoryLabel: 'Vinyasa flow',
    windowLabel: 'Until 12 AM',
  ),
);
