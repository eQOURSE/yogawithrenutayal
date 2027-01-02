abstract interface class AuthGateway {
  Future<String> sendOtp(String phoneNumber);
  Future<String> verifyOtp(String verificationId, String smsCode);
  Future<String?> currentIdToken();
  Future<String?> freshIdToken();
  Future<void> signOut();
}

abstract interface class AccountAuthGateway {
  Future<String> sendAccountOtp(String phoneNumber);
  Future<void> updatePhone(String verificationId, String smsCode);
  Future<void> reauthenticate(String verificationId, String smsCode);
  Future<String?> freshIdToken();
}

final class AuthGatewayException implements Exception {
  const AuthGatewayException(this.code);

  final String code;
}
