import { AppError } from '../../core/errors/app-error';
import { FixedClock } from '../../core/clock/clock';
import { openTestDatabase, TestDatabase } from '../../../test/support/mongo';
import { TokenReplayGuard } from './token-replay.guard';
import type { VerifiedIdentity } from './verified-identity';

const identity: VerifiedIdentity = {
  uid: 'uid-1',
  signInProvider: 'phone',
  emailVerified: false,
  authTime: new Date('2026-12-11T10:00:00.000Z'),
  issuedAt: new Date('2026-12-11T10:00:01.000Z'),
  expiresAt: new Date('2026-12-11T11:00:01.000Z'),
};

describe('TokenReplayGuard (FR-001, FR-110)', () => {
  let t: TestDatabase;
  let guard: TokenReplayGuard;

  beforeAll(async () => {
    t = await openTestDatabase('token_exchanges');
    guard = new TokenReplayGuard(t.db, new FixedClock('2026-12-11T10:00:00.000Z'));
  });

  afterAll(async () => t.drop());

  beforeEach(async () => t.db.collection('token_exchanges').deleteMany({}));

  it('allows one consume and rejects the second with 409, storing only the hash (FR-001)', async () => {
    await guard.consume('raw-token', identity, 'student-session');
    await expect(guard.consume('raw-token', identity, 'student-sensitive')).rejects.toMatchObject({
      code: 'ID_TOKEN_REPLAYED',
      status: 409,
    });
    const saved = await t.db.collection('token_exchanges').findOne({});
    expect(saved).toMatchObject({ uid: 'uid-1', purpose: 'student-session', expiresAt: identity.expiresAt });
    expect(saved?._id).toMatch(/^[a-f0-9]{64}$/);
    expect(saved).not.toHaveProperty('token');
    expect(JSON.stringify(saved)).not.toContain('raw-token');
  });

  it('allows exactly one of ten concurrent consumes (FR-110)', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => guard.consume('same-token', identity, 'staff-session')),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(
      results.filter(
        (result) => result.status === 'rejected' && (result.reason as AppError).code === 'ID_TOKEN_REPLAYED',
      ),
    ).toHaveLength(9);
  });

  it('rolls back a consume inside an aborted transaction (FR-001)', async () => {
    const session = t.client.startSession();
    try {
      await expect(
        session.withTransaction(async () => {
          await guard.consume('aborted-token', identity, 'student-session', session);
          throw new Error('abort');
        }),
      ).rejects.toThrow('abort');
    } finally {
      await session.endSession();
    }
    expect(await t.db.collection('token_exchanges').countDocuments({})).toBe(0);
  });

  it('propagates non-duplicate storage errors (FR-110)', async () => {
    const failing = new TokenReplayGuard(
      {
        collection: () => ({ insertOne: async () => Promise.reject(new Error('storage down')) }),
      } as never,
      new FixedClock('2026-12-11T10:00:00.000Z'),
    );
    await expect(failing.consume('token', identity, 'staff-sensitive')).rejects.toThrow('storage down');
  });
});
