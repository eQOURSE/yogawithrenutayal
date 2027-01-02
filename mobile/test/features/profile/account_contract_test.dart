import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/clock/app_clock.dart';
import 'package:yoga_with_renu_tayal/core/firebase/auth_gateway.dart';
import 'package:yoga_with_renu_tayal/core/network/api_client.dart';
import 'package:yoga_with_renu_tayal/core/storage/secure_store.dart';
import 'package:yoga_with_renu_tayal/features/auth/data/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_state.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';
import 'package:yoga_with_renu_tayal/features/profile/data/account_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/domain/account_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/presentation/account_actions.dart';

const _profile = {
  'id': 'test-student',
  'phoneNumber': '+910000000001',
  'fullName': 'Test Student',
  'email': 'student@example.test',
  'dateOfBirth': '1999-01-02',
  'gender': 'female',
  'status': 'active',
  'createdAt': '2027-01-01T00:00:00Z',
};
const _deletion = {
  'status': 'pending_deletion',
  'purgeAfter': '2027-02-01T20:30:00Z',
};
const _session = {
  'sessionToken': 'test-session',
  'student': {
    'id': 'test-student',
    'fullName': 'Test Student',
    'status': 'active',
  },
  'sessionGeneration': 1,
};

class _Gateway implements AuthGateway, AccountAuthGateway {
  final events = <String>[];
  String? phoneError;

  @override
  Future<String> sendAccountOtp(String phoneNumber) async => 'challenge';
  @override
  Future<void> updatePhone(String verificationId, String smsCode) async {
    events.add('update');
    if (phoneError case final code?) throw AuthGatewayException(code);
  }

  @override
  Future<void> reauthenticate(String verificationId, String smsCode) async {
    events.add('reauthenticate');
  }

  @override
  Future<String?> freshIdToken() async {
    events.add('fresh token');
    return 'fresh-test-token';
  }

  @override
  Future<String?> currentIdToken() async => 'cached-test-token';
  @override
  Future<String> sendOtp(String phoneNumber) => sendAccountOtp(phoneNumber);
  @override
  Future<String> verifyOtp(String verificationId, String smsCode) async =>
      throw UnsupportedError('Sign-in during a sensitive action');
  @override
  Future<void> signOut() async => events.add('sign out');
}

class _Adapter implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  bool phoneFails = false;
  bool recoveryClosed = false;
  bool badProfile = false;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? stream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final (status, body) = switch ((options.method, options.uri.path)) {
      ('GET', '/v1/me') => (200, _profile),
      ('POST', '/v1/auth/student/sessions') => (
        403,
        {
          'error': {
            'code': 'STUDENT_PENDING_DELETION',
            'message': 'Server message',
            'details': {'purgeAfter': _deletion['purgeAfter']},
          },
        },
      ),
      ('PATCH', '/v1/me') when badProfile => (
        400,
        {
          'error': {
            'code': 'VALIDATION_FAILED',
            'message': 'Server message',
            'details': [
              {
                'path': ['email'],
                'code': 'invalid_format',
                'message': 'Server detail',
              },
            ],
          },
        },
      ),
      ('PATCH', '/v1/me') => (200, _profile),
      ('POST', '/v1/me/phone') when phoneFails => (
        503,
        {
          'error': {'code': 'SERVICE_UNAVAILABLE', 'message': 'Server message'},
        },
      ),
      ('POST', '/v1/me/phone') => (200, _profile),
      ('POST', '/v1/me/deletion') => (200, _deletion),
      ('POST', '/v1/auth/student/recovery') when recoveryClosed => (
        410,
        {
          'error': {
            'code': 'RECOVERY_WINDOW_CLOSED',
            'message': 'Server message',
          },
        },
      ),
      ('POST', '/v1/auth/student/recovery') => (201, _session),
      _ => throw StateError('Unexpected request'),
    };
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _Logger implements ApiLogger {
  final entries = <String>[];
  @override
  void debug({required String method, required String path, int? status}) =>
      entries.add('$method $path $status');
}

