import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/clock/app_clock.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/firebase/auth_gateway.dart';
import 'package:yoga_with_renu_tayal/core/network/api_failure.dart';
import 'package:yoga_with_renu_tayal/core/network/api_client.dart';
import 'package:yoga_with_renu_tayal/core/storage/secure_store.dart';
import 'package:yoga_with_renu_tayal/features/auth/data/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_state.dart';

class AuthController extends Notifier<AuthState> {
  bool _exchangingSignIn = false;
  @override
  AuthState build() {
    final client = ref.watch(authApiClientProvider);
    final subscription = client.sessionEnded.listen(_onSessionEnded);
    ref.onDispose(subscription.cancel);
    ref.onDispose(() => _resendTickerSubscription?.cancel());
    return const AuthState(status: AuthStatus.unauthenticated);
  }

  AuthRepository get _repository => ref.read(authRepositoryProvider);
  AuthGateway get _gateway => ref.read(authGatewayProvider);
  SecureStore get _store => ref.read(secureStoreProvider);
  AppClock get _clock => ref.read(appClockProvider);
  AppTicker get _ticker => ref.read(appTickerProvider);
  StreamSubscription<void>? _resendTickerSubscription;

  void clearError() {
    if (state.validationError != null) state = state.copyWith(clearError: true);
  }

