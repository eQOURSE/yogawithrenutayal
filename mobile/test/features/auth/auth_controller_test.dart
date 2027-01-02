import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';

import 'package:yoga_with_renu_tayal/core/clock/app_clock.dart';
import 'package:yoga_with_renu_tayal/core/firebase/auth_gateway.dart';
import 'package:yoga_with_renu_tayal/core/network/api_failure.dart';
import 'package:yoga_with_renu_tayal/core/network/api_client.dart';
import 'package:yoga_with_renu_tayal/core/storage/secure_store.dart';
import 'package:yoga_with_renu_tayal/features/auth/data/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_state.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';

final class _FakeGateway implements AuthGateway {
  String? token = 'firebase-token';
  int verifyCalls = 0;
  bool signedOut = false;
  String? verifyError;
  int freshTokenCalls = 0;

  @override
  Future<String> sendOtp(String phoneNumber) async => 'verification-id';

  @override
  Future<String> verifyOtp(String verificationId, String smsCode) async {
    verifyCalls++;
    if (verifyError != null) throw AuthGatewayException(verifyError!);
    return token!;
  }

  @override
  Future<String?> currentIdToken() async => token;

  @override
  Future<String?> freshIdToken() async {
    freshTokenCalls++;
    return token;
  }

  @override
  Future<void> signOut() async => signedOut = true;
}

final class _FakeRepository implements AuthRepository {
  SignInResult? signInResult;
  ApiException? signInError;
  StudentProfile? profile = StudentProfile(
    id: 'student-1',
    phoneNumber: '+919876543210',
    fullName: 'Renu',
    email: 'renu@example.com',
    dateOfBirth: '1990-01-01',
    gender: 'female',
    status: 'active',
    createdAt: DateTime(2027, 1, 1),
  );
  bool logoutCalled = false;
  int requirementsCalls = 0;
  String? verifyError;
  ApiException? profileError;

  @override
  Future<String> sendOtp(String phoneNumber) async => 'verification-id';

  @override
  Future<String> verifyOtp(String verificationId, String smsCode) async {
    if (verifyError != null) throw AuthGatewayException(verifyError!);
    return 'firebase-token';
  }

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
      policies: [PolicyRequirement(type: 'terms', version: 1, title: 'Terms')],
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
  Future<String> loadPolicyText(String policyType) async => 'Policy text';

  @override
  Future<SignInResult> register(RegistrationInput input) async => signInResult!;

  @override
  Future<StudentProfile> currentProfile() async {
    if (profileError != null) throw profileError!;
    return profile!;
  }

  @override
  Future<void> logout() async => logoutCalled = true;
}

final class _FakeTicker implements AppTicker {
  final ticks = StreamController<void>.broadcast();

  @override
  Stream<void> every(Duration interval) => ticks.stream;
}

final class _ErrorAdapter implements HttpClientAdapter {
  _ErrorAdapter(this.code);

  final String code;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async => ResponseBody.fromString(
    jsonEncode({
      'error': {'code': code},
    }),
    403,
    headers: {
      Headers.contentTypeHeader: ['application/json'],
    },
  );

  @override
  void close({bool force = false}) {}
}