void main() {
  late _Gateway gateway;
  late _Adapter adapter;
  late AccountRepository repository;
  late AccountActions actions;
  late _Logger logger;
  late ProviderContainer container;
  late InMemorySecureStore store;

  setUp(() {
    gateway = _Gateway();
    adapter = _Adapter();
    logger = _Logger();
    final api = ApiClient.forTest(
      baseUrl: 'https://example.test',
      adapter: adapter,
      logger: logger,
    );
    addTearDown(api.dispose);
    final authRepository = RemoteAuthRepository(api: api, gateway: gateway);
    repository = RemoteAccountRepository(api, authRepository);
    store = InMemorySecureStore();
    actions = AccountActions(repository, gateway, store);
    container = ProviderContainer(
      overrides: [
        authApiClientProvider.overrideWithValue(api),
        authRepositoryProvider.overrideWithValue(authRepository),
        secureStoreProvider.overrideWithValue(store),
        authGatewayProvider.overrideWithValue(gateway),
      ],
    );
    addTearDown(container.dispose);
  });

  test('FR-005 FR-007 FR-009 exact response fixture keys match OpenAPI', () {
    final spec =
        jsonDecode(File('../docs/api/openapi.json').readAsStringSync()) as Map;
    final schemas = spec['components']['schemas'] as Map;
    void check(Map fixture, Map schema) {
      final properties = schema['properties'] as Map;
      expect(fixture.keys, unorderedEquals(properties.keys));
      for (final entry in fixture.entries) {
        if (entry.value is Map) {
          check(entry.value as Map, properties[entry.key] as Map);
        }
      }
    }

    for (final (method, path, status, fixture) in [
      ('get', '/v1/me', '200', _profile),
      ('patch', '/v1/me', '200', _profile),
      ('post', '/v1/me/phone', '200', _profile),
      ('post', '/v1/me/deletion', '200', _deletion),
      ('post', '/v1/auth/student/recovery', '201', _session),
    ]) {
      final reference =
          spec['paths'][path][method]['responses'][status]['content']['application/json']['schema'][r'$ref']
              as String;
      check(fixture, schemas[reference.split('/').last] as Map);
    }
  });

  test(
    'FR-005 loads profile and sends each changed field on its own',
    () async {
      final profile = await repository.profile();
      expect(profile.email, _profile['email']);
      for (final field in [
        ProfileField.fullName,
        ProfileField.email,
        ProfileField.dateOfBirth,
        ProfileField.gender,
      ]) {
        final change = ProfileEdit.fromProfile(
          profile,
          fullName: field == ProfileField.fullName
              ? 'Updated Student'
              : profile.fullName,
          email: field == ProfileField.email
              ? 'other@example.test'
              : profile.email,
          dateOfBirth: field == ProfileField.dateOfBirth
              ? '2009-01-03'
              : profile.dateOfBirth,
          gender: field == ProfileField.gender ? 'other' : profile.gender,
        );
        expect(change.fields.keys, [field]);
        await repository.updateProfile(change);
        expect((adapter.requests.last.data as Map).keys, [field.name]);
      }
    },
  );

  test(
    'FR-007 FR-008 deletion clears storage and signs Firebase out',
    () async {
      final auth = container.read(authControllerProvider.notifier);
      await store.saveSessionToken('existing-test-session');
      await auth.restoreSession();
      expect(container.read(authControllerProvider).isAuthenticated, isTrue);
      final date = await actions.delete(
        'challenge',
        '123456',
        deletionConfirmation,
      );
      await auth.finishAccountDeletion(date);
      final state = container.read(authControllerProvider);
      expect(await store.readSessionToken(), isNull);
      expect(gateway.events.last, 'sign out');
      expect(state.status, AuthStatus.pendingDeletion);
      expect(state.deletionRequested, isTrue);
      expect(DateTime.parse(state.purgeAfter!), date);
    },
  );

  test(
    'FR-009 pending sign-in retains Firebase and recovery saves the session',
    () async {
      final auth = container.read(authControllerProvider.notifier);
      await auth.signInWithVerifiedToken('test-sign-in-token');
      final pending = container.read(authControllerProvider);
      expect(pending.status, AuthStatus.pendingDeletion);
      expect(pending.purgeAfter, _deletion['purgeAfter']);
      expect(gateway.events, isNot(contains('sign out')));

      await auth.acceptRecoveredSession(await actions.restore());
      expect(await store.readSessionToken(), 'test-session');
      expect(
        container.read(authControllerProvider).status,
        AuthStatus.authenticated,
      );
    },
  );

  test('FR-131 checks the IST birthday boundary and sends the current consent version', () async {
    final clock = FixedAppClock(DateTime.utc(2027, 1, 2, 18, 29));
    const edit = ProfileEdit({
      ProfileField.dateOfBirth: '2009-01-03',
    }, consentVersion: 3);
    expect(edit.needsConsent(clock.istNow(), 18), isTrue);
    clock.advance(const Duration(minutes: 1));
    expect(edit.needsConsent(clock.istNow(), 18), isFalse);
    await repository.updateProfile(edit);
    expect(adapter.requests.last.data, {
      'dateOfBirth': '2009-01-03',
      'parentalConsent': {'version': 3, 'accepted': true},
    });
  });

  test(
    'FR-005 validation maps field paths without exposing server text',
    () async {
      adapter.badProfile = true;
      await expectLater(
        repository.updateProfile(
          const ProfileEdit({ProfileField.email: 'bad'}),
        ),
        throwsA(
          isA<AccountFailure>().having((error) => error.fields, 'fields', {
            ProfileField.email,
          }),
        ),
      );
    },
  );

  test(
    'FR-005 Firebase phone errors are plain and backend retry skips OTP',
    () async {
      gateway.phoneError = 'credential-already-in-use';
      await expectLater(
        actions.verifyNewPhone('challenge', '123456'),
        throwsA(
          predicate<Object>(
            (error) =>
                accountErrorMessage(error) == 'That number is already in use.',
          ),
        ),
      );
      expect(adapter.requests, isEmpty);
      gateway.phoneError = null;
      gateway.events.clear();
      await actions.verifyNewPhone('challenge', '123456');
      adapter.phoneFails = true;
      await expectLater(
        actions.syncPhone('+910000000001'),
        throwsA(isA<AccountFailure>()),
      );
      adapter.phoneFails = false;
      await actions.syncPhone('+910000000001');
      expect(gateway.events, ['update', 'fresh token', 'fresh token']);
      expect(adapter.requests.first.data, {'idToken': 'fresh-test-token'});
      expect(adapter.requests.last.uri.path, '/v1/me');
      expect(logger.entries.join(' '), isNot(contains('fresh-test-token')));
      expect(logger.entries.join(' '), isNot(contains('123456')));
      expect(logger.entries.join(' '), isNot(contains('+910000000001')));
    },
  );

  test('FR-007 FR-008 deletion requires challenge, OTP and exact phrase, then returns IST date', () async {
    for (final (challenge, phrase) in [
      ('', deletionConfirmation),
      ('challenge', 'delete my account'),
    ]) {
      await expectLater(
        actions.delete(challenge, '123456', phrase),
        throwsA(isA<AccountFailure>()),
      );
    }
    expect(adapter.requests, isEmpty);
    expect(gateway.events, isEmpty);
    final date = await actions.delete(
      'challenge',
      '123456',
      deletionConfirmation,
    );
    expect(gateway.events, ['reauthenticate', 'fresh token']);
    expect(adapter.requests.single.data, {
      'idToken': 'fresh-test-token',
      'confirmation': deletionConfirmation,
    });
    expect(
      accountIstDate(date, FixedAppClock(DateTime.utc(2027))),
      '2/2/2027 02:00 IST',
    );
  });

  test(
    'FR-009 FR-011 restore uses a fresh token and maps a 410 response',
    () async {
      expect((await actions.restore()).sessionToken, 'test-session');
      expect(adapter.requests.single.data, {
        'idToken': 'fresh-test-token',
        'deviceId': isA<String>(),
        'confirmation': recoveryConfirmation,
      });
      adapter.recoveryClosed = true;
      await expectLater(
        actions.restore(),
        throwsA(
          isA<AccountFailure>().having(
            (failure) => failure.kind,
            'kind',
            AccountFailureKind.windowClosed,
          ),
        ),
      );
    },
  );
}
