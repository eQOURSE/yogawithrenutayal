/// Subscription status (`FR-034`–`FR-060`).
enum SubscriptionStatus { active, expired }

/// Native store subscription plan (`FR-034`–`FR-041`).
class SubscriptionPlan {
  const SubscriptionPlan({
    required this.id,
    required this.name,
    required this.durationLabel,
    required this.storePriceLabel,
    required this.description,
    this.isCurrent = false,
  });

  final String id;
  final String name;
  final String durationLabel;
  final String storePriceLabel;
  final String description;
  final bool isCurrent;
}

/// FAQ item (`FR-128`–`FR-129`).
class FaqItem {
  const FaqItem({
    required this.category,
    required this.question,
    required this.answer,
  });

  final String category;
  final String question;
  final String answer;
}

/// Pure-Dart state for Profile, Subscription, and Help/Policies screens.
class ProfileState {
  const ProfileState({
    required this.subscriptionStatus,
    required this.currentPlanName,
    required this.expiryLabel,
    required this.selectedPlanId,
    required this.plans,
    required this.offerCode,
    required this.faqs,
  });

  final SubscriptionStatus subscriptionStatus;
  final String currentPlanName;
  final String expiryLabel;
  final String selectedPlanId;
  final List<SubscriptionPlan> plans;
  final String offerCode;
  final List<FaqItem> faqs;

  bool get hasActiveSubscription =>
      subscriptionStatus == SubscriptionStatus.active;

  ProfileState copyWith({
    SubscriptionStatus? subscriptionStatus,
    String? currentPlanName,
    String? expiryLabel,
    String? selectedPlanId,
    List<SubscriptionPlan>? plans,
    String? offerCode,
  }) {
    return ProfileState(
      subscriptionStatus: subscriptionStatus ?? this.subscriptionStatus,
      currentPlanName: currentPlanName ?? this.currentPlanName,
      expiryLabel: expiryLabel ?? this.expiryLabel,
      selectedPlanId: selectedPlanId ?? this.selectedPlanId,
      plans: plans ?? this.plans,
      offerCode: offerCode ?? this.offerCode,
      faqs: faqs,
    );
  }
}
