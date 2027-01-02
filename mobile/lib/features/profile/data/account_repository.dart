import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/firebase/auth_gateway.dart';
import 'package:yoga_with_renu_tayal/core/firebase/firebase_auth_gateway.dart';
import 'package:yoga_with_renu_tayal/core/network/api_client.dart';
import 'package:yoga_with_renu_tayal/core/network/api_failure.dart';
import 'package:yoga_with_renu_tayal/features/auth/data/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/domain/account_repository.dart';

final accountAuthGatewayProvider = Provider<AccountAuthGateway>(
  (ref) => FirebaseAuthGateway(),
);

final accountRepositoryProvider = Provider<AccountRepository>(
  (ref) => RemoteAccountRepository(
    ref.watch(authApiClientProvider),
    ref.watch(authRepositoryProvider),
  ),
);

final class RemoteAccountRepository implements AccountRepository {
  const RemoteAccountRepository(this._api, this._auth);

  final ApiClient _api;
  final AuthRepository _auth;

  @override
  Future<StudentProfile> profile() => _request(_auth.currentProfile);

  @override
  Future<RegistrationRequirements> requirements() =>
      _request(_auth.loadRequirements);

  @override
  Future<StudentProfile> updateProfile(ProfileEdit edit) => _request(() async {
    final response = await _api.patch<Map<String, dynamic>>(
      '/me',
      data: {
        for (final entry in edit.fields.entries) entry.key.name: entry.value,
        if (edit.consentVersion case final version?)
          'parentalConsent': {'version': version, 'accepted': true},
      },
    );
    return _profile(response.data!);
  });

  @override
  Future<void> updatePhone(String idToken) => _request(() async {
    await _api.post<Map<String, dynamic>>(
      '/me/phone',
      data: {'idToken': idToken},
    );
  });

  @override
  Future<DateTime> deleteAccount(String idToken, String confirmation) =>
      _request(() async {
        final response = await _api.post<Map<String, dynamic>>(
          '/me/deletion',
          data: {'idToken': idToken, 'confirmation': confirmation},
        );
        return DateTime.parse(response.data!['purgeAfter'] as String);
      });

  @override
  Future<SignInResult> recover(String idToken, String deviceId) =>
      _request(() async {
        final response = await _api.post<Map<String, dynamic>>(
          '/auth/student/recovery',
          data: {
            'idToken': idToken,
            'deviceId': deviceId,
            'confirmation': recoveryConfirmation,
          },
        );
        final data = response.data!;
        final student = data['student'] as Map<String, dynamic>;
        return SignInResult(
          sessionToken: data['sessionToken'] as String,
          student: StudentSummary(
            id: student['id'] as String,
            fullName: student['fullName'] as String,
            status: student['status'] as String,
          ),
          sessionGeneration: data['sessionGeneration'] as int,
        );
      });

  StudentProfile _profile(Map<String, dynamic> data) => StudentProfile(
    id: data['id'] as String,
    phoneNumber: data['phoneNumber'] as String,
    fullName: data['fullName'] as String,
    email: data['email'] as String,
    dateOfBirth: data['dateOfBirth'] as String,
    gender: data['gender'] as String,
    status: data['status'] as String,
    createdAt: DateTime.parse(data['createdAt'] as String),
  );

  Future<T> _request<T>(Future<T> Function() run) async {
    try {
      return await run();
    } on ApiException catch (error) {
      final failure = error.failure;
      final fields = <ProfileField>{};
      final details = failure.details;
      if (failure.knownCode == KnownApiCode.validationFailed &&
          details is List) {
        for (final issue in details) {
          if (issue is! Map) continue;
          final path = issue['path'];
          if (path is List && path.isNotEmpty) {
            fields.addAll(
              ProfileField.values.where((field) => field.name == path.first),
            );
          }
        }
      }
      final kind = switch (failure.backendCode) {
        'RECOVERY_WINDOW_CLOSED' => AccountFailureKind.windowClosed,
        'PHONE_IN_USE' => AccountFailureKind.phoneInUse,
        'PHONE_UNCHANGED' => AccountFailureKind.phoneUnchanged,
        'VALIDATION_FAILED' => AccountFailureKind.validation,
        _ when failure.type == ApiFailureType.network =>
          AccountFailureKind.offline,
        _ => AccountFailureKind.unavailable,
      };
      throw AccountFailure(kind, fields: fields);
    }
  }
}
