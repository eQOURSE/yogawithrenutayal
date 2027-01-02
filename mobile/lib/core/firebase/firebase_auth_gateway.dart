import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:yoga_with_renu_tayal/core/firebase/auth_gateway.dart';

final class FirebaseAuthGateway implements AuthGateway {
  FirebaseAuthGateway({this.auth});

  final FirebaseAuth? auth;
  FirebaseAuth get _firebaseAuth => auth ?? FirebaseAuth.instance;

  @override
  Future<String> sendOtp(String phoneNumber) {
    final completer = Completer<String>();
    try {
      _firebaseAuth.verifyPhoneNumber(
        phoneNumber: phoneNumber,
        verificationCompleted: (credential) async {
          await _firebaseAuth.signInWithCredential(credential);
        },
        verificationFailed: (error) => completer.completeError(_map(error)),
        codeSent: (verificationId, _) => completer.complete(verificationId),
        codeAutoRetrievalTimeout: (_) {},
      );
    } on FirebaseAuthException catch (error) {
      completer.completeError(_map(error));
    } catch (_) {
      completer.completeError(const AuthGatewayException('unavailable'));
    }
    return completer.future;
  }

  @override
  Future<String> verifyOtp(String verificationId, String smsCode) async {
    final credential = PhoneAuthProvider.credential(
      verificationId: verificationId,
      smsCode: smsCode,
    );
    try {
      final result = await _firebaseAuth.signInWithCredential(credential);
      final token = await result.user?.getIdToken(true);
      if (token == null || token.isEmpty) {
        throw const AuthGatewayException('missing-id-token');
      }
      return token;
    } on FirebaseAuthException catch (error) {
      throw AuthGatewayException(error.code);
    }
  }

  @override
  Future<String?> currentIdToken() async {
    final user = _firebaseAuth.currentUser;
    return user == null ? null : await user.getIdToken();
  }

  @override
  Future<String?> freshIdToken() async {
    final user = _firebaseAuth.currentUser;
    return user == null ? null : await user.getIdToken(true);
  }

  @override
  Future<void> signOut() => _firebaseAuth.signOut();

  AuthGatewayException _map(FirebaseAuthException error) =>
      AuthGatewayException(error.code);
}
