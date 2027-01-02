import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';

/// Authentication and account lifecycle states (`FR-001`–`FR-011`).
enum AuthStatus {
  initializing,
  unauthenticated,
  offline,
  needsOnboarding,
  pendingDeletion,
  sessionReplaced,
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
    this.dateOfBirth = '',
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
    this.verificationId = '',
    this.otpSent = false,
    this.isLoading = false,
    this.requirements,
    this.fieldErrors = const {},
    this.purgeAfter,
    this.recoveryNeedsSignIn = false,
    this.deletionRequested = false,
  });

  final AuthStatus status;
  final String phoneNumber;
  final String fullName;
  final String email;
  final String age;
  final String dateOfBirth;
  final String gender;
  final bool acceptedPolicies;
  final String acceptedPolicyVersion;
  final int resendSecondsRemaining;
  final String? validationError;
  final ActiveDeviceInfo activeDevice;
  final String verificationId;
  final bool otpSent;
  final bool isLoading;
  final RegistrationRequirements? requirements;
  final Map<String, String> fieldErrors;
  final String? purgeAfter;
  final bool recoveryNeedsSignIn;
  final bool deletionRequested;

  bool get isAuthenticated => status == AuthStatus.authenticated;

  AuthState copyWith({
    AuthStatus? status,
    String? phoneNumber,
    String? fullName,
    String? email,
    String? age,
    String? dateOfBirth,
    String? gender,
    bool? acceptedPolicies,
    String? acceptedPolicyVersion,
    int? resendSecondsRemaining,
    String? validationError,
    bool clearError = false,
    ActiveDeviceInfo? activeDevice,
    String? verificationId,
    bool? otpSent,
    bool? isLoading,
    RegistrationRequirements? requirements,
    Map<String, String>? fieldErrors,
    String? purgeAfter,
    bool? recoveryNeedsSignIn,
    bool? deletionRequested,
  }) {
    return AuthState(
      status: status ?? this.status,
      phoneNumber: phoneNumber ?? this.phoneNumber,
      fullName: fullName ?? this.fullName,
      email: email ?? this.email,
      age: age ?? this.age,
      dateOfBirth: dateOfBirth ?? this.dateOfBirth,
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
      verificationId: verificationId ?? this.verificationId,
      otpSent: otpSent ?? this.otpSent,
      isLoading: isLoading ?? this.isLoading,
      requirements: requirements ?? this.requirements,
      fieldErrors: fieldErrors ?? this.fieldErrors,
      purgeAfter: purgeAfter ?? this.purgeAfter,
      recoveryNeedsSignIn: recoveryNeedsSignIn ?? this.recoveryNeedsSignIn,
      deletionRequested: deletionRequested ?? this.deletionRequested,
    );
  }
}
