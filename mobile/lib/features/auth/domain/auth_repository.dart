abstract interface class AuthRepository {
  Future<String> sendOtp(String phoneNumber);

  Future<String> verifyOtp(String verificationId, String smsCode);

  Future<SignInResult> signIn({
    required String idToken,
    required String deviceId,
  });

  Future<RegistrationRequirements> loadRequirements();

  Future<String> loadPolicyText(String policyType);

  Future<SignInResult> register(RegistrationInput input);

  Future<StudentProfile> currentProfile();

  Future<void> logout();
}

final class PolicyRequirement {
  const PolicyRequirement({
    required this.type,
    required this.version,
    required this.title,
  });

  final String type;
  final int version;
  final String title;
}

final class RegistrationRequirements {
  const RegistrationRequirements({
    required this.policies,
    required this.parentalConsent,
    required this.genders,
    required this.minimumAgeWithoutConsent,
  });

  final List<PolicyRequirement> policies;
  final PolicyRequirement parentalConsent;
  final List<String> genders;
  final int minimumAgeWithoutConsent;
}

final class StudentSummary {
  const StudentSummary({
    required this.id,
    required this.fullName,
    required this.status,
  });

  final String id;
  final String fullName;
  final String status;
}

final class SignInResult {
  const SignInResult({
    required this.sessionToken,
    required this.student,
    required this.sessionGeneration,
  });

  final String sessionToken;
  final StudentSummary student;
  final int sessionGeneration;
}

final class StudentProfile {
  const StudentProfile({
    required this.id,
    required this.phoneNumber,
    required this.fullName,
    required this.email,
    required this.dateOfBirth,
    required this.gender,
    required this.status,
    required this.createdAt,
  });

  final String id;
  final String phoneNumber;
  final String fullName;
  final String email;
  final String dateOfBirth;
  final String gender;
  final String status;
  final DateTime createdAt;
}

final class RegistrationInput {
  const RegistrationInput({
    required this.idToken,
    required this.deviceId,
    required this.fullName,
    required this.email,
    required this.dateOfBirth,
    required this.gender,
    required this.acceptedPolicies,
    this.parentalConsent,
  });

  final String idToken;
  final String deviceId;
  final String fullName;
  final String email;
  final String dateOfBirth;
  final String gender;
  final List<PolicyRequirement> acceptedPolicies;
  final PolicyAcceptance? parentalConsent;
}

final class PolicyAcceptance {
  const PolicyAcceptance({required this.version, required this.accepted});

  final int version;
  final bool accepted;
}
