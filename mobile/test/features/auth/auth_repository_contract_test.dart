import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:yoga_with_renu_tayal/core/firebase/auth_gateway.dart';
import 'package:yoga_with_renu_tayal/core/network/api_client.dart';
import 'package:yoga_with_renu_tayal/features/auth/data/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';

final class _Adapter implements HttpClientAdapter {
  _Adapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions) handler;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) => handler(options);

  @override
  void close({bool force = false}) {}
}

ResponseBody _json(int status, Object body) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: ['application/json'],
  },
);

final class _Gateway implements AuthGateway {
  @override
  Future<String> sendOtp(String phoneNumber) async => 'verification-id';

  @override
  Future<String> verifyOtp(String verificationId, String smsCode) async =>
      'firebase-token';

  @override
  Future<String?> currentIdToken() async => 'firebase-token';

  @override
  Future<String?> freshIdToken() async => 'fresh-token';

  @override
  Future<void> signOut() async {}
}

void main() {
  test(
    'FR-002 contract parses exact registration requirements schema',
    () async {
      final api = ApiClient.forTest(
        baseUrl: 'https://api.example',
        adapter: _Adapter(
          (request) async => _json(200, {
            'policies': [
              {'type': 'terms', 'version': 3, 'title': 'Terms'},
            ],
            'parentalConsent': {'version': 2, 'title': 'Parental consent'},
            'genders': ['female', 'male', 'other'],
            'minimumAgeWithoutConsent': 18,
          }),
        ),
      );
      final requirements = await RemoteAuthRepository(
        api: api,
        gateway: _Gateway(),
      ).loadRequirements();

      expect(requirements.policies.single.type, 'terms');
      expect(requirements.parentalConsent.type, 'parental_consent');
      expect(requirements.parentalConsent.version, 2);
    },
  );

  test(
    'FR-006 contract reads policy body from the exact policy schema',
    () async {
      final api = ApiClient.forTest(
        baseUrl: 'https://api.example',
        adapter: _Adapter(
          (request) async => _json(200, {
            'type': 'terms',
            'version': 3,
            'title': 'Terms',
            'body': 'The policy body',
            'publishedAt': '2027-01-01T00:00:00Z',
          }),
        ),
      );
      final body = await RemoteAuthRepository(
        api: api,
        gateway: _Gateway(),
      ).loadPolicyText('terms');

      expect(body, 'The policy body');
    },
  );

  test('FR-001 contract parses exact session and profile schemas', () async {
    final api = ApiClient.forTest(
      baseUrl: 'https://api.example',
      adapter: _Adapter((request) async {
        if (request.path.endsWith('/sessions')) {
          return _json(201, {
            'sessionToken': 'session-token',
            'student': {
              'id': 'student-1',
              'fullName': 'Renu',
              'status': 'active',
            },
            'sessionGeneration': 4,
          });
        }
        return _json(200, {
          'id': 'student-1',
          'phoneNumber': '+919100000001',
          'fullName': 'Renu',
          'email': 'student@example.test',
          'dateOfBirth': '1990-01-01',
          'gender': 'female',
          'status': 'active',
          'createdAt': '2027-01-01T00:00:00Z',
        });
      }),
    );
    final repository = RemoteAuthRepository(api: api, gateway: _Gateway());
    final session = await repository.signIn(
      idToken: 'firebase-token',
      deviceId: 'device-12345678',
    );
    final profile = await repository.currentProfile();

    expect(session.sessionGeneration, 4);
    expect(profile.email, 'student@example.test');
  });

  test('FR-002 adult registration request omits parentalConsent', () async {
    late Map<String, dynamic> requestBody;
    final api = ApiClient.forTest(
      baseUrl: 'https://api.example',
      adapter: _Adapter((request) async {
        requestBody = Map<String, dynamic>.from(request.data as Map);
        return _json(201, {
          'sessionToken': 'session-token',
          'student': {
            'id': 'student-1',
            'fullName': 'Renu',
            'status': 'active',
          },
          'sessionGeneration': 1,
        });
      }),
    );
    await RemoteAuthRepository(api: api, gateway: _Gateway()).register(
      const RegistrationInput(
        idToken: 'fresh-token',
        deviceId: 'device-12345678',
        fullName: 'Renu',
        email: 'student@example.test',
        dateOfBirth: '1990-01-01',
        gender: 'female',
        acceptedPolicies: [
          PolicyRequirement(type: 'terms', version: 3, title: 'Terms'),
        ],
      ),
    );

    expect(requestBody.containsKey('parentalConsent'), isFalse);
  });
}
