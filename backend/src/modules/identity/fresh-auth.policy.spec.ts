import { AppError } from '../../core/errors/app-error';
import { FixedClock } from '../../core/clock/clock';
import { FreshAuthPolicy } from './fresh-auth.policy';
import type { VerifiedIdentity } from './verified-identity';

const identity = (authTime: Date): VerifiedIdentity => ({
  uid: 'uid-1',
  signInProvider: 'phone',
  emailVerified: false,
  authTime,
  issuedAt: authTime,
  expiresAt: new Date(authTime.getTime() + 3_600_000),
});

describe('FreshAuthPolicy (FR-001, FR-110)', () => {
  const now = new Date('2026-12-11T10:00:00.000Z');

  it('accepts exactly 300 seconds and rejects one millisecond later', () => {
    const policy = new FreshAuthPolicy(300);
    expect(() => policy.assertFresh(identity(new Date(now.getTime() - 300_000)), now)).not.toThrow();
    expect(() => policy.assertFresh(identity(new Date(now.getTime() - 300_001)), now)).toThrow(
      expect.objectContaining({ code: 'REAUTH_REQUIRED' }),
    );
  });

  it('defaults to the owner-approved 300-second window (FR-001)', () => {
    expect(() => new FreshAuthPolicy().assertFresh(identity(new Date(now.getTime() - 300_001)), now)).toThrow(
      expect.objectContaining({ code: 'REAUTH_REQUIRED' }),
    );
  });

  it('rejects auth times more than 60 seconds in the future but accepts 59 seconds', () => {
    const policy = new FreshAuthPolicy(300);
    expect(() => policy.assertFresh(identity(new Date(now.getTime() + 60_001)), now)).toThrow(AppError);
    expect(() => policy.assertFresh(identity(new Date(now.getTime() + 59_000)), now)).not.toThrow();
  });

  it('uses the injected clock and configured freshness', () => {
    const clock = new FixedClock(now);
    const policy = new FreshAuthPolicy(60);
    expect(() => policy.assertFresh(identity(new Date(now.getTime() - 60_000)), clock.now())).not.toThrow();
    expect(() => policy.assertFresh(identity(new Date(now.getTime() - 60_001)), clock.now())).toThrow(
      expect.objectContaining({ code: 'REAUTH_REQUIRED' }),
    );
  });
});
