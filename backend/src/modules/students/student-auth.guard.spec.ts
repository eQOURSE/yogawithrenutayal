import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { Reflector } from '@nestjs/core';
import { FixedClock } from '../../core/clock/clock';
import { AppError } from '../../core/errors/app-error';
import { ACCESS_METADATA } from '../access/access.decorators';
import { StudentAuthGuard } from './student-auth.guard';

const now = new Date('2026-12-16T00:00:00.000Z');
const rawToken = 'session-token-12345678901234567890';
const accountId = new ObjectId();
const account = {
  _id: accountId,
  firebaseUid: 'uid-1',
  phoneNumber: '+919876543210',
  fullName: 'Student',
  email: 'student@example.test',
  dateOfBirth: '2000-01-01',
  gender: 'other' as const,
  status: 'active' as const,
  createdAt: now,
  updatedAt: now,
};
const session = {
  _id: accountId,
  tokenHash: createHash('sha256').update(rawToken).digest('hex'),
  generation: 4,
  deviceId: 'device-1234',
  createdAt: now,
  lastSeenAt: now,
};

function context(values: Record<string, string | undefined> = {}) {
  const handler = {};
  Reflect.defineMetadata(ACCESS_METADATA, { type: 'student' }, handler);
  const request = {
    header: jest.fn((name: string) => values[name.toLowerCase()]),
  } as never;
  return {
    context: {
      getHandler: () => handler,
      getClass: () => class TestController {},
      switchToHttp: () => ({ getRequest: () => request }),
    } as never,
    request,
  };
}

function harness() {
  const repository = {
    findByFirebaseUid: jest.fn().mockResolvedValue(account),
    findSession: jest.fn().mockResolvedValue(session),
    updateLastSeen: jest.fn().mockResolvedValue({ matchedCount: 1 }),
  };
  const identity = { verify: jest.fn().mockResolvedValue({ uid: 'uid-1' }) };
  const clock = new FixedClock(now);
  return {
    guard: new StudentAuthGuard(identity, repository as never, clock, new Reflector()),
    repository,
    identity,
    clock,
  };
}

describe('StudentAuthGuard', () => {
  it('ignores routes without StudentAuth', async () => {
    const h = harness();
    const ctx = { getHandler: () => ({}), getClass: () => class TestController {} } as never;
    await expect(h.guard.canActivate(ctx)).resolves.toBe(true);
    expect(h.identity.verify).not.toHaveBeenCalled();
  });

  it.each([
    [{}, 'STUDENT_SESSION_INVALID'],
    [{ authorization: 'Basic abc', 'x-firebase-token': 'firebase' }, 'STUDENT_SESSION_INVALID'],
    [{ authorization: `Bearer ${rawToken}` }, 'ID_TOKEN_MISSING'],
  ])('rejects missing or malformed credentials', async (values, code) => {
    const h = harness();
    const { context: ctx } = context(values);
    await expect(h.guard.canActivate(ctx)).rejects.toMatchObject({ code });
  });

  it('maps Firebase verification failure and missing account/session', async () => {
    const h = harness();
    h.identity.verify.mockRejectedValueOnce(new Error('invalid'));
    let c = context({ authorization: `Bearer ${rawToken}`, 'x-firebase-token': 'firebase' }).context;
    await expect(h.guard.canActivate(c)).rejects.toMatchObject({ code: 'ID_TOKEN_INVALID' });
    h.repository.findByFirebaseUid.mockResolvedValueOnce(null);
    c = context({ authorization: `Bearer ${rawToken}`, 'x-firebase-token': 'firebase' }).context;
    await expect(h.guard.canActivate(c)).rejects.toMatchObject({ code: 'STUDENT_SESSION_INVALID' });
    h.repository.findSession.mockResolvedValueOnce(null);
    c = context({ authorization: `Bearer ${rawToken}`, 'x-firebase-token': 'firebase' }).context;
    await expect(h.guard.canActivate(c)).rejects.toMatchObject({ code: 'STUDENT_SESSION_INVALID' });
  });

  it('FR-003 preserves identity errors and does not touch the session on outages', async () => {
    const cases = [
      ['ID_TOKEN_EXPIRED', 401],
      ['ID_TOKEN_REVOKED', 401],
      ['IDENTITY_UNAVAILABLE', 503],
      ['ID_TOKEN_INVALID', 401],
    ] as const;
    for (const [code, status] of cases) {
      const h = harness();
      h.identity.verify.mockRejectedValueOnce(
        code === 'ID_TOKEN_INVALID' ? new Error('invalid') : new AppError(code, code, status),
      );
      const ctx = context({ authorization: `Bearer ${rawToken}`, 'x-firebase-token': 'firebase' }).context;
      await expect(h.guard.canActivate(ctx)).rejects.toMatchObject({ code, status });
      expect(h.repository.findByFirebaseUid).not.toHaveBeenCalled();
      expect(h.repository.findSession).not.toHaveBeenCalled();
    }
  });

  it('rejects a replaced token and each denied account state', async () => {
    const h = harness();
    h.repository.findSession.mockResolvedValueOnce({ ...session, tokenHash: 'f'.repeat(64) });
    let c = context({ authorization: `Bearer ${rawToken}`, 'x-firebase-token': 'firebase' }).context;
    await expect(h.guard.canActivate(c)).rejects.toMatchObject({ code: 'SESSION_REPLACED' });
    for (const status of ['pending_deletion', 'suspended', 'blocked'] as const) {
      h.repository.findByFirebaseUid.mockResolvedValueOnce({ ...account, status });
      c = context({ authorization: `Bearer ${rawToken}`, 'x-firebase-token': 'firebase' }).context;
      await expect(h.guard.canActivate(c)).rejects.toMatchObject({ status: 403 });
    }
  });

  it('throttles last-seen writes and rejects a replaced session during the update', async () => {
    const h = harness();
    const recent = context({ authorization: `Bearer ${rawToken}`, 'x-firebase-token': 'firebase' });
    await expect(h.guard.canActivate(recent.context)).resolves.toBe(true);
    expect(h.repository.updateLastSeen).not.toHaveBeenCalled();
    h.clock.advance(5 * 60 * 1000);
    const stale = context({ authorization: `Bearer ${rawToken}`, 'x-firebase-token': 'firebase' });
    await expect(h.guard.canActivate(stale.context)).resolves.toBe(true);
    expect(h.repository.updateLastSeen).toHaveBeenCalledWith(accountId, session.tokenHash, h.clock.now());
    h.repository.updateLastSeen.mockResolvedValueOnce({ matchedCount: 0 });
    const failed = context({ authorization: `Bearer ${rawToken}`, 'x-firebase-token': 'firebase' });
    await expect(h.guard.canActivate(failed.context)).rejects.toMatchObject({
      code: 'STUDENT_SESSION_INVALID',
    });
    expect((failed.request as { student?: unknown }).student).toBeUndefined();
  });
});
