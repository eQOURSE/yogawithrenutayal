import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';

abstract interface class AccountRepository {
  Future<StudentProfile> profile();
  Future<RegistrationRequirements> requirements();
  Future<StudentProfile> updateProfile(ProfileEdit edit);
  Future<void> updatePhone(String idToken);
  Future<DateTime> deleteAccount(String idToken, String confirmation);
  Future<SignInResult> recover(String idToken, String deviceId);
}

const deletionConfirmation = 'DELETE MY ACCOUNT';
const recoveryConfirmation = 'RESTORE MY ACCOUNT';

enum ProfileField { fullName, email, dateOfBirth, gender, parentalConsent }

final class ProfileEdit {
  const ProfileEdit(this.fields, {this.consentVersion});

  factory ProfileEdit.fromProfile(
    StudentProfile profile, {
    required String fullName,
    required String email,
    required String dateOfBirth,
    required String gender,
  }) => ProfileEdit({
    if (fullName.trim() != profile.fullName)
      ProfileField.fullName: fullName.trim(),
    if (email.trim() != profile.email) ProfileField.email: email.trim(),
    if (dateOfBirth != profile.dateOfBirth)
      ProfileField.dateOfBirth: dateOfBirth,
    if (gender != profile.gender) ProfileField.gender: gender,
  });

  final Map<ProfileField, String> fields;
  final int? consentVersion;

  bool needsConsent(DateTime today, int minimumAge) {
    final value = fields[ProfileField.dateOfBirth];
    final dob = value == null ? null : DateTime.tryParse(value);
    if (dob == null) return false;
    final birthday = DateTime.utc(dob.year + minimumAge, dob.month, dob.day);
    return DateTime.utc(today.year, today.month, today.day).isBefore(birthday);
  }
}

enum AccountFailureKind {
  offline,
  validation,
  windowClosed,
  phoneInUse,
  phoneUnchanged,
  unavailable,
}

final class AccountFailure implements Exception {
  const AccountFailure(this.kind, {this.fields = const {}});

  final AccountFailureKind kind;
  final Set<ProfileField> fields;
}
