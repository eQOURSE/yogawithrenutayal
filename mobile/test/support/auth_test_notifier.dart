import 'package:yoga_with_renu_tayal/features/auth/domain/auth_state.dart';
import 'package:yoga_with_renu_tayal/features/auth/presentation/auth_controller.dart';

final class AuthenticatedTestAuthNotifier extends AuthController {
  @override
  AuthState build() => const AuthState(
    status: AuthStatus.authenticated,
    phoneNumber: '+910000000001',
    fullName: 'Test Student',
    email: 'student@example.test',
    dateOfBirth: '1997-01-01',
    gender: 'female',
    acceptedPolicies: true,
  );
}
