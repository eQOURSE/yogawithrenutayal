abstract interface class AuthGateway {
  Future<String> sendOtp(String phoneNumber);
  Future<void> verifyOtp(String verificationId, String smsCode);
  Future<String?> currentIdToken();
  Future<void> signOut();
}
