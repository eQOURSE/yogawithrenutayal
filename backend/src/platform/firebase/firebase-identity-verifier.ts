import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError } from '../../core/errors/app-error';
import { IdentityVerifier } from '../../modules/identity/identity-verifier';
import type { VerifiedIdentity } from '../../modules/identity/verified-identity';
import { FirebaseAuthClient } from './firebase-auth-client';

const FIREBASE_ERROR_CODES: Record<string, string> = {
  'auth/id-token-expired': 'ID_TOKEN_EXPIRED',
  'auth/id-token-revoked': 'ID_TOKEN_REVOKED',
  'auth/user-disabled': 'ID_TOKEN_REVOKED',
};
const FIREBASE_UNAVAILABLE_CODES = new Set([
  'auth/network-request-failed',
  'auth/internal-error',
  'auth/timeout',
  'auth/app-deleted',
]);

@Injectable()
export class FirebaseIdentityVerifier extends IdentityVerifier {
  constructor(
    private readonly client: FirebaseAuthClient,
    private readonly credentialsAvailable: boolean,
  ) {
    super();
  }

  async verify(idToken: string, options?: { checkRevoked?: boolean }): Promise<VerifiedIdentity> {
    if (typeof idToken !== 'string' || idToken.trim().length === 0 || idToken.length > 4096) {
      throw new AppError('ID_TOKEN_MISSING', 'Firebase ID token is required', HttpStatus.UNAUTHORIZED);
    }
    try {
      const decoded = await this.client.verifyIdToken(
        idToken,
        this.credentialsAvailable && (options?.checkRevoked ?? true),
      );
      return {
        uid: decoded.uid,
        signInProvider: decoded.firebase.sign_in_provider,
        ...(decoded.phone_number ? { phoneNumber: decoded.phone_number } : {}),
        ...(decoded.email ? { email: decoded.email } : {}),
        emailVerified: decoded.email_verified === true,
        authTime: new Date(decoded.auth_time * 1000),
        issuedAt: new Date(decoded.iat * 1000),
        expiresAt: new Date(decoded.exp * 1000),
      };
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
      const mapped = FIREBASE_UNAVAILABLE_CODES.has(code)
        ? 'IDENTITY_UNAVAILABLE'
        : (FIREBASE_ERROR_CODES[code] ?? 'ID_TOKEN_INVALID');
      throw new AppError(
        mapped,
        mapped === 'ID_TOKEN_EXPIRED'
          ? 'Firebase ID token has expired'
          : mapped === 'IDENTITY_UNAVAILABLE'
            ? 'Identity service is unavailable'
            : 'Firebase ID token is invalid',
        mapped === 'IDENTITY_UNAVAILABLE' ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.UNAUTHORIZED,
      );
    }
  }
}
