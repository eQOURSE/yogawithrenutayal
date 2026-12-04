import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_state.dart';

/// Mock local user registry for development/simulation (FR-001 to FR-011).
/// In production this is replaced by Firebase Auth + backend session verification.
class _MockUserRegistry {
  static final _users = <String, _MockUserProfile>{};

  static bool exists(String phone) => _users.containsKey(phone);

  static _MockUserProfile? get(String phone) => _users[phone];

  static void put(String phone, _MockUserProfile profile) {
    _users[phone] = profile;
  }

  static void clear() => _users.clear();
}

class _MockUserProfile {
  const _MockUserProfile({
    required this.fullName,
    required this.email,
    required this.age,
    required this.gender,
  });

  final String fullName;
  final String email;
  final String age;
  final String gender;
}

/// Simulated OTP code accepted in local mock mode (FR-001).
const String kMockOtp = '123456';

/// Manages mobile OTP sign-in, mandatory registration, single-device session
/// transfer, and 30-day pending-deletion recovery (`FR-001`–`FR-011`, `FR-131`).
class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() => const AuthState(status: AuthStatus.unauthenticated);

  void clearError() {
    if (state.validationError != null) {
      state = state.copyWith(clearError: true);
    }
  }

  /// Verifies OTP against the local mock store and signs the user in.
  ///
  /// Existing users go straight to `authenticated`; new users go to
  /// `needsOnboarding` to complete mandatory profile setup.
  bool verifyOtpAndSignIn({required String rawPhone, required String rawOtp}) {
    final digitsPhone = rawPhone.replaceAll(RegExp(r'\D'), '');
    final digitsOtp = rawOtp.replaceAll(RegExp(r'\D'), '');

    if (digitsPhone.length != 10) {
      state = state.copyWith(validationError: AppStrings.invalidMobileError);
      return false;
    }
    if (digitsOtp.length != 6) {
      state = state.copyWith(validationError: AppStrings.invalidOtpError);
      return false;
    }
    if (digitsOtp != kMockOtp) {
      state = state.copyWith(validationError: AppStrings.incorrectOtpError);
      return false;
    }

    final phone = '+91 $digitsPhone';
    final existing = _MockUserRegistry.get(phone);

    state = state.copyWith(
      clearError: true,
      phoneNumber: phone,
      status: existing == null
          ? AuthStatus.needsOnboarding
          : AuthStatus.authenticated,
      fullName: existing?.fullName ?? '',
      email: existing?.email ?? '',
      age: existing?.age ?? '',
      gender: existing?.gender ?? '',
      acceptedPolicies: existing != null,
    );
    return true;
  }

  void setGender(String gender) {
    state = state.copyWith(gender: gender, clearError: true);
  }

  void togglePolicyConsent(bool accepted) {
    state = state.copyWith(acceptedPolicies: accepted, clearError: true);
  }

  bool completeOnboarding({
    required String fullName,
    required String email,
    required String age,
  }) {
    if (!state.acceptedPolicies) {
      state = state.copyWith(validationError: AppStrings.policyConsentError);
      return false;
    }

    final parsedAge = int.tryParse(age.trim());
    if (fullName.trim().isEmpty ||
        !email.contains('@') ||
        parsedAge == null ||
        parsedAge <= 0 ||
        state.gender.isEmpty) {
      state = state.copyWith(validationError: AppStrings.mandatoryFieldsError);
      return false;
    }

    // Persist to mock registry so the user is recognised on next sign-in.
    _MockUserRegistry.put(
      state.phoneNumber,
      _MockUserProfile(
        fullName: fullName.trim(),
        email: email.trim(),
        age: age.trim(),
        gender: state.gender,
      ),
    );

    state = state.copyWith(
      clearError: true,
      fullName: fullName.trim(),
      email: email.trim(),
      age: age.trim(),
      status: AuthStatus.authenticated,
    );
    return true;
  }

  void requestDeletion() {
    state = state.copyWith(
      status: AuthStatus.pendingDeletion,
      deletionDeadlineDaysRemaining: 30,
      clearError: true,
    );
  }

  void recoverAccount() {
    state = state.copyWith(status: AuthStatus.authenticated, clearError: true);
  }

  void signOut() {
    state = const AuthState(status: AuthStatus.unauthenticated);
  }
}

/// Pre-authenticated test notifier for router/shell tests.
class AuthenticatedTestAuthNotifier extends AuthController {
  @override
  AuthState build() => const AuthState(
    status: AuthStatus.authenticated,
    phoneNumber: '+91 9876543210',
    fullName: 'Ananya Sharma',
    email: 'ananya@example.com',
    age: '29',
    gender: 'Female',
    acceptedPolicies: true,
  );
}

final authControllerProvider = NotifierProvider<AuthController, AuthState>(
  AuthController.new,
);
