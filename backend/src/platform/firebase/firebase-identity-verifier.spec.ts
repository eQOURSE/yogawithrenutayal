import { AppError } from '../../core/errors/app-error';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { FirebaseAuthClient } from './firebase-auth-client';
import { FirebaseIdentityVerifier } from './firebase-identity-verifier';

const decoded = (overrides: Partial<DecodedIdToken> = {}): DecodedIdToken => ({
  uid: 'firebase-uid',
  aud: 'yoga-test',
  iss: 'https://securetoken.google.com/yoga-test',
  sub: 'firebase-uid',
  auth_time: 1_700_000_000,
  iat: 1_700_000_001,
  exp: 1_700_003_600,
  firebase: { sign_in_provider: 'phone', identities: {} },
  ...overrides,
});

describe('FirebaseIdentityVerifier (FR-001, FR-110)', () => {
  let client: jest.Mocked<FirebaseAuthClient>;

  beforeEach(() => {
    client = { verifyIdToken: jest.fn() };
  });

  it('maps phone-provider claims (FR-001)', async () => {
    client.verifyIdToken.mockResolvedValue(
      decoded({ phone_number: '+919876543210', firebase: { sign_in_provider: 'phone', identities: {} } }),
    );
    const result = await new FirebaseIdentityVerifier(client, true).verify('token');
    expect(result).toMatchObject({
      uid: 'firebase-uid',
      signInProvider: 'phone',
      phoneNumber: '+919876543210',
    });
    expect(result.authTime).toEqual(new Date(1_700_000_000_000));
  });

  it.each([true, false])('maps password email_verified=%s (FR-110)', async (emailVerified) => {
    client.verifyIdToken.mockResolvedValue(
      decoded({
        email: 'staff@example.test',
        email_verified: emailVerified,
        firebase: { sign_in_provider: 'password', identities: {} },
      }),
    );
    await expect(new FirebaseIdentityVerifier(client, true).verify('token')).resolves.toMatchObject({
      signInProvider: 'password',
      email: 'staff@example.test',
      emailVerified,
    });
  });

  it.each([
    ['auth/id-token-expired', 'ID_TOKEN_EXPIRED'],
    ['auth/id-token-revoked', 'ID_TOKEN_REVOKED'],
    ['auth/user-disabled', 'ID_TOKEN_REVOKED'],
    ['auth/argument-error', 'ID_TOKEN_INVALID'],
  ])('maps Firebase error %s to %s (FR-001, FR-110)', async (code, expected) => {
    client.verifyIdToken.mockRejectedValue(Object.assign(new Error('secret token +919876543210'), { code }));
    await expect(new FirebaseIdentityVerifier(client, true).verify('raw-token')).rejects.toMatchObject({
      code: expected,
    });
  });

  it('does not expose token or claims in errors or logs (FR-001, FR-110)', async () => {
    client.verifyIdToken.mockRejectedValue(
      Object.assign(new Error('raw-token +919876543210 staff@example.test'), { code: 'unknown' }),
    );
    let error: unknown;
    try {
      await new FirebaseIdentityVerifier(client, true).verify('raw-token');
    } catch (value) {
      error = value;
    }
    expect(error).toBeInstanceOf(AppError);
    const appError = error as AppError;
    expect(appError.message).not.toContain('raw-token');
    expect(appError.message).not.toContain('+919876543210');
    expect(appError.message).not.toContain('staff@example.test');
  });

  it.each(['', '   ', 'x'.repeat(4097)])(
    'rejects missing or oversized token %p before Firebase (FR-001)',
    async (token) => {
      await expect(new FirebaseIdentityVerifier(client, true).verify(token)).rejects.toMatchObject({
        code: 'ID_TOKEN_MISSING',
      });
      expect(client.verifyIdToken).not.toHaveBeenCalled();
    },
  );

  it('passes checkRevoked when credentials exist and skips it otherwise (FR-001, FR-110)', async () => {
    client.verifyIdToken.mockResolvedValue(decoded());
    await new FirebaseIdentityVerifier(client, true).verify('token');
    expect(client.verifyIdToken).toHaveBeenLastCalledWith('token', true);
    await new FirebaseIdentityVerifier(client, false).verify('token');
    expect(client.verifyIdToken).toHaveBeenLastCalledWith('token', false);
  });

  it('maps unavailable Firebase errors and primitive failures (FR-001)', async () => {
    client.verifyIdToken.mockRejectedValueOnce(
      Object.assign(new Error('down'), { code: 'auth/network-request-failed' }),
    );
    await expect(new FirebaseIdentityVerifier(client, true).verify('token')).rejects.toMatchObject({
      code: 'IDENTITY_UNAVAILABLE',
    });
    client.verifyIdToken.mockRejectedValueOnce('failure');
    await expect(new FirebaseIdentityVerifier(client, true).verify('token')).rejects.toMatchObject({
      code: 'ID_TOKEN_INVALID',
    });
  });
});
