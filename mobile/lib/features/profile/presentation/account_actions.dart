import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:yoga_with_renu_tayal/core/clock/app_clock.dart';
import 'package:yoga_with_renu_tayal/core/config/app_strings.dart';
import 'package:yoga_with_renu_tayal/core/firebase/auth_gateway.dart';
import 'package:yoga_with_renu_tayal/core/storage/secure_store.dart';
import 'package:yoga_with_renu_tayal/features/auth/data/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/auth/domain/auth_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/data/account_repository.dart';
import 'package:yoga_with_renu_tayal/features/profile/domain/account_repository.dart';

final accountActionsProvider = Provider<AccountActions>(
  (ref) => AccountActions(
    ref.watch(accountRepositoryProvider),
    ref.watch(accountAuthGatewayProvider),
    ref.watch(secureStoreProvider),
  ),
);

final class AccountActions {
  const AccountActions(this.repository, this.gateway, this.store);

  final AccountRepository repository;
  final AccountAuthGateway gateway;
  final SecureStore store;

  Future<String> sendCode(String phone) => gateway.sendAccountOtp(phone);

  Future<void> verifyNewPhone(String challenge, String otp) =>
      gateway.updatePhone(challenge, otp);

  Future<StudentProfile> syncPhone(String expectedPhone) async {
    try {
      await repository.updatePhone(await _freshToken());
    } on AccountFailure catch (error) {
      if (error.kind != AccountFailureKind.phoneUnchanged) rethrow;
      final profile = await repository.profile();
      if (profile.phoneNumber == expectedPhone) return profile;
      rethrow;
    }
    return repository.profile();
  }

  Future<DateTime> delete(String challenge, String otp, String phrase) async {
    if (phrase != deletionConfirmation ||
        challenge.isEmpty ||
        !RegExp(r'^\d{6}$').hasMatch(otp)) {
      throw const AccountFailure(AccountFailureKind.validation);
    }
    await gateway.reauthenticate(challenge, otp);
    return repository.deleteAccount(await _freshToken(), phrase);
  }

  Future<SignInResult> restore() async {
    final deviceId = await DeviceIdProvider(store).getOrCreate();
    return repository.recover(await _freshToken(), deviceId);
  }

  Future<String> _freshToken() async {
    final token = await gateway.freshIdToken();
    if (token == null || token.isEmpty) {
      throw const AccountFailure(AccountFailureKind.unavailable);
    }
    return token;
  }
}

String accountErrorMessage(Object error) => switch (error) {
  AccountFailure(kind: AccountFailureKind.offline) => AppStrings.offlineError,
  AccountFailure(kind: AccountFailureKind.validation) =>
    AppStrings.accountInvalidField,
  AccountFailure(kind: AccountFailureKind.phoneUnchanged) =>
    AppStrings.accountPhoneUnchanged,
  AccountFailure(kind: AccountFailureKind.phoneInUse) ||
  AuthGatewayException(
    code: 'credential-already-in-use' || 'phone-number-already-exists',
  ) => AppStrings.accountPhoneInUse,
  AuthGatewayException(code: 'invalid-verification-code') =>
    AppStrings.wrongOtpError,
  AuthGatewayException(code: 'session-expired' || 'invalid-verification-id') =>
    AppStrings.expiredOtpError,
  AuthGatewayException(code: 'too-many-requests') =>
    AppStrings.tooManyOtpAttemptsError,
  AuthGatewayException(code: 'network-request-failed') =>
    AppStrings.offlineError,
  _ => AppStrings.accountUnavailable,
};

String accountIstDate(DateTime date, AppClock clock) {
  final offset = clock.istNow().difference(clock.now());
  final local = date.toUtc().add(
    Duration(minutes: (offset.inSeconds / 60).round()),
  );
  String two(int number) => number.toString().padLeft(2, '0');
  return '${local.day}/${local.month}/${local.year} '
      '${two(local.hour)}:${two(local.minute)} IST';
}
