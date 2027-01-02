import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/config/app_config.dart';
import 'package:yoga_with_renu_tayal/core/firebase/auth_gateway.dart';
import 'package:yoga_with_renu_tayal/core/firebase/firebase_auth_gateway.dart';
import 'package:yoga_with_renu_tayal/core/network/api_client.dart';
import 'package:yoga_with_renu_tayal/core/storage/secure_store.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';

final authGatewayProvider = Provider<AuthGateway>(
  (ref) => FirebaseAuthGateway(),
);

final secureStoreProvider = Provider<SecureStore>(
  (ref) => FlutterSecureStore(),
);

final authApiClientProvider = Provider<ApiClient>((ref) {
  final config = ref.watch(appConfigProvider);
  final store = ref.watch(secureStoreProvider);
  final gateway = ref.watch(authGatewayProvider);
  final client = ApiClient.fromConfig(
    config,
    sessionToken: store.readSessionToken,
    firebaseIdToken: gateway.currentIdToken,
  );
  ref.onDispose(client.dispose);
  return client;
});

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return RemoteAuthRepository(
    api: ref.watch(authApiClientProvider),
    gateway: ref.watch(authGatewayProvider),
  );
});

final class RemoteAuthRepository implements AuthRepository {
  const RemoteAuthRepository({required this.api, required this.gateway});

  final ApiClient api;
  final AuthGateway gateway;

  @override
  Future<String> sendOtp(String phoneNumber) => gateway.sendOtp(phoneNumber);

  @override
  Future<String> verifyOtp(String verificationId, String smsCode) =>
      gateway.verifyOtp(verificationId, smsCode);

  @override
  Future<SignInResult> signIn({
    required String idToken,
    required String deviceId,
  }) async {
    final response = await api.post<Map<String, dynamic>>(
      '/auth/student/sessions',
      data: {'idToken': idToken, 'deviceId': deviceId},
    );
    return _session(response.data!);
  }

  @override
  Future<RegistrationRequirements> loadRequirements() async {
    final response = await api.get<Map<String, dynamic>>(
      '/auth/student/registration-requirements',
    );
    final data = response.data!;
    return RegistrationRequirements(
      policies: _policies(data['policies']),
      parentalConsent: _parentalConsent(data['parentalConsent']),
      genders: [for (final gender in data['genders'] as List) gender as String],
      minimumAgeWithoutConsent: (data['minimumAgeWithoutConsent'] as num)
          .toInt(),
    );
  }

  @override
  Future<String> loadPolicyText(String policyType) async {
    final response = await api.get<Map<String, dynamic>>(
      '/policies/$policyType/current',
    );
    return response.data!['body'] as String;
  }

  @override
  Future<SignInResult> register(RegistrationInput input) async {
    final response = await api.post<Map<String, dynamic>>(
      '/auth/student/registrations',
      data: {
        'idToken': input.idToken,
        'deviceId': input.deviceId,
        'fullName': input.fullName,
        'email': input.email,
        'dateOfBirth': input.dateOfBirth,
        'gender': input.gender,
        'acceptedPolicies': [
          for (final policy in input.acceptedPolicies)
            {'type': policy.type, 'version': policy.version},
        ],
        if (input.parentalConsent case final consent?)
          'parentalConsent': {
            'version': consent.version,
            'accepted': consent.accepted,
          },
      },
    );
    return _session(response.data!);
  }

  @override
  Future<StudentProfile> currentProfile() async {
    final response = await api.get<Map<String, dynamic>>('/me');
    final data = response.data!;
    return StudentProfile(
      id: data['id'] as String,
      phoneNumber: data['phoneNumber'] as String,
      fullName: data['fullName'] as String,
      email: data['email'] as String,
      dateOfBirth: data['dateOfBirth'] as String,
      gender: data['gender'] as String,
      status: data['status'] as String,
      createdAt: DateTime.parse(data['createdAt'] as String),
    );
  }

  @override
  Future<void> logout() => api.delete<void>('/auth/student/sessions/current');

  SignInResult _session(Map<String, dynamic> data) => SignInResult(
    sessionToken: data['sessionToken'] as String,
    student: StudentSummary(
      id: (data['student'] as Map)['id'] as String,
      fullName: (data['student'] as Map)['fullName'] as String,
      status: (data['student'] as Map)['status'] as String,
    ),
    sessionGeneration: (data['sessionGeneration'] as num).toInt(),
  );

  List<PolicyRequirement> _policies(Object? value) => [
    for (final item in value as List) _policy(item as Map),
  ];

  PolicyRequirement _policy(Object? value) {
    final item = value as Map;
    return PolicyRequirement(
      type: item['type'] as String,
      version: (item['version'] as num).toInt(),
      title: item['title'] as String,
    );
  }

  PolicyRequirement _parentalConsent(Object? value) {
    final item = value as Map;
    return PolicyRequirement(
      type: 'parental_consent',
      version: (item['version'] as num).toInt(),
      title: item['title'] as String,
    );
  }
}