  Future<void> requestOtp(String rawPhone) async {
    final phone = normalizePhone(rawPhone);
    if (phone == null) {
      state = state.copyWith(validationError: AppStrings.invalidMobileError);
      return;
    }
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final verificationId = await _repository.sendOtp(phone);
      state = state.copyWith(
        phoneNumber: phone,
        verificationId: verificationId,
        otpSent: true,
        resendSecondsRemaining: 30,
        isLoading: false,
        clearError: true,
      );
      _startResendCountdown();
    } catch (error) {
      state = state.copyWith(
        isLoading: false,
        validationError: _gatewayMessage(error),
      );
    }
  }

  Future<void> resendOtp() async {
    if (state.resendSecondsRemaining > 0) return;
    await requestOtp(state.phoneNumber);
  }

  void tickResendCountdown() {
    if (state.resendSecondsRemaining > 0) {
      state = state.copyWith(
        resendSecondsRemaining: state.resendSecondsRemaining - 1,
      );
    }
  }

  void _startResendCountdown() {
    _resendTickerSubscription?.cancel();
    _resendTickerSubscription = _ticker
        .every(const Duration(seconds: 1))
        .listen((_) => tickResendCountdown());
  }

  Future<void> verifyOtp(String rawOtp) async {
    final otp = rawOtp.replaceAll(RegExp(r'\D'), '');
    if (otp.length != 6) {
      state = state.copyWith(validationError: AppStrings.invalidOtpError);
      return;
    }
    if (state.verificationId.isEmpty) {
      state = state.copyWith(validationError: AppStrings.authUnavailable);
      return;
    }
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final idToken = await _repository.verifyOtp(state.verificationId, otp);
      await signInWithVerifiedToken(idToken);
    } catch (error) {
      state = state.copyWith(
        isLoading: false,
        validationError: _gatewayMessage(error),
      );
    }
  }

  Future<void> signInWithVerifiedToken(String idToken) async {
    if (_exchangingSignIn) return;
    _exchangingSignIn = true;
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final deviceId = await DeviceIdProvider(_store).getOrCreate();
      final result = await _repository.signIn(
        idToken: idToken,
        deviceId: deviceId,
      );
      await _store.saveSessionToken(result.sessionToken);
      _setAuthenticated(await _repository.currentProfile());
    } on ApiException catch (error) {
      final code = error.failure.knownCode;
      if (code == KnownApiCode.studentNotRegistered) {
        try {
          final requirements = await _repository.loadRequirements();
          state = state.copyWith(
            status: AuthStatus.needsOnboarding,
            requirements: requirements,
            isLoading: false,
            clearError: true,
          );
        } catch (requirementsError) {
          state = state.copyWith(
            isLoading: false,
            validationError: _apiMessage(requirementsError),
          );
        }
      } else if (code == KnownApiCode.studentPendingDeletion) {
        await _store.clearSessionToken();
        state = AuthState(
          status: AuthStatus.pendingDeletion,
          purgeAfter: _purgeAfter(error.failure.details),
        );
      } else if (code == KnownApiCode.studentAccessDenied) {
        await _clearFirebaseSession();
        state = state.copyWith(
          status: AuthStatus.unauthenticated,
          isLoading: false,
          validationError: AppStrings.accessRestricted,
        );
      } else {
        state = state.copyWith(
          status: AuthStatus.unauthenticated,
          isLoading: false,
          validationError: _apiMessage(error),
        );
      }
    } catch (error) {
      state = state.copyWith(
        isLoading: false,
        validationError: _apiMessage(error),
      );
    } finally {
      _exchangingSignIn = false;
    }
  }

  void updateAccountProfile(StudentProfile profile) {
    if (state.isAuthenticated) _setAuthenticated(profile);
  }

  Future<void> acceptRecoveredSession(SignInResult result) async {
    await _store.saveSessionToken(result.sessionToken);
    await restoreSession();
  }

  Future<void> finishAccountDeletion(DateTime purgeAfter) async {
    await _clearFirebaseSession();
    state = AuthState(
      status: AuthStatus.pendingDeletion,
      purgeAfter: purgeAfter.toIso8601String(),
      recoveryNeedsSignIn: true,
      deletionRequested: true,
    );
  }

  Future<void> leaveRecovery({String? message}) async {
    await _clearFirebaseSession();
    state = AuthState(
      status: AuthStatus.unauthenticated,
      validationError: message,
    );
  }

  Future<void> restoreSession() async {
    final token = await _store.readSessionToken();
    if (token == null || token.isEmpty) {
      state = state.copyWith(
        status: AuthStatus.unauthenticated,
        isLoading: false,
      );
      return;
    }
    try {
      _setAuthenticated(await _repository.currentProfile());
    } on ApiException catch (error) {
      if (error.failure.knownCode == KnownApiCode.studentSessionInvalid ||
          error.failure.knownCode == KnownApiCode.studentAccessDenied) {
        await _clearFirebaseSession();
      }
      state = state.copyWith(
        status: error.failure.type == ApiFailureType.network
            ? AuthStatus.offline
            : AuthStatus.unauthenticated,
        isLoading: false,
        validationError: error.failure.type == ApiFailureType.network
            ? AppStrings.offlineError
            : null,
      );
    } catch (_) {
      state = state.copyWith(status: AuthStatus.offline, isLoading: false);
    }
  }

  Future<void> retryRestore() => restoreSession();

  Future<void> register({
    required String fullName,
    required String email,
    required String dateOfBirth,
    required String gender,
    required Set<String> acceptedPolicyTypes,
    required bool parentalConsent,
  }) async {
    final requirements = state.requirements;
    if (requirements == null) {
      state = state.copyWith(validationError: AppStrings.authUnavailable);
      return;
    }
    if (acceptedPolicyTypes.length != requirements.policies.length ||
        !requirements.policies.every(
          (policy) => acceptedPolicyTypes.contains(policy.type),
        )) {
      state = state.copyWith(validationError: AppStrings.policyRequiredError);
      return;
    }
    final idToken = await _gateway.freshIdToken();
    if (idToken == null || idToken.isEmpty) {
      state = state.copyWith(validationError: AppStrings.authUnavailable);
      return;
    }
    final parsedDob = DateTime.tryParse(dateOfBirth);
    if (parsedDob == null || parsedDob.isAfter(_clock.istNow())) {
      state = state.copyWith(validationError: AppStrings.mandatoryFieldsError);
      return;
    }
    final minor =
        _ageOn(parsedDob, _clock.istNow()) <
        requirements.minimumAgeWithoutConsent;
    if (minor && !parentalConsent) {
      state = state.copyWith(validationError: AppStrings.policyRequiredError);
      return;
    }
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final deviceId = await DeviceIdProvider(_store).getOrCreate();
      final result = await _repository.register(
        RegistrationInput(
          idToken: idToken,
          deviceId: deviceId,
          fullName: fullName.trim(),
          email: email.trim(),
          dateOfBirth: dateOfBirth,
          gender: gender,
          acceptedPolicies: requirements.policies,
          parentalConsent: minor
              ? PolicyAcceptance(
                  version: requirements.parentalConsent.version,
                  accepted: true,
                )
              : null,
        ),
      );
      await _store.saveSessionToken(result.sessionToken);
      _setAuthenticated(await _repository.currentProfile());
    } on ApiException catch (error) {
      if (error.failure.knownCode == KnownApiCode.invalidState) {
        try {
          state = state.copyWith(
            requirements: await _repository.loadRequirements(),
            isLoading: false,
            validationError: AppStrings.policyRequiredError,
          );
        } catch (_) {
          state = state.copyWith(
            isLoading: false,
            validationError: _apiMessage(error),
          );
        }
        return;
      }
      state = state.copyWith(
        isLoading: false,
        validationError: _apiMessage(error),
        fieldErrors: _fieldErrors(error.failure.details),
      );
    }
  }

  Future<String?> loadPolicyText(String policyType) async {
    try {
      return await _repository.loadPolicyText(policyType);
    } catch (_) {
      state = state.copyWith(validationError: AppStrings.authUnavailable);
      return null;
    }
  }

  Future<void> logout() async {
    state = const AuthState(status: AuthStatus.unauthenticated);
    try {
      await _repository.logout();
    } catch (_) {
      // Local sign-out is required even when the network request fails.
    } finally {
      await _store.clearSessionToken();
      await _gateway.signOut();
    }
  }

  Future<void> signOut() => logout();

  void setGender(String gender) => state = state.copyWith(gender: gender);

  void _setAuthenticated(StudentProfile profile) {
    state = state.copyWith(
      status: AuthStatus.authenticated,
      phoneNumber: profile.phoneNumber,
      fullName: profile.fullName,
      email: profile.email,
      dateOfBirth: profile.dateOfBirth,
      gender: profile.gender,
      isLoading: false,
      clearError: true,
    );
  }

  void _onSessionEnded(SessionEndedReason reason) {
    if (reason == SessionEndedReason.sessionInvalid) {
      unawaited(_handleSessionReplaced());
    } else if (reason == SessionEndedReason.accessDenied) {
      unawaited(_handleAccessDenied());
    } else {
      if (!_exchangingSignIn) unawaited(_handlePendingDeletion());
    }
  }

  Future<void> _handleSessionReplaced() async {
    await _clearFirebaseSession();
    state = state.copyWith(
      status: AuthStatus.sessionReplaced,
      validationError: AppStrings.sessionReplaced,
      isLoading: false,
    );
  }

  Future<void> _handleAccessDenied() async {
    await _clearFirebaseSession();
    state = state.copyWith(
      status: AuthStatus.unauthenticated,
      validationError: AppStrings.accessRestricted,
      isLoading: false,
    );
  }

  Future<void> _handlePendingDeletion() async {
    await _clearFirebaseSession();
    state = const AuthState(
      status: AuthStatus.pendingDeletion,
      recoveryNeedsSignIn: true,
    );
  }

  Future<void> _clearFirebaseSession() async {
    await _store.clearSessionToken();
    await _gateway.signOut();
  }

  String? normalizePhone(String raw) {
    final digits = raw.replaceAll(RegExp(r'\D'), '');
    if (digits.length != 10 || !RegExp(r'^[6-9]').hasMatch(digits)) return null;
    return '+91$digits';
  }

  int _ageOn(DateTime dob, DateTime today) {
    var age = today.year - dob.year;
    final birthday = DateTime(today.year, dob.month, dob.day);
    if (today.isBefore(birthday)) age--;
    return age;
  }

  String _gatewayMessage(Object error) => switch (error) {
    AuthGatewayException(code: 'invalid-verification-code') =>
      AppStrings.wrongOtpError,
    AuthGatewayException(code: 'session-expired') => AppStrings.expiredOtpError,
    AuthGatewayException(code: 'too-many-requests') =>
      AppStrings.tooManyOtpAttemptsError,
    _ => AppStrings.authUnavailable,
  };

  String _apiMessage(Object error) => switch (error) {
    ApiException(:final failure) when failure.type == ApiFailureType.network =>
      AppStrings.offlineError,
    ApiException(:final failure)
        when failure.knownCode == KnownApiCode.rateLimited =>
      '${AppStrings.rateLimited} ${failure.retryAfterSeconds ?? 0}s',
    ApiException(:final failure)
        when failure.knownCode == KnownApiCode.studentAccessDenied =>
      AppStrings.accessRestricted,
    _ => AppStrings.authUnavailable,
  };

  Map<String, String> _fieldErrors(Object? details) {
    if (details is! Map) return const {};
    final candidate = details['fieldErrors'] ?? details['fields'] ?? details;
    if (candidate is! Map) return const {};
    return {
      for (final entry in candidate.entries)
        if (entry.key is String && entry.value is String)
          entry.key as String: entry.value as String,
    };
  }

  String? _purgeAfter(Object? details) {
    if (details is Map && details['purgeAfter'] is String) {
      return details['purgeAfter'] as String;
    }
    return null;
  }
}

final authControllerProvider = NotifierProvider<AuthController, AuthState>(
  AuthController.new,
);
