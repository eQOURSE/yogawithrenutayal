import type { IdentityVerifier } from './identity-verifier';
import { IdentityService } from './identity.service';
import type { TokenReplayGuard } from './token-replay.guard';
import type { VerifiedIdentity } from './verified-identity';
import { FixedClock } from '../../core/clock/clock';

const identity: VerifiedIdentity = {
  uid: 'uid',
  signInProvider: 'phone',
  emailVerified: false,
  authTime: new Date('2026-12-11T10:00:00.000Z'),
  issuedAt: new Date('2026-12-11T10:00:01.000Z'),
  expiresAt: new Date('2026-12-11T11:00:01.000Z'),
};

describe('IdentityService (FR-001, FR-110)', () => {
  it('verifies, enforces freshness, consumes, and returns in order', async () => {
    const verifier = { verify: jest.fn().mockResolvedValue(identity) } as unknown as IdentityVerifier;
    const policy = { assertFresh: jest.fn() };
    const guard = { consume: jest.fn().mockResolvedValue(undefined) } as unknown as TokenReplayGuard;
    const service = new IdentityService(verifier, policy as never, guard, new FixedClock(identity.authTime));
    await expect(service.verifyForExchange('token', 'staff-session')).resolves.toBe(identity);
    expect(verifier.verify).toHaveBeenCalledWith('token', { checkRevoked: true });
    expect(policy.assertFresh).toHaveBeenCalled();
    expect(guard.consume).toHaveBeenCalledWith('token', identity, 'staff-session', undefined);
    expect((verifier.verify as jest.Mock).invocationCallOrder[0]).toBeLessThan(
      policy.assertFresh.mock.invocationCallOrder[0],
    );
    expect(policy.assertFresh.mock.invocationCallOrder[0]).toBeLessThan(
      (guard.consume as jest.Mock).invocationCallOrder[0],
    );
  });

  it('stops before replay consumption when freshness fails (FR-001, FR-110)', async () => {
    const verifier = { verify: jest.fn().mockResolvedValue(identity) } as unknown as IdentityVerifier;
    const policy = {
      assertFresh: jest.fn().mockImplementation(() => {
        throw new Error('stale');
      }),
    };
    const guard = { consume: jest.fn() } as unknown as TokenReplayGuard;
    const service = new IdentityService(verifier, policy as never, guard, new FixedClock(identity.authTime));
    await expect(service.verifyForExchange('token', 'student-session')).rejects.toThrow('stale');
    expect(guard.consume).not.toHaveBeenCalled();
  });
});
