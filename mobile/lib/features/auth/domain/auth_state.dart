/// Authentication and account lifecycle states (`FR-001`–`FR-011`).
enum AuthStatus {
  unauthenticated,
  needsOnboarding,
  pendingDeletion,
  authenticated,
}

/// Pure-Dart device summary for single-device session management (`FR-003`–`FR-004`).
class ActiveDeviceInfo {
  const ActiveDeviceInfo({
    required this.deviceName,
    required this.platformLabel,
    required this.verifiedMethodLabel,
  });

  final String deviceName;
  final String platformLabel;
  final String verifiedMethodLabel;
}

/// Pure-Dart authentication state.
class AuthState {
  const AuthState({
    required this.status,
    this.phoneNumber = '',
    this.fullName = '',
    this.email = '',
    this.age = '',
    this.gender = '',
    this.acceptedPolicies = false,
    this.acceptedPolicyVersion = 'v1.0',
    this.resendSecondsRemaining = 24,
    this.validationError,
    this.activeDevice = const ActiveDeviceInfo(
      deviceName: 'Current Device',
      platformLabel: 'Android / iOS',
      verifiedMethodLabel: 'Verified via OTP',
    ),
    this.deletionDeadlineDaysRemaining = 30,
  });

  final AuthStatus status;
  final String phoneNumber;
  final String fullName;
  final String email;
  final String age;
  final String gender;
  final bool acceptedPolicies;
  final String acceptedPolicyVersion;
  final int resendSecondsRemaining;
  final String? validationError;
  final ActiveDeviceInfo activeDevice;
  final int deletionDeadlineDaysRemaining;

  bool get isAuthenticated => status == AuthStatus.authenticated;

  AuthState copyWith({
    AuthStatus? status,
    String? phoneNumber,
    String? fullName,
    String? email,
    String? age,
    String? gender,
    bool? acceptedPolicies,
    String? acceptedPolicyVersion,
    int? resendSecondsRemaining,
    String? validationError,
    bool clearError = false,
    ActiveDeviceInfo? activeDevice,
    int? deletionDeadlineDaysRemaining,
  }) {
    return AuthState(
      status: status ?? this.status,
      phoneNumber: phoneNumber ?? this.phoneNumber,
      fullName: fullName ?? this.fullName,
      email: email ?? this.email,
      age: age ?? this.age,
      gender: gender ?? this.gender,
      acceptedPolicies: acceptedPolicies ?? this.acceptedPolicies,
      acceptedPolicyVersion:
          acceptedPolicyVersion ?? this.acceptedPolicyVersion,
      resendSecondsRemaining:
          resendSecondsRemaining ?? this.resendSecondsRemaining,
      validationError: clearError
          ? null
          : (validationError ?? this.validationError),
      activeDevice: activeDevice ?? this.activeDevice,
      deletionDeadlineDaysRemaining:
          deletionDeadlineDaysRemaining ?? this.deletionDeadlineDaysRemaining,
    );
  }
}