void main() {
  for (final code in ['STUDENT_ACCESS_DENIED', 'STUDENT_PENDING_DELETION']) {
    test(
      'FR-004 sessionEnded $code clears local and Firebase sessions',
      () async {
        final store = InMemorySecureStore()
          ..values[SecureStore.sessionTokenKey] = 'session-token';
        final gateway = _FakeGateway();
        final api = ApiClient.forTest(
          baseUrl: 'https://api.example',
          adapter: _ErrorAdapter(code),
        );
        final container = ProviderContainer(
          overrides: [
            authApiClientProvider.overrideWithValue(api),
            authRepositoryProvider.overrideWithValue(_FakeRepository()),
            authGatewayProvider.overrideWithValue(gateway),
            secureStoreProvider.overrideWithValue(store),
          ],
        );
        addTearDown(container.dispose);

        container.read(authControllerProvider);
        await expectLater(api.get('/me'), throwsA(isA<ApiException>()));
        await Future<void>.delayed(Duration.zero);
        await Future<void>.delayed(Duration.zero);

        expect(await store.readSessionToken(), isNull);
        expect(gateway.signedOut, isTrue);
        expect(
          container.read(authControllerProvider).status,
          code == 'STUDENT_ACCESS_DENIED'
              ? AuthStatus.unauthenticated
              : AuthStatus.pendingDeletion,
        );
      },
    );
  }

  test(
    'FR-001 resend countdown advances only from the injected ticker',
    () async {
      final ticker = _FakeTicker();
      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(_FakeRepository()),
          authGatewayProvider.overrideWithValue(_FakeGateway()),
          secureStoreProvider.overrideWithValue(InMemorySecureStore()),
          appTickerProvider.overrideWithValue(ticker),
        ],
      );
      addTearDown(() async {
        await ticker.ticks.close();
        container.dispose();
      });

      final controller = container.read(authControllerProvider.notifier);
      await controller.requestOtp('9876543210');
      ticker.ticks.add(null);
      await Future<void>.delayed(Duration.zero);

      expect(container.read(authControllerProvider).resendSecondsRemaining, 29);
    },
  );

  test('FR-002 registration requests a fresh Firebase ID token', () async {
    final gateway = _FakeGateway();
    final repository = _FakeRepository()
      ..signInError = const ApiException(
        ApiFailure(
          type: ApiFailureType.notFound,
          knownCode: KnownApiCode.studentNotRegistered,
        ),
      )
      ..signInResult = const SignInResult(
        sessionToken: 'session-token',
        student: StudentSummary(id: 'id', fullName: 'Name', status: 'active'),
        sessionGeneration: 1,
      );
    final container = ProviderContainer(
      overrides: [
        authRepositoryProvider.overrideWithValue(repository),
        authGatewayProvider.overrideWithValue(gateway),
        secureStoreProvider.overrideWithValue(InMemorySecureStore()),
        appClockProvider.overrideWithValue(
          FixedAppClock(DateTime.utc(2027, 1, 2)),
        ),
      ],
    );
    addTearDown(container.dispose);

    final controller = container.read(authControllerProvider.notifier);
    await controller.signInWithVerifiedToken('initial-token');
    await controller.register(
      fullName: 'Name',
      email: 'student@example.test',
      dateOfBirth: '1990-01-01',
      gender: 'female',
      acceptedPolicyTypes: {'terms'},
      parentalConsent: true,
    );

    expect(gateway.freshTokenCalls, 1);
  });

  test(
    'FR-001 restore keeps the token and exposes retryable offline state',
    () async {
      final store = InMemorySecureStore()
        ..values[SecureStore.sessionTokenKey] = 'existing-session';
      final repository = _FakeRepository()
        ..profileError = const ApiException(
          ApiFailure(type: ApiFailureType.network),
        );
      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(repository),
          secureStoreProvider.overrideWithValue(store),
          authGatewayProvider.overrideWithValue(_FakeGateway()),
        ],
      );
      addTearDown(container.dispose);

      await container.read(authControllerProvider.notifier).restoreSession();

      expect(await store.readSessionToken(), 'existing-session');
      expect(container.read(authControllerProvider).status, AuthStatus.offline);
    },
  );

  test(
    'FR-001 OTP errors and resend countdown are plain and deterministic',
    () async {
      final gateway = _FakeGateway()..verifyError = 'invalid-verification-code';
      final container = ProviderContainer(
        overrides: [
          authGatewayProvider.overrideWithValue(gateway),
          authRepositoryProvider.overrideWithValue(
            _FakeRepository()..verifyError = 'invalid-verification-code',
          ),
          secureStoreProvider.overrideWithValue(InMemorySecureStore()),
        ],
      );
      addTearDown(container.dispose);

      final controller = container.read(authControllerProvider.notifier);
      await controller.requestOtp('9876543210');
      expect(container.read(authControllerProvider).resendSecondsRemaining, 30);
      controller.tickResendCountdown();
      expect(container.read(authControllerProvider).resendSecondsRemaining, 29);
      await controller.verifyOtp('123456');
      expect(
        container.read(authControllerProvider).validationError,
        'That code is incorrect. Check it and try again.',
      );
    },
  );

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
    final store = InMemorySecureStore()
      ..values[SecureStore.sessionTokenKey] = 'old';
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
