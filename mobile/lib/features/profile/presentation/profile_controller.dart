import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/features/profile/domain/profile_models.dart';

/// Controller for Profile, Store Subscriptions, and Help/Policies (`FR-034`–`FR-060`, `FR-128`–`FR-130`).
class ProfileController extends Notifier<ProfileState> {
  @override
  ProfileState build() => const ProfileState(
    subscriptionStatus: SubscriptionStatus.active,
    currentPlanName: 'Monthly',
    expiryLabel: 'Valid until Jan 3, 2027',
    selectedPlanId: 'monthly',
    offerCode: '',
    plans: [
      SubscriptionPlan(
        id: 'monthly',
        name: 'Monthly',
        durationLabel: '30 days • Manual renewal',
        storePriceLabel: 'Store price',
        description:
            'Daily premieres, attendance streaks, and full student chat.',
        isCurrent: true,
      ),
      SubscriptionPlan(
        id: 'quarterly',
        name: 'Quarterly',
        durationLabel: '90 days • Manual renewal',
        storePriceLabel: 'Store price',
        description: 'Three months of uninterrupted daily premiere access.',
      ),
      SubscriptionPlan(
        id: 'yearly',
        name: 'Yearly',
        durationLabel: '365 days • Manual renewal',
        storePriceLabel: 'Store price',
        description:
            'Full year of daily premieres via Apple IAP or Google Play.',
      ),
    ],
    faqs: [
      FaqItem(
        category: 'Premieres',
        question: 'When does each daily premiere start and end?',
        answer: 'Each daily premiere runs on a 24-hour loop starting at 12:00 AM IST and stops at midnight IST.',
      ),
      FaqItem(
        category: 'Subscriptions',
        question: 'Do subscriptions auto-renew?',
        answer: 'No. Monthly, quarterly, and yearly plans are manually renewed through Apple In-App Purchase or Google Play Billing.',
      ),
      FaqItem(
        category: 'Account',
        question: 'What happens if I sign in on another phone?',
        answer: 'Your previous device is signed out immediately and any active premiere playback on it stops.',
      ),
    ],
  );

  void selectPlan(String planId) {
    state = state.copyWith(selectedPlanId: planId);
  }

  void updateOfferCode(String code) {
    state = state.copyWith(offerCode: code.trim());
  }
}

final profileControllerProvider =
    NotifierProvider<ProfileController, ProfileState>(ProfileController.new);
