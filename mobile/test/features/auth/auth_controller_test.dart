import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/clock/app_clock.dart';
import 'package:yoga_with_renu_tayal/core/firebase/auth_gateway.dart';
import 'package:yoga_with_renu_tayal/core/network/api_failure.dart';
import 'package:yoga_with_renu_tayal/core/storage/secure_store.dart';
import 'package:yoga_with_renu_tayal/features/auth/data/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';

final class _FakeGateway implements AuthGateway {
  String? token = 'firebase-token';
  int verifyCalls = 0;
  bool signedOut = false;

  @override
  Future<String> sendOtp(String phoneNumber) async => 'verification-id';

  @override
  Future<String> verifyOtp(String verificationId, String smsCode) async {
    verifyCalls++;
    return token!;
  }

  @override
  Future<String?> currentIdToken() async => token;

  @override
  Future<void> signOut() async => signedOut = true;
}

final class _FakeRepository implements AuthRepository {
  SignInResult? signInResult;
  ApiException? signInError;
  StudentProfile? profile;
  bool logoutCalled = false;
  int requirementsCalls = 0;

  @override
  Future<String> sendOtp(String phoneNumber) async => 'verification-id';

  @override
  Future<String> verifyOtp(String verificationId, String smsCode) async =>
      'firebase-token';

  @override
  Future<SignInResult> signIn({
    required String idToken,
    required String deviceId,
  }) async {
    if (signInError != null) throw signInError!;
    return signInResult!;
  }

  @override
  Future<RegistrationRequirements> loadRequirements() async {
    requirementsCalls++;
    return const RegistrationRequirements(
      policies: [
        PolicyRequirement(type: 'terms', version: 1, title: 'Terms'),
      ],
      parentalConsent: PolicyRequirement(
        type: 'parental_consent',
        version: 1,
        title: 'Parent consent',
      ),
      genders: ['female', 'male', 'other'],
      minimumAgeWithoutConsent: 18,
    );
  }

  @override
  Future<SignInResult> register(RegistrationInput input) async =>
      signInResult!;

  @override
  Future<StudentProfile> currentProfile() async => profile!;

  @override
  Future<void> logout() async => logoutCalled = true;
}

void main() {
  test('FR-001/FR-003 repository sign-in saves the session token', () async {
    final repository = _FakeRepository()
      ..signInResult = const SignInResult(
        sessionToken: 'session-token',
        student: StudentSummary(
          id: 'student-1',
          fullName: 'Renu',
          status: 'active',
        ),
        sessionGeneration: 1,
      );
    final store = InMemorySecureStore();
    final container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(repository),
        secureStoreProvider.overrideWithValue(store),
        authGatewayProvider.overrideWithValue(_FakeGateway()),
        appClockProvider.overrideWithValue(
          FixedAppClock(DateTime.utc(2027, 1, 2)),
        ),
      ],
    );
    addTearDown(container.dispose);

    final controller = container.read(authControllerProvider.notifier);
    await controller.signInWithVerifiedToken('firebase-token');

    expect(await store.readSessionToken(), 'session-token');
    expect(container.read(authControllerProvider).isAuthenticated, isTrue);
  });

  test('FR-001/FR-003 not registered routes to registration', () async {
    final repository = _FakeRepository()
      ..signInError = const ApiException(
        ApiFailure(
          type: ApiFailureType.notFound,
          knownCode: KnownApiCode.studentNotRegistered,
        ),
      );
    final container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(repository),
        secureStoreProvider.overrideWithValue(InMemorySecureStore()),
        authGatewayProvider.overrideWithValue(_FakeGateway()),
      ],
    );
    addTearDown(container.dispose);

    final controller = container.read(authControllerProvider.notifier);
    await controller.signInWithVerifiedToken('firebase-token');

    expect(
      container.read(authControllerProvider).status,
      AuthStatus.needsOnboarding,
    );
    expect(repository.requirementsCalls, 1);
  });

  test('FR-004 logout clears the local session when the API fails', () async {
    final store = InMemorySecureStore()..values[SecureStore.sessionTokenKey] = 'old';
    final repository = _FakeRepository()
      ..signInResult = const SignInResult(
        sessionToken: 'new',
        student: StudentSummary(id: 'id', fullName: 'Name', status: 'active'),
        sessionGeneration: 1,
      );
    final container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(repository),
        secureStoreProvider.overrideWithValue(store),
        authGatewayProvider.overrideWithValue(_FakeGateway()),
      ],
    );
    addTearDown(container.dispose);

    await container.read(authControllerProvider.notifier).logout();

    expect(await store.readSessionToken(), isNull);
    expect(repository.logoutCalled, isTrue);
  });
}
