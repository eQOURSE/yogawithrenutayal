abstract interface class AuthGateway {
  Future<String> sendOtp(String phoneNumber);
  Future<String> verifyOtp(String verificationId, String smsCode);
  Future<String?> currentIdToken();
  Future<String?> freshIdToken();
  Future<void> signOut();
}

final class AuthGatewayException implements Exception {
  const AuthGatewayException(this.code);

  final String code;
}
